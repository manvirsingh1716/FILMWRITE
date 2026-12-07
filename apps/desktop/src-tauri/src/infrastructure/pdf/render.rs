//! PDF renderer: `Page`s → PDF bytes via printpdf with embedded
//! Courier Prime fonts.
//!
//! Geometry-only placement: all coordinates come from the pagination
//! result (`PlacedLine.x/y`); this module contains no layout logic.
//! printpdf's origin is bottom-left, so `y_pdf = PAPER_H - y_from_top`.

use std::io::Cursor;

use printpdf::{
    Color, Line, Mm, PdfDocument, PdfDocumentReference, Point, Pt, Rgb, IndirectFontRef,
};

use crate::error::AppError;

use super::geometry::PageGeometry;
use super::paginate::Page;
use super::parse::FontVariant;

const F_REG: &[u8] = include_bytes!("../../../resources/fonts/CourierPrime-Regular.ttf");
const F_BOLD: &[u8] = include_bytes!("../../../resources/fonts/CourierPrime-Bold.ttf");
const F_ITAL: &[u8] = include_bytes!("../../../resources/fonts/CourierPrime-Italic.ttf");
const F_BOLDITAL: &[u8] = include_bytes!("../../../resources/fonts/CourierPrime-BoldItalic.ttf");

const FONT_SIZE: f32 = 12.0;

/// Convert pt (from paper left / from bottom) to printpdf's Mm.
fn pt_to_mm(pt: f64) -> Mm {
    Mm::from(Pt(pt as f32))
}

struct Fonts {
    regular: IndirectFontRef,
    bold: IndirectFontRef,
    italic: IndirectFontRef,
    bold_italic: IndirectFontRef,
}

impl Fonts {
    fn for_variant(&self, v: &FontVariant) -> &IndirectFontRef {
        match v {
            FontVariant::Regular => &self.regular,
            FontVariant::Bold => &self.bold,
            FontVariant::Italic => &self.italic,
            FontVariant::BoldItalic => &self.bold_italic,
        }
    }
}

fn load_fonts(doc: &PdfDocumentReference) -> Result<Fonts, AppError> {
    let err = |e: printpdf::Error| AppError::Internal(format!("font embedding failed: {e}"));
    Ok(Fonts {
        regular: doc.add_external_font(Cursor::new(F_REG.to_vec())).map_err(err)?,
        bold: doc.add_external_font(Cursor::new(F_BOLD.to_vec())).map_err(err)?,
        italic: doc.add_external_font(Cursor::new(F_ITAL.to_vec())).map_err(err)?,
        bold_italic: doc
            .add_external_font(Cursor::new(F_BOLDITAL.to_vec()))
            .map_err(err)?,
    })
}

/// Render the screenplay pages (plus optional title page) to PDF bytes.
///
/// Precondition: every `PlacedLine.y` is within the paper; text is final
/// (uppercasing already applied by the paginator).
/// Postcondition: the returned bytes start with `%PDF`; page count equals
/// `pages.len() + (1 if title page present)`.
pub fn render_document(
    pages: &[Page],
    title_page: Option<&Page>,
) -> Result<Vec<u8>, AppError> {
    let doc = PdfDocument::empty("screenplay");
    let fonts = load_fonts(&doc)?;

    let paper_w = pt_to_mm(PageGeometry::PAPER_W);
    let paper_h = pt_to_mm(PageGeometry::PAPER_H);

    let all_pages: Vec<&Page> = title_page.iter().copied().chain(pages.iter()).collect();

    for page in all_pages {
        let (page_idx, layer_idx) = doc.add_page(paper_w, paper_h, "screenplay");
        let layer = doc.get_page(page_idx).get_layer(layer_idx);

        for line in &page.lines {
            // Each styled span is drawn separately; the x cursor advances
            // by 7.2pt per character (Courier monospace).
            let mut x = line.x;
            for (text, variant) in &line.spans {
                if !text.is_empty() {
                    layer.use_text(
                        text.clone(),
                        FONT_SIZE,
                        pt_to_mm(x),
                        pt_to_mm(PageGeometry::PAPER_H - line.y),
                        fonts.for_variant(variant),
                    );
                }
                x += text.chars().count() as f64 * PageGeometry::CHAR_W;
            }
            // Fallback when a line carries no spans.
            if line.spans.is_empty() && !line.text.is_empty() {
                layer.use_text(
                    line.text.clone(),
                    FONT_SIZE,
                    pt_to_mm(line.x),
                    pt_to_mm(PageGeometry::PAPER_H - line.y),
                    fonts.for_variant(&line.variant),
                );
            }

            if line.underlined && !line.text.is_empty() {
                let width = line.text.chars().count() as f64 * PageGeometry::CHAR_W;
                let y = PageGeometry::PAPER_H - (line.y - 2.0);
                layer.set_outline_color(Color::Rgb(Rgb::new(0.0, 0.0, 0.0, None)));
                layer.set_outline_thickness(0.5);
                layer.add_line(Line {
                    points: vec![
                        (Point::new(pt_to_mm(line.x), pt_to_mm(y)), false),
                        (Point::new(pt_to_mm(line.x + width), pt_to_mm(y)), false),
                    ],
                    is_closed: false,
                });
            }
        }

        if page.has_number {
            let label = format!("{}.", page.number);
            let label_width = label.chars().count() as f64 * PageGeometry::CHAR_W;
            layer.use_text(
                label,
                FONT_SIZE,
                pt_to_mm(PageGeometry::PAGE_NUM_X + 12.0 - label_width),
                pt_to_mm(PageGeometry::PAPER_H - PageGeometry::PAGE_NUM_Y),
                &fonts.regular,
            );
        }
    }

    doc.save_to_bytes()
        .map_err(|e| AppError::Internal(format!("PDF serialization failed: {e}")))
}

