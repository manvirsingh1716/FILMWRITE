//! PDF export pipeline for FRAMEWRIGHT.
//!
//! # Pipeline
//! `parse` → `layout` → `paginate` → `title_page` + `render`
//!
//! All units are PostScript points (pt, 1/72 inch) unless noted otherwise.

pub mod geometry;
pub mod layout;
pub mod paginate;
pub mod parse;
pub mod render;
pub mod title_page;
