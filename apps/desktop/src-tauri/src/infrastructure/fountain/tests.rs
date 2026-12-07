//! Fountain round-trip and mapping tests.

use super::*;

fn doc_json(blocks_json: &str) -> String {
    format!(r#"{{"type":"doc","schemaVersion":1,"content":[{blocks_json}]}}"#)
}

#[test]
fn imports_basic_scene() {
    let src = "INT. HOUSE - DAY\n\nA man enters.\n\nBOB\nHi there.\n";
    let result = import_fountain(src);
    assert_eq!(result.element_counts.scene_headings, 1);
    assert_eq!(result.element_counts.actions, 1);
    assert_eq!(result.element_counts.characters, 1);
    assert_eq!(result.element_counts.dialogues, 1);
    assert!(result.content_json.contains("INT. HOUSE - DAY"));
    assert!(result.content_json.contains("A man enters."));
    assert!(result.content_json.contains("BOB"));
}

#[test]
fn imports_transition_and_shot() {
    let src = "INT. X - DAY\n\nAction here.\n\nCUT TO:\n\nINT. Y - NIGHT\n\nCLOSE ON\nthe face.\n";
    let result = import_fountain(src);
    assert_eq!(result.element_counts.transitions, 1);
    assert_eq!(result.element_counts.shots, 1);
}

#[test]
fn imports_title_page() {
    let src = "Title: MY SCRIPT\nAuthor: Jane Doe\n\nINT. X - DAY\n\nAction.\n";
    let result = import_fountain(src);
    assert_eq!(result.title_page.title, "MY SCRIPT");
    assert_eq!(result.title_page.author, "Jane Doe");
}

#[test]
fn drops_notes_with_warning() {
    let src = "INT. X - DAY\n\n[[a note]]\n\nAction.\n";
    let result = import_fountain(src);
    assert!(result
        .warnings
        .iter()
        .any(|w| w.kind == WarningKind::Dropped));
}

#[test]
fn round_trip_fountain() {
    // Build a doc JSON, export, re-import, compare counts.
    let doc = doc_json(
        r#"
        {"type":"scene_heading","content":[{"type":"text","text":"INT. HOUSE - DAY"}]},
        {"type":"action","content":[{"type":"text","text":"A man enters the room."}]},
        {"type":"character","content":[{"type":"text","text":"BOB"}]},
        {"type":"dialogue","content":[{"type":"text","text":"Hello there."}]},
        {"type":"transition","content":[{"type":"text","text":"CUT TO:"}]},
        {"type":"scene_heading","content":[{"type":"text","text":"EXT. STREET - NIGHT"}]},
        {"type":"action","content":[{"type":"text","text":"Rain falls."}]}
        "#,
    );
    let title = TitlePageAst {
        title: "TEST".into(),
        author: "Jane".into(),
        ..Default::default()
    };
    let fountain = export_fountain(&doc, &title).expect("export");
    let reimported = import_fountain(&fountain);
    assert_eq!(reimported.element_counts.scene_headings, 2);
    assert_eq!(reimported.element_counts.actions, 2);
    assert_eq!(reimported.element_counts.characters, 1);
    assert_eq!(reimported.element_counts.dialogues, 1);
    assert_eq!(reimported.element_counts.transitions, 1);
    assert_eq!(reimported.title_page.title, "TEST");
    assert!(reimported.content_json.contains("INT. HOUSE - DAY"));
    assert!(reimported.content_json.contains("A man enters the room."));
    assert!(reimported.content_json.contains("BOB"));
    assert!(reimported.content_json.contains("Hello there."));
    assert!(reimported.content_json.contains("Rain falls."));
}

#[test]
fn plain_text_import_keeps_text() {
    let src = "INT. HOUSE - DAY\n\nA man enters.\n\nBOB\nHi there.\n\nEXT. YARD - DAY\n\nSun.\n";
    let result = import_plain_text(src);
    assert!(result.content_json.contains("A man enters."));
    assert!(result.content_json.contains("Hi there."));
    assert!(result.content_json.contains("Sun."));
    assert!(result
        .warnings
        .iter()
        .any(|w| w.kind == WarningKind::HeuristicGuess));
}

#[test]
fn plain_text_export_round_trip() {
    let doc = doc_json(
        r#"
        {"type":"scene_heading","content":[{"type":"text","text":"INT. X - DAY"}]},
        {"type":"action","content":[{"type":"text","text":"Something happens."}]}
        "#,
    );
    let title = TitlePageAst::default();
    let text = export_plain_text(&doc, &title).expect("export");
    assert!(text.contains("INT. X - DAY"));
    assert!(text.contains("Something happens."));
    let reimported = import_plain_text(&text);
    assert!(reimported.content_json.contains("INT. X - DAY"));
    assert!(reimported.content_json.contains("Something happens."));
}

#[test]
fn empty_source_yields_empty_action() {
    let result = import_fountain("");
    assert!(result.content_json.contains("\"action\""));
}
