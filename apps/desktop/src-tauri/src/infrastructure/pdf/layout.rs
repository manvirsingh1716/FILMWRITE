//! Layout pass: `LayoutDoc` → flat line stream.
//!
//! Two stages:
//! 1. `wrap_element` — greedy word wrap of styled spans at the element's
//!    column width, hyphen-breaking unbreakable overflow words (warned).
//! 2. `build` — assemble the flat `Vec<LayoutLine>` with blank-line spacing
//!    and dialogue-composite grouping (shared `block_id`).

use super::geometry::element_metrics;
use super::parse::{Element, ElementType, FontVariant, LayoutDoc, Span};

/// What a layout line is.
#[derive(Debug, Clone, PartialEq)]
pub enum LineKind {
    /// A normal text line of an element
    Text,
    /// A blank spacing line
    Blank,
    /// (MORE) marker at page bottom of split dialogue
    More,
    /// CHARACTER (CONT'D) at page top of continued dialogue
    Contd { name: String },
}

/// One output line.
#[derive(Debug, Clone, PartialEq)]
pub struct LayoutLine {
    /// Spans (with styles) in order
    pub spans: Vec<Span>,
    /// Element type this line belongs to
    pub kind: ElementType,
    pub line_kind: LineKind,
    /// X offset in points from paper left (blank lines: 0)
    pub x: f64,
    /// Composite block id — character+parenthetical+dialogue lines share one id
    pub block_id: usize,
    /// Is this the first line of the block (for keep-with-next logic)
    pub is_block_start: bool,
    /// Render-time uppercase (scene heading, character, transition, shot)
    pub uppercase: bool,
}

impl LayoutLine {
    /// Plain text of this line (empty for blanks).
    pub fn text(&self) -> String {
        self.spans.iter().map(|s| s.text.as_str()).collect()
    }
}

/// Result of the layout pass.
pub struct LayoutOutput {
    pub lines: Vec<LayoutLine>,
    pub warnings: Vec<String>,
}

/// Element-kind key used with `geometry::element_metrics`.
fn kind_key(kind: &ElementType) -> &'static str {
    match kind {
        ElementType::SceneHeading => "scene_heading",
        ElementType::Action => "action",
        ElementType::Character => "character",
        ElementType::Dialogue => "dialogue",
        ElementType::Parenthetical => "parenthetical",
        ElementType::Transition => "transition",
        ElementType::Shot => "shot",
    }
}

/// Column width (chars) per element kind — design-doc layout table.
fn max_chars_for(kind: &ElementType) -> usize {
    match kind {
        ElementType::SceneHeading | ElementType::Action | ElementType::Shot
        | ElementType::Transition => 60,
        ElementType::Character => 32,
        ElementType::Dialogue => 35,
        ElementType::Parenthetical => 20,
    }
}

/// X offset (pt from paper left) per element kind.
fn x_for(kind: &ElementType) -> f64 {
    element_metrics(kind_key(kind)).0
}

/// Does this kind belong to a dialogue composite?
fn is_dialogue_member(kind: &ElementType) -> bool {
    matches!(kind, ElementType::Character | ElementType::Parenthetical | ElementType::Dialogue)
}

/// True when the kind's output is uppercased at render time.
fn is_uppercase(kind: &ElementType) -> bool {
    matches!(
        kind,
        ElementType::SceneHeading | ElementType::Character | ElementType::Transition | ElementType::Shot
    )
}

/// Full concatenated text of an element.
fn elem_text(e: &Element) -> String {
    e.spans.iter().map(|s| s.text.as_str()).collect()
}

/// One wrap token: a word with its font variant and whether at least one
/// space separated it from the previous token.
struct Token {
    word: String,
    variant: FontVariant,
    space_before: bool,
}

/// Split an element's spans into word tokens, preserving mid-word span
/// boundaries (no space is inserted when two spans join inside a word).
fn tokenize(spans: &[Span]) -> Vec<Token> {
    let mut tokens: Vec<Token> = Vec::new();
    let mut prev: Option<char> = None;
    for span in spans {
        let mut cur = String::new();
        let mut cur_space = false;
        for ch in span.text.chars() {
            if ch == ' ' || ch == '\t' {
                if !cur.is_empty() {
                    tokens.push(Token {
                        word: std::mem::take(&mut cur),
                        variant: span.variant,
                        space_before: cur_space,
                    });
                }
            } else {
                if cur.is_empty() {
                    cur_space = prev.is_some_and(|c| c == ' ' || c == '\t');
                }
                cur.push(ch);
            }
            prev = Some(ch);
        }
        if !cur.is_empty() {
            tokens.push(Token {
                word: cur,
                variant: span.variant,
                space_before: cur_space,
            });
        }
    }
    tokens
}

