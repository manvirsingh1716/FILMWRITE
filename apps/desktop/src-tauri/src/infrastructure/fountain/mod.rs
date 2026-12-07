//! Fountain and plain-text import/export.
//!
//! Pure functions: source text → AST → node JSON, and the reverse.
//! The `ParseMode` switches sigil handling (Fountain) vs heuristics
//! (PlainText).

mod model;
mod parser;
mod export;

pub use model::*;
pub use parser::parse_fountain;
pub use export::{import_fountain, import_plain_text, export_fountain, export_plain_text};

#[cfg(test)]
mod tests;
