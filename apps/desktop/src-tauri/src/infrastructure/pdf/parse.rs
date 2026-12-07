//! Parse the serialized ScreenplayDocument (ProseMirror JSON) into a
//! `LayoutDoc` — the intermediate representation consumed by layout.
//!
//! Input shape (frontend `serializeToScreenplay`):
//! `{ "type": "doc", "schemaVersion": ..., "content": [ ...blocks ] }`
//! Block nodes carry `type` + `content` of `text` nodes with optional
//! `marks` (`bold`, `italic`). `section_heading` is outline-only and
//! dropped from print output without a warning (structural, not content).

use serde::Deserialize;

use crate::error::AppError;

/// Font variant for a text span.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FontVariant {
    Regular,
    Bold,
    Italic,
    BoldItalic,
}

/// A run of text with a single font variant.
#[derive(Debug, Clone, PartialEq)]
pub struct Span {
    pub text: String,
    pub variant: FontVariant,
}

/// Screenplay element types that survive to layout.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ElementType {
    SceneHeading,
    Action,
    Character,
    Dialogue,
    Parenthetical,
    Transition,
    Shot,
}

/// A parsed element ready for layout.
#[derive(Debug, Clone)]
pub struct Element {
    pub kind: ElementType,
    pub spans: Vec<Span>,
    /// For character elements: the base name (uppercased, extension-stripped)
    /// — used for (CONT'D) continuation cues.
    pub character_name: Option<String>,
}

/// The intermediate document between JSON and layout.
#[derive(Debug, Clone, Default)]
pub struct LayoutDoc {
    pub elements: Vec<Element>,
    pub warnings: Vec<String>,
}

#[derive(Deserialize)]
struct RawDoc {
    #[serde(default)]
    content: Vec<RawNode>,
}

#[derive(Deserialize)]
struct RawNode {
    #[serde(rename = "type")]
    node_type: String,
    #[serde(default)]
    content: Vec<RawNode>,
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    marks: Vec<RawMark>,
}

#[derive(Deserialize)]
struct RawMark {
    #[serde(rename = "type")]
    mark_type: String,
}

/// Parse a serialized ScreenplayDocument into a `LayoutDoc`.
///
/// Unknown node types are recorded in `warnings`, never silently dropped.
/// `section_heading` nodes are dropped without warning (outline-only).
pub fn parse_screenplay(json: &str) -> Result<LayoutDoc, AppError> {
    let doc: RawDoc = serde_json::from_str(json)
        .map_err(|e| AppError::Validation(format!("invalid screenplay JSON: {e}")))?;

    let mut out = LayoutDoc::default();
    for child in &doc.content {
        walk_node(child, &mut out);
    }
    Ok(out)
}

/// Walk one block-level node, appending elements/warnings to `out`.
fn walk_node(node: &RawNode, out: &mut LayoutDoc) {
    match node.node_type.as_str() {
        "doc" => {
            for child in &node.content {
                walk_node(child, out);
            }
        }
        "scene_heading" | "action" | "character" | "dialogue" | "parenthetical"
        | "transition" | "shot" => {
            let kind = match node.node_type.as_str() {
                "scene_heading" => ElementType::SceneHeading,
                "action" => ElementType::Action,
                "character" => ElementType::Character,
                "dialogue" => ElementType::Dialogue,
                "parenthetical" => ElementType::Parenthetical,
                "transition" => ElementType::Transition,
                _ => ElementType::Shot,
            };
            let spans = collect_spans(node);
            let character_name = if kind == ElementType::Character {
                let raw: String = spans.iter().map(|s| s.text.clone()).collect();
                Some(strip_extension(&raw).trim().to_uppercase())
            } else {
                None
            };
            out.elements.push(Element {
                kind,
                spans,
                character_name,
            });
        }
        "section_heading" => {
            // Outline-only: dropped from print output, no warning.
        }
        "text" => {
            // A bare text node at block level (e.g. inside `doc` directly)
            // is treated as action text so content is never lost.
            let spans = vec![Span {
                text: node.text.clone().unwrap_or_default(),
                variant: FontVariant::Regular,
            }];
            if spans.iter().any(|s| !s.text.is_empty()) {
                out.elements.push(Element {
                    kind: ElementType::Action,
                    spans,
                    character_name: None,
                });
            }
        }
        other => {
            out.warnings
                .push(format!("unknown node type '{other}' skipped"));
        }
    }
}

/// Collect inline `text` children of a block node into styled `Span`s.
fn collect_spans(node: &RawNode) -> Vec<Span> {
    let mut spans: Vec<Span> = Vec::new();
    for child in &node.content {
        if child.node_type == "text" {
            if let Some(t) = &child.text {
                if t.is_empty() {
                    continue;
                }
                let bold = child.marks.iter().any(|m| m.mark_type == "bold");
                let italic = child.marks.iter().any(|m| m.mark_type == "italic");
                let variant = match (bold, italic) {
                    (true, true) => FontVariant::BoldItalic,
                    (true, false) => FontVariant::Bold,
                    (false, true) => FontVariant::Italic,
                    (false, false) => FontVariant::Regular,
                };
                // Merge with previous span when variant matches.
                if let Some(last) = spans.last_mut() {
                    if last.variant == variant {
                        last.text.push_str(t);
                        continue;
                    }
                }
                spans.push(Span {
                    text: t.clone(),
                    variant,
                });
            }
        }
    }
    spans
}

