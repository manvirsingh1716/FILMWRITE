//! AST types for Fountain/plain-text interchange.

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WarningKind {
    Unsupported,
    Dropped,
    HeuristicGuess,
    Ambiguous,
    PathIssue,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportWarning {
    pub kind: WarningKind,
    pub line: usize,
    pub message: String,
    pub excerpt: String,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct TitlePageAst {
    pub title: String,
    pub credit: String,
    pub author: String,
    pub source: String,
    pub draft_date: String,
    pub contact: String,
    pub notes: String,
}

/// A parsed block before node-JSON emission.
#[derive(Debug, Clone, PartialEq)]
pub enum AstBlock {
    SceneHeading { text: String },
    Action { text: String, centered: bool },
    Character { name: String },
    Parenthetical { text: String },
    Dialogue { text: String },
    Transition { text: String },
    Shot { text: String },
    SectionHeading { level: u8, text: String },
    /// Construct rendered as plain action (e.g. centered text)
    AsAction { text: String, reason: &'static str },
    /// Construct not representable; text preserved in the warning
    Dropped { reason: &'static str },
}

#[derive(Debug, Clone)]
pub struct PositionedBlock {
    pub block: AstBlock,
    pub line: usize,
}

#[derive(Debug, Clone, Default)]
pub struct FountainAst {
    pub title_page: TitlePageAst,
    pub blocks: Vec<PositionedBlock>,
    pub warnings: Vec<ImportWarning>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ParseMode {
    Fountain,
    PlainText,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct ElementCounts {
    pub scene_headings: usize,
    pub actions: usize,
    pub characters: usize,
    pub dialogues: usize,
    pub parentheticals: usize,
    pub transitions: usize,
    pub shots: usize,
    pub section_headings: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportResult {
    pub content_json: String,
    pub title_page: TitlePageAst,
    pub warnings: Vec<ImportWarning>,
    pub element_counts: ElementCounts,
}
