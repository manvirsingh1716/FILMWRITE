//! AST → node JSON emission and node JSON → Fountain/plain-text export.

use super::model::*;
use super::parser::parse_fountain;
use serde_json::{json, Value};

/// Convert the AST to the canonical node JSON (the shape
/// `packages/screenplay-model` defines).
pub fn ast_to_node_json(ast: &FountainAst) -> (String, ElementCounts) {
    let mut content: Vec<Value> = Vec::new();
    let mut counts = ElementCounts::default();
    let mut id_counter: u64 = 0;
    let new_id = |counter: &mut u64| {
        *counter += 1;
        format!("imported-{:08}", *counter)
    };

    for positioned in &ast.blocks {
        let block = &positioned.block;
        let node = match block {
            AstBlock::SceneHeading { text } => {
                counts.scene_headings += 1;
                let scene_id = new_id(&mut id_counter).replace("imported", "scene");
                json!({
                    "type": "scene_heading",
                    "attrs": { "id": new_id(&mut id_counter), "sceneId": scene_id },
                    "content": [{ "type": "text", "text": text }],
                })
            }
            AstBlock::Action { text, .. } | AstBlock::AsAction { text, .. } => {
                counts.actions += 1;
                // multi-line action: hard breaks become separate text runs with \n
                json!({
                    "type": "action",
                    "content": [{ "type": "text", "text": text }],
                })
            }
            AstBlock::Character { name } => {
                counts.characters += 1;
                json!({
                    "type": "character",
                    "content": [{ "type": "text", "text": name }],
                })
            }
            AstBlock::Parenthetical { text } => {
                counts.parentheticals += 1;
                json!({
                    "type": "parenthetical",
                    "content": [{ "type": "text", "text": text }],
                })
            }
            AstBlock::Dialogue { text } => {
                counts.dialogues += 1;
                json!({
                    "type": "dialogue",
                    "content": [{ "type": "text", "text": text }],
                })
            }
            AstBlock::Transition { text } => {
                counts.transitions += 1;
                json!({
                    "type": "transition",
                    "content": [{ "type": "text", "text": text }],
                })
            }
            AstBlock::Shot { text } => {
                counts.shots += 1;
                json!({
                    "type": "shot",
                    "content": [{ "type": "text", "text": text }],
                })
            }
            AstBlock::SectionHeading { level, text } => {
                counts.section_headings += 1;
                json!({
                    "type": "section_heading",
                    "attrs": { "level": level },
                    "content": [{ "type": "text", "text": text }],
                })
            }
            AstBlock::Dropped { .. } => continue,
        };
        content.push(node);
    }

    if content.is_empty() {
        content.push(json!({
            "type": "action",
            "content": [],
        }));
        counts.actions += 1;
    }

    let doc = json!({
        "type": "doc",
        "schemaVersion": 1,
        "content": content,
    });
    (serde_json::to_string(&doc).unwrap_or_default(), counts)
}

/// Import Fountain source → node JSON + title page + warnings.
pub fn import_fountain(source: &str) -> ImportResult {
    let ast = parse_fountain(source, ParseMode::Fountain);
    let (content_json, element_counts) = ast_to_node_json(&ast);
    ImportResult {
        content_json,
        title_page: ast.title_page.clone(),
        warnings: ast.warnings,
        element_counts,
    }
}

/// Import plain text with heuristics.
pub fn import_plain_text(source: &str) -> ImportResult {
    let ast = parse_fountain(source, ParseMode::PlainText);
    let (content_json, element_counts) = ast_to_node_json(&ast);
    ImportResult {
        content_json,
        title_page: ast.title_page.clone(),
        warnings: ast.warnings,
        element_counts,
    }
}

// ─── Export: node JSON → Fountain / plain text ───────────────────────────────

#[derive(Debug)]
struct SimpleNode {
    node_type: String,
    text: String,
    level: u8,
}

fn walk_nodes(value: &Value, out: &mut Vec<SimpleNode>, warnings: &mut Vec<String>) {
    let content = match value.get("content").and_then(|c| c.as_array()) {
        Some(c) => c,
        None => return,
    };
    for node in content {
        let node_type = node
            .get("type")
            .and_then(|t| t.as_str())
            .unwrap_or_default()
            .to_string();
        let mut text = String::new();
        if let Some(arr) = node.get("content").and_then(|c| c.as_array()) {
            for t in arr {
                if let Some(s) = t.get("text").and_then(|x| x.as_str()) {
                    text.push_str(s);
                }
            }
        }
        let level = node
            .get("attrs")
            .and_then(|a| a.get("level"))
            .and_then(|l| l.as_u64())
            .unwrap_or(1) as u8;
        match node_type.as_str() {
            "scene_heading" | "action" | "character" | "dialogue" | "parenthetical"
            | "transition" | "shot" | "section_heading" => {
                out.push(SimpleNode { node_type, text, level });
            }
            "doc" => walk_nodes(node, out, warnings),
            other => {
                warnings.push(format!("unknown node type '{other}' skipped in export"));
            }
        }
    }
}