/// Strip a trailing character extension (V.O., O.S., CONT'D, O.C.)
/// from a character cue, in either parenthesized or bare form.
fn strip_extension(raw: &str) -> String {
    const EXTS: [&str; 4] = ["V.O.", "O.S.", "CONT'D", "O.C."];
    let r = raw.trim();
    let up = r.to_uppercase();
    for e in EXTS {
        let paren = format!("({e})");
        let bare = format!(" {e}");
        if up.ends_with(&paren) {
            return r[..r.len() - paren.len()].trim().to_string();
        }
        if up.ends_with(&bare) {
            return r[..r.len() - bare.len()].trim().to_string();
        }
    }
    r.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_basic_document_with_all_element_types() {
        let json = r#"{
            "type": "doc",
            "schemaVersion": 1,
            "content": [
                {"type": "scene_heading", "content": [
                    {"type": "text", "text": "INT. COFFEE SHOP - DAY"}]},
                {"type": "action", "content": [
                    {"type": "text", "text": "Rain lashes the windows."}]},
                {"type": "character", "content": [
                    {"type": "text", "text": "MARA"}]},
                {"type": "dialogue", "content": [
                    {"type": "text", "text": "I need to tell you something."}]},
                {"type": "parenthetical", "content": [
                    {"type": "text", "text": "(quietly)"}]},
                {"type": "transition", "content": [
                    {"type": "text", "text": "CUT TO:"}]},
                {"type": "shot", "content": [
                    {"type": "text", "text": "CLOSE ON THE CUP"}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(doc.elements.len(), 7);
        assert!(doc.warnings.is_empty());
        assert_eq!(doc.elements[0].kind, ElementType::SceneHeading);
        assert_eq!(doc.elements[1].kind, ElementType::Action);
        assert_eq!(doc.elements[2].kind, ElementType::Character);
        assert_eq!(doc.elements[2].character_name.as_deref(), Some("MARA"));
        assert_eq!(doc.elements[3].kind, ElementType::Dialogue);
        assert_eq!(doc.elements[4].kind, ElementType::Parenthetical);
        assert_eq!(doc.elements[5].kind, ElementType::Transition);
        assert_eq!(doc.elements[6].kind, ElementType::Shot);
    }

    #[test]
    fn maps_marks_to_font_variants() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "action", "content": [
                    {"type": "text", "text": "plain ", "marks": []},
                    {"type": "text", "text": "bold ", "marks": [{"type": "bold"}]},
                    {"type": "text", "text": "italic ", "marks": [{"type": "italic"}]},
                    {"type": "text", "text": "both", "marks": [{"type": "bold"}, {"type": "italic"}]}
                ]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        let spans = &doc.elements[0].spans;
        assert_eq!(spans.len(), 4);
        assert_eq!(spans[0].variant, FontVariant::Regular);
        assert_eq!(spans[1].variant, FontVariant::Bold);
        assert_eq!(spans[2].variant, FontVariant::Italic);
        assert_eq!(spans[3].variant, FontVariant::BoldItalic);
    }

    #[test]
    fn adjacent_same_variant_spans_merge() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "action", "content": [
                    {"type": "text", "text": "one "},
                    {"type": "text", "text": "two "},
                    {"type": "text", "text": "three"}
                ]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(doc.elements[0].spans.len(), 1);
        assert_eq!(doc.elements[0].spans[0].text, "one two three");
    }

    #[test]
    fn section_heading_is_dropped_silently() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "section_heading", "content": [
                    {"type": "text", "text": "Act One"}]},
                {"type": "action", "content": [
                    {"type": "text", "text": "Scene body."}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(doc.elements.len(), 1);
        assert!(doc.warnings.is_empty());
    }

    #[test]
    fn unknown_node_type_produces_warning() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "hologram", "content": [
                    {"type": "text", "text": "???"}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(doc.elements.len(), 0);
        assert_eq!(doc.warnings.len(), 1);
        assert!(doc.warnings[0].contains("hologram"));
    }

    #[test]
    fn character_name_strips_parenthesized_extension() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "character", "content": [
                    {"type": "text", "text": "MARA (V.O.)"}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(
            doc.elements[0].character_name.as_deref(),
            Some("MARA")
        );
    }

    #[test]
    fn character_name_strips_bare_extension() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "character", "content": [
                    {"type": "text", "text": "MARA CONT'D"}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(
            doc.elements[0].character_name.as_deref(),
            Some("MARA")
        );
    }

    #[test]
    fn character_name_uppercased() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "character", "content": [
                    {"type": "text", "text": "mara"}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(
            doc.elements[0].character_name.as_deref(),
            Some("MARA")
        );
    }

    #[test]
    fn empty_document_yields_empty_layoutdoc() {
        let doc = parse_screenplay(r#"{"type": "doc", "content": []}"#).expect("should parse");
        assert!(doc.elements.is_empty());
        assert!(doc.warnings.is_empty());
    }

    #[test]
    fn invalid_json_returns_validation_error() {
        let err = parse_screenplay("not json").expect_err("should fail");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn unicode_extensions_do_not_panic_on_strip() {
        // Multi-byte characters before an extension exercise UTF-8 slicing.
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "character", "content": [
                    {"type": "text", "text": "JOSÉ (O.S.)"}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        assert_eq!(
            doc.elements[0].character_name.as_deref(),
            Some("JOSÉ")
        );
    }

    #[test]
    fn bold_mark_inside_scene_heading_preserved() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "scene_heading", "content": [
                    {"type": "text", "text": "INT. LAB", "marks": [{"type": "bold"}]},
                    {"type": "text", "text": " - NIGHT"}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("should parse");
        let spans = &doc.elements[0].spans;
        assert_eq!(spans.len(), 2);
        assert_eq!(spans[0].variant, FontVariant::Bold);
        assert_eq!(spans[1].variant, FontVariant::Regular);
    }
}