/// Append a text fragment to the current line, merging with the previous
/// span when the font variant matches.
fn append_text(line: &mut Vec<Span>, variant: FontVariant, text: &str) {
    if line.last().map(|s: &Span| s.variant) == Some(variant) {
        line.last_mut().unwrap().text.push_str(text);
    } else {
        line.push(Span {
            text: text.to_string(),
            variant,
        });
    }
}

/// Greedy word wrap of one element's spans at `max_chars`.
///
/// Postcondition: the plain-text concatenation of the returned lines
/// (single space between lines, single spaces between words) equals the
/// input text with runs of whitespace collapsed; no line exceeds
/// `max_chars` unless a single unbreakable word was hyphen-broken (warned).
pub fn wrap_element(
    element: &Element,
    max_chars: usize,
    warnings: &mut Vec<String>,
) -> Vec<Vec<Span>> {
    let tokens = tokenize(&element.spans);
    let mut lines: Vec<Vec<Span>> = Vec::new();
    let mut cur: Vec<Span> = Vec::new();
    let mut cur_len = 0usize;

    for token in tokens {
        let wlen = token.word.chars().count();
        let sep = if cur_len > 0 && token.space_before { 1 } else { 0 };

        if cur_len + sep + wlen <= max_chars {
            if sep == 1 {
                // Trailing separator attaches to the previous span regardless
                // of the incoming word's variant.
                cur.last_mut().unwrap().text.push(' ');
            }
            append_text(&mut cur, token.variant, &token.word);
            cur_len += sep + wlen;
            continue;
        }

        // Word does not fit: flush the current line.
        if cur_len > 0 {
            lines.push(std::mem::take(&mut cur));
        }

        if wlen <= max_chars {
            append_text(&mut cur, token.variant, &token.word);
            cur_len = wlen;
        } else {
            // Unbreakable word longer than the column: hyphen-break.
            let preview: String = token.word.chars().take(12).collect();
            warnings.push(format!(
                "word longer than {max_chars} characters was hyphen-broken: '{preview}'"
            ));
            let chunk = max_chars.saturating_sub(1).max(1);
            let rest: Vec<char> = token.word.chars().collect();
            let mut start = 0usize;
            while rest.len() - start > max_chars {
                let mut text: String = rest[start..start + chunk].iter().collect();
                text.push('-');
                lines.push(vec![Span {
                    text,
                    variant: token.variant,
                }]);
                start += chunk;
            }
            let tail: String = rest[start..].iter().collect();
            append_text(&mut cur, token.variant, &tail);
            cur_len = tail.chars().count();
        }
    }

    if cur_len > 0 {
        lines.push(cur);
    }
    lines
}

/// Build the flat line stream for a whole document.
///
/// Spacing rules:
/// - first element of the document: no leading blank;
/// - 1 blank line before every new block (element or dialogue composite);
/// - 0 blank lines between the members of a dialogue composite
///   (character → parenthetical? → dialogue → parenthetical? → dialogue…),
///   all sharing one `block_id`.
pub fn build(doc: &LayoutDoc) -> LayoutOutput {
    let mut lines: Vec<LayoutLine> = Vec::new();
    let mut warnings: Vec<String> = doc.warnings.clone();
    let mut block_id: usize = 0;

    let mut i = 0usize;
    while i < doc.elements.len() {
        let elem = &doc.elements[i];
        if elem_text(elem).trim().is_empty() {
            i += 1;
            continue;
        }

        // Determine the block: a character starts a dialogue composite that
        // swallows following parenthetical/dialogue elements.
        let is_composite = elem.kind == ElementType::Character;
        let mut group: Vec<usize> = vec![i];
        let mut next = i + 1;
        if is_composite {
            while next < doc.elements.len() {
                let k = &doc.elements[next].kind;
                if *k == ElementType::Parenthetical || *k == ElementType::Dialogue {
                    group.push(next);
                    next += 1;
                } else {
                    break;
                }
            }
        }

        // A dialogue/parenthetical with no open character cue is a
        // standalone block (formatting anomaly, warned).
        if i > 0
            && matches!(elem.kind, ElementType::Dialogue | ElementType::Parenthetical)
            && !is_dialogue_member(&doc.elements[i - 1].kind)
        {
            warnings.push(format!(
                "{} element without a preceding character cue",
                kind_key(&elem.kind)
            ));
        }

        // Blank separator before the block (not before the first block).
        if !lines.is_empty() {
            lines.push(LayoutLine {
                spans: Vec::new(),
                kind: elem.kind.clone(),
                line_kind: LineKind::Blank,
                x: 0.0,
                block_id,
                is_block_start: true,
                uppercase: false,
            });
        }

        // Emit the block's elements.
        for &idx in &group {
            let member = &doc.elements[idx];
            if elem_text(member).trim().is_empty() {
                continue;
            }
            emit_element(&mut lines, member, block_id, &mut warnings);
        }

        block_id += 1;
        i = if is_composite { next } else { i + 1 };
    }

    LayoutOutput { lines, warnings }
}