#[cfg(test)]
mod tests {
    use super::super::geometry::PageGeometry;
    use super::super::layout;
    use super::super::paginate::paginate;
    use super::super::parse::parse_screenplay;
    use super::super::title_page::{render as render_title, TitlePageData};
    use super::*;

    #[test]
    fn renders_pdf_magic_bytes() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "scene_heading", "content": [
                    {"type": "text", "text": "INT. ROOM - DAY"}]},
                {"type": "action", "content": [
                    {"type": "text", "text": "Rain lashes the windows."}]},
                {"type": "character", "content": [
                    {"type": "text", "text": "MARA"}]},
                {"type": "dialogue", "content": [
                    {"type": "text", "text": "I need to tell you something."}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("parse");
        let out = layout::build(&doc);
        let result = paginate(&out.lines);
        let bytes = render_document(&result.pages, None).expect("render");
        assert!(bytes.starts_with(b"%PDF"), "not a PDF: {:?}", &bytes[..8]);
    }

    #[test]
    fn page_count_matches_with_and_without_title_page() {
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "action", "content": [
                    {"type": "text", "text": "A line of action."}]}
            ]
        }"#;
        let doc = parse_screenplay(json).expect("parse");
        let out = layout::build(&doc);
        let result = paginate(&out.lines);
        assert_eq!(result.pages.len(), 1);

        // Without title page: 1 page.
        let bytes = render_document(&result.pages, None).expect("render");
        let pdf = lopdf::Document::load_mem(&bytes).expect("lopdf load");
        assert_eq!(pdf.get_pages().len(), 1);

        // With title page: 2 pages.
        let title = render_title(&TitlePageData {
            title: "The Rain".into(),
            ..Default::default()
        })
        .expect("title page");
        let bytes = render_document(&result.pages, Some(&title)).expect("render");
        let pdf = lopdf::Document::load_mem(&bytes).expect("lopdf load");
        assert_eq!(pdf.get_pages().len(), 2);
    }

    #[test]
    fn multi_page_document_renders_all_pages() {
        // A 200-line action block paginates to 4 pages.
        // 60 action elements of ~65 chars each wrap to 2 lines — well over
        // one page.
        let mut elements = String::from(r#"{"type": "doc", "content": ["#);
        for _ in 0..60 {
            elements.push_str(
                r#"{"type": "action", "content": [{"type": "text", "text": "Word word word word word word word word word word word word word"}]},"#,
            );
        }
        elements.pop();
        elements.push_str("]}");
        let doc = parse_screenplay(&elements).expect("parse");
        let out = layout::build(&doc);
        let result = paginate(&out.lines);
        let bytes = render_document(&result.pages, None).expect("render");
        let pdf = lopdf::Document::load_mem(&bytes).expect("lopdf load");
        assert_eq!(
            pdf.get_pages().len(),
            result.pages.len(),
            "PDF page count must match pagination"
        );
        assert!(result.pages.len() >= 2);
        assert!((PageGeometry::PAPER_W - 612.0).abs() < 1e-9);
    }
}