fn needs_force(kind: &str, line: &str) -> bool {
    // Would this line re-parse as a different element?
    let up = line.to_uppercase();
    let scene = ["INT.", "EXT.", "EST.", "I/E.", "INT/EXT."]
        .iter()
        .any(|p| up.starts_with(p));
    let transition = up.ends_with("TO:")
        && line
            .chars()
            .all(|c| c.is_uppercase() || c == ' ' || c == '.' || c == ':');
    let caps = !line.is_empty()
        && line.chars().any(|c| c.is_alphabetic())
        && line.chars().all(|c| !c.is_lowercase());
    match kind {
        "action" => scene || (caps && !line.contains(' ')) || line.starts_with('#') || line.starts_with('.') || line.starts_with('>') || transition,
        "dialogue" => caps && line.len() < 30 && !line.contains(' '),
        _ => false,
    }
}

/// Export node JSON to Fountain text.
pub fn export_fountain(content_json: &str, title: &TitlePageAst) -> Result<String, Vec<String>> {
    let mut warnings: Vec<String> = Vec::new();
    let doc: Value = serde_json::from_str(content_json)
        .map_err(|e| vec![format!("invalid document JSON: {e}")])?;

    let mut nodes = Vec::new();
    walk_nodes(&doc, &mut nodes, &mut warnings);

    let mut out = String::new();

    // Title page
    if !title.title.is_empty() || !title.author.is_empty() {
        out.push_str(&format!("Title: {}\n", title.title));
        if !title.credit.is_empty() {
            out.push_str(&format!("Credit: {}\n", title.credit));
        }
        if !title.author.is_empty() {
            out.push_str(&format!("Author: {}\n", title.author));
        }
        if !title.source.is_empty() {
            out.push_str(&format!("Source: {}\n", title.source));
        }
        if !title.draft_date.is_empty() {
            out.push_str(&format!("Draft date: {}\n", title.draft_date));
        }
        if !title.contact.is_empty() {
            out.push_str(&format!("Contact: {}\n", title.contact.replace('\n', "\n\t")));
        }
        out.push_str("\n\n");
    }

        for node in &nodes {
        let text = node.text.trim();
        if text.is_empty() && node.node_type != "action" {
            continue;
        }
        match node.node_type.as_str() {
            "scene_heading" => {
                if !out.is_empty() {
                    out.push_str("\n\n");
                }
                let line = text.to_uppercase();
                out.push_str(&line);
                out.push('\n');
            }
            "action" => {
                if !out.is_empty() {
                    out.push('\n');
                }
                let mut line = text.to_string();
                if needs_force("action", text) {
                    line = format!("!{line}");
                }
                out.push_str(&line);
                out.push('\n');
            }
            "character" => {
                out.push('\n');
                if text.is_empty() {
                    warnings.push("empty character cue exported with @ sigil".into());
                    out.push_str("@\n");
                } else if !text.chars().all(|c| c.is_uppercase() || !c.is_alphabetic()) {
                    // would not re-parse as character — force
                    out.push_str(&format!("@{text}\n"));
                } else {
                    out.push_str(&format!("{text}\n"));
                }
            }
            "dialogue" => {
                out.push_str(text);
                out.push('\n');
            }
            "parenthetical" => {
                out.push_str(&format!("{text}\n"));
            }
            "transition" => {
                out.push('\n');
                out.push_str(&format!("> {}\n", text.to_uppercase()));
            }
            "shot" => {
                out.push('\n');
                out.push_str(&format!("!{}\n", text.to_uppercase()));
            }
            "section_heading" => {
                if !out.is_empty() {
                    out.push('\n');
                }
                let hashes: String = "#".repeat(node.level.clamp(1, 6) as usize);
                out.push_str(&format!("{hashes} {text}\n"));
            }
            _ => {}
        }
    }

    Ok(out)
}

/// Export node JSON to plain text.
pub fn export_plain_text(content_json: &str, title: &TitlePageAst) -> Result<String, Vec<String>> {
    let mut warnings: Vec<String> = Vec::new();
    let doc: Value = serde_json::from_str(content_json)
        .map_err(|e| vec![format!("invalid document JSON: {e}")])?;

    let mut nodes = Vec::new();
    walk_nodes(&doc, &mut nodes, &mut warnings);

    let mut out = String::new();

    if !title.title.is_empty() {
        out.push_str(&format!("{}\n\n", title.title.to_uppercase()));
        if !title.author.is_empty() {
            out.push_str(&format!("Written by\n{}\n\n", title.author));
        }
    }

    let mut first = true;
    for node in &nodes {
        let text = node.text.trim();
        if text.is_empty() {
            continue;
        }
        if !first {
            out.push('\n');
        }
        match node.node_type.as_str() {
            "scene_heading" | "transition" | "shot" => {
                out.push_str(&text.to_uppercase());
                out.push('\n');
            }
            "section_heading" => {
                out.push_str(&format!("== {text} ==\n"));
            }
            _ => {
                out.push_str(text);
                out.push('\n');
            }
        }
        first = false;
    }

    Ok(out)
}