/// Wrap one element and push its lines (no separators).
fn emit_element(
    lines: &mut Vec<LayoutLine>,
    elem: &Element,
    block_id: usize,
    warnings: &mut Vec<String>,
) {
    let max_chars = max_chars_for(&elem.kind);
    let wrapped = wrap_element(elem, max_chars, warnings);

    for (li, line_spans) in wrapped.iter().enumerate() {
        let x = if elem.kind == ElementType::Transition {
            // Right-align: text right edge at 540pt (paper width − right margin).
            let chars: usize = line_spans.iter().map(|s| s.text.chars().count()).sum();
            540.0 - (chars as f64) * 7.2
        } else {
            x_for(&elem.kind)
        };

        lines.push(LayoutLine {
            spans: line_spans.clone(),
            kind: elem.kind.clone(),
            line_kind: LineKind::Text,
            x,
            block_id,
            is_block_start: li == 0,
            uppercase: is_uppercase(&elem.kind),
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn span(text: &str) -> Span {
        Span {
            text: text.to_string(),
            variant: FontVariant::Regular,
        }
    }

    fn elem(kind: ElementType, text: &str) -> Element {
        let is_char = kind == ElementType::Character;
        Element {
            kind,
            spans: vec![span(text)],
            character_name: if is_char {
                Some(text.trim().to_uppercase())
            } else {
                None
            },
        }
    }

    fn doc(elements: Vec<Element>) -> LayoutDoc {
        LayoutDoc {
            elements,
            warnings: Vec::new(),
        }
    }

    #[test]
    fn action_wraps_at_60_chars() {
        // 60 + 5 words: "a " repeated to force a second line.
        let word = "word".to_string();
        let text: String = std::iter::repeat_n(format!("{word} "), 16)
            .collect::<String>()
            .trim_end()
            .to_string();
        // 16 * 5 - 1 = 79 chars → 2 lines at 60.
        let e = elem(ElementType::Action, &text);
        let wrapped = wrap_element(&e, 60, &mut Vec::new());
        assert!(wrapped.len() >= 2);
        for line in &wrapped {
            let len: usize = line.iter().map(|s| s.text.chars().count()).sum();
            assert!(len <= 60, "line exceeds 60: {len}");
        }
        // Greedy: first line should be the longest possible.
        let first: usize = wrapped[0].iter().map(|s| s.text.chars().count()).sum();
        assert!(first > 55, "first line not greedy: {first}");
    }

    #[test]
    fn dialogue_wraps_at_35_chars() {
        let text = "This is a long piece of dialogue that must wrap at thirty-five characters.";
        let e = elem(ElementType::Dialogue, text);
        let wrapped = wrap_element(&e, 35, &mut Vec::new());
        assert!(wrapped.len() >= 2);
        for line in &wrapped {
            let len: usize = line.iter().map(|s| s.text.chars().count()).sum();
            assert!(len <= 35, "line exceeds 35: {len}");
        }
    }

    #[test]
    fn long_word_hyphen_breaks_with_warning() {
        let word = "x".repeat(100);
        let e = elem(ElementType::Action, &word);
        let mut warnings = Vec::new();
        let wrapped = wrap_element(&e, 60, &mut warnings);
        assert_eq!(warnings.len(), 1, "expected a hyphen warning");
        assert!(warnings[0].contains("hyphen"));
        assert!(wrapped.len() >= 2);
        for line in &wrapped {
            let len: usize = line.iter().map(|s| s.text.chars().count()).sum();
            assert!(len <= 60, "broken chunk exceeds column: {len}");
        }
        // First chunk: 59 chars + hyphen = 60.
        let first_len: usize = wrapped[0].iter().map(|s| s.text.chars().count()).sum();
        assert_eq!(first_len, 60);
        assert!(wrapped[0][0].text.ends_with('-'));
    }

    #[test]
    fn wrapped_lines_concatenate_to_input() {
        let text = "The rain in Spain falls mainly on the plain and everywhere else besides";
        let e = elem(ElementType::Action, text);
        let wrapped = wrap_element(&e, 20, &mut Vec::new());
        let joined: String = wrapped
            .iter()
            .map(|line| line.iter().map(|s| s.text.as_str()).collect::<String>())
            .collect::<Vec<_>>()
            .join(" ");
        assert_eq!(joined, text);
    }

    #[test]
    fn styled_spans_merge_in_output_lines() {
        let e = Element {
            kind: ElementType::Action,
            spans: vec![
                Span { text: "plain ".into(), variant: FontVariant::Regular },
                Span { text: "bold".into(), variant: FontVariant::Bold },
                Span { text: " tail".into(), variant: FontVariant::Bold },
            ],
            character_name: None,
        };
        let wrapped = wrap_element(&e, 60, &mut Vec::new());
        assert_eq!(wrapped.len(), 1);
        assert_eq!(wrapped[0].len(), 2, "adjacent bold spans should merge");
        assert_eq!(wrapped[0][0].text, "plain ");
        assert_eq!(wrapped[0][1].text, "bold tail");
    }

    #[test]
    fn first_element_has_no_leading_blank() {
        let d = doc(vec![
            elem(ElementType::SceneHeading, "INT. ROOM - DAY"),
            elem(ElementType::Action, "Something happens."),
        ]);
        let out = build(&d);
        assert_eq!(out.lines[0].line_kind, LineKind::Text);
        assert_eq!(out.lines[0].text(), "INT. ROOM - DAY");
    }

    #[test]
    fn composite_has_no_internal_blanks_and_shares_block_id() {
        let d = doc(vec![
            elem(ElementType::SceneHeading, "INT. ROOM - DAY"),
            elem(ElementType::Character, "MARA"),
            elem(ElementType::Dialogue, "I have something to tell you about the rain."),
            elem(ElementType::Action, "She leaves."),
        ]);
        let out = build(&d);
        let text_lines: Vec<&LayoutLine> = out
            .lines
            .iter()
            .filter(|l| l.line_kind == LineKind::Text)
            .collect();

        // scene heading (1) + character (1) + dialogue (2 lines, 40 chars at 35)
        // + action (1)
        let char_idx = text_lines
            .iter()
            .position(|l| l.kind == ElementType::Character)
            .expect("character line");
        let char_id = text_lines[char_idx].block_id;

        // No blank between character and its dialogue.
        let char_stream_idx = out
            .lines
            .iter()
            .position(|l| l.kind == ElementType::Character && l.line_kind == LineKind::Text)
            .unwrap();
        let next = &out.lines[char_stream_idx + 1];
        assert_eq!(next.line_kind, LineKind::Text);
        assert_eq!(next.block_id, char_id, "dialogue must share the composite block id");
        assert_eq!(next.kind, ElementType::Dialogue);
        assert!(next.is_block_start, "dialogue element start");

        // Blank before the composite.
        let prev = &out.lines[char_stream_idx - 1];
        assert_eq!(prev.line_kind, LineKind::Blank);
        assert_eq!(prev.block_id, char_id, "blank carries the following block id");
        assert!(prev.is_block_start);

        // All composite lines share one block id.
        for l in out.lines.iter().filter(|l| l.block_id == char_id) {
            assert!(is_dialogue_member(&l.kind));
        }

        // Blank before the following action, with the action's block id.
        let action_idx = out
            .lines
            .iter()
            .position(|l| l.kind == ElementType::Action && l.line_kind == LineKind::Text)
            .unwrap();
        assert_eq!(out.lines[action_idx - 1].line_kind, LineKind::Blank);
        assert_ne!(out.lines[action_idx - 1].block_id, char_id);
    }

    #[test]
    fn transition_is_right_aligned() {
        let d = doc(vec![
            elem(ElementType::Action, "The end."),
            elem(ElementType::Transition, "CUT TO:"),
        ]);
        let out = build(&d);
        let t = out
            .lines
            .iter()
            .find(|l| l.kind == ElementType::Transition && l.line_kind == LineKind::Text)
            .expect("transition line");
        // 7 chars * 7.2pt, right edge at 540pt.
        assert!((t.x - (540.0 - 7.0 * 7.2)).abs() < 1e-9);
    }

    #[test]
    fn scene_heading_and_character_are_uppercase_flagged() {
        let d = doc(vec![
            elem(ElementType::SceneHeading, "int. room - day"),
            elem(ElementType::Character, "MARA"),
            elem(ElementType::Dialogue, "Hello."),
        ]);
        let out = build(&d);
        let sh = out
            .lines
            .iter()
            .find(|l| l.kind == ElementType::SceneHeading && l.line_kind == LineKind::Text)
            .unwrap();
        assert!(sh.uppercase);
        let ch = out
            .lines
            .iter()
            .find(|l| l.kind == ElementType::Character && l.line_kind == LineKind::Text)
            .unwrap();
        assert!(ch.uppercase);
        let dl = out
            .lines
            .iter()
            .find(|l| l.kind == ElementType::Dialogue && l.line_kind == LineKind::Text)
            .unwrap();
        assert!(!dl.uppercase);
        // Source text is not mutated (render-time uppercase only).
        assert_eq!(sh.text(), "int. room - day");
    }

    #[test]
    fn blank_lines_carry_following_block_id() {
        let d = doc(vec![
            elem(ElementType::Action, "One."),
            elem(ElementType::Action, "Two."),
        ]);
        let out = build(&d);
        // line 0: "One.", line 1: blank, line 2: "Two."
        assert_eq!(out.lines.len(), 3);
        assert_eq!(out.lines[0].block_id, 0);
        assert_eq!(out.lines[1].line_kind, LineKind::Blank);
        assert_eq!(out.lines[1].block_id, 1);
        assert_eq!(out.lines[1].x, 0.0);
        assert_eq!(out.lines[2].block_id, 1);
        assert!(out.lines[2].is_block_start);
    }

    #[test]
    fn parenthetical_between_dialogue_keeps_composite() {
        let d = doc(vec![
            elem(ElementType::Character, "MARA"),
            elem(ElementType::Dialogue, "First line of speech."),
            elem(ElementType::Parenthetical, "(quietly)"),
            elem(ElementType::Dialogue, "Second line of speech."),
            elem(ElementType::Action, "Silence."),
        ]);
        let out = build(&d);
        let ids: Vec<usize> = out
            .lines
            .iter()
            .filter(|l| l.line_kind == LineKind::Text && is_dialogue_member(&l.kind))
            .map(|l| l.block_id)
            .collect();
        assert!(ids.iter().all(|&id| id == ids[0]), "composite must share one block id");
        // No blanks inside the composite.
        let inside: Vec<&LayoutLine> = out
            .lines
            .iter()
            .filter(|l| is_dialogue_member(&l.kind))
            .collect();
        for window in inside.windows(2) {
            assert!(
                !(window[0].line_kind == LineKind::Blank || window[1].line_kind == LineKind::Blank),
                "no blank may appear inside a composite"
            );
        }
    }

    #[test]
    fn x_positions_match_geometry() {
        let d = doc(vec![
            elem(ElementType::Action, "Text."),
            elem(ElementType::Character, "MARA"),
            elem(ElementType::Dialogue, "Words."),
            elem(ElementType::Parenthetical, "(beat)"),
            elem(ElementType::Shot, "CLOSE ON MARA"),
        ]);
        let out = build(&d);
        for l in &out.lines {
            if l.line_kind != LineKind::Text {
                continue;
            }
            match l.kind {
                ElementType::Action | ElementType::Shot => assert_eq!(l.x, 108.0),
                ElementType::Character => assert_eq!(l.x, 266.4),
                ElementType::Dialogue => assert_eq!(l.x, 180.0),
                ElementType::Parenthetical => assert_eq!(l.x, 216.0),
                _ => {}
            }
        }
    }

    #[test]
    fn orphan_dialogue_is_warned() {
        let d = doc(vec![
            elem(ElementType::SceneHeading, "INT. ROOM - DAY"),
            elem(ElementType::Dialogue, "Nobody said this."),
        ]);
        let out = build(&d);
        assert!(
            out.warnings.iter().any(|w| w.contains("without a preceding character")),
            "warnings: {:?}",
            out.warnings
        );
    }

    #[test]
    fn parse_warnings_flow_through_build() {
        let mut d = doc(vec![elem(ElementType::Action, "Hi.")]);
        d.warnings.push("unknown node type 'x' skipped".to_string());
        let out = build(&d);
        assert!(out.warnings.iter().any(|w| w.contains("unknown node")));
    }
}
