//! Physical page geometry for screenplay rendering.
//! All units are PostScript points (1/72 inch).

pub struct PageGeometry;

impl PageGeometry {
    /// US Letter width in points
    pub const PAPER_W: f64 = 612.0; // 8.5in
    /// US Letter height in points
    pub const PAPER_H: f64 = 792.0; // 11in
    /// Left margin (1.5in)
    pub const MARGIN_LEFT: f64 = 108.0;
    /// Right margin (1.0in)
    pub const MARGIN_RIGHT: f64 = 72.0;
    /// Top margin (1.0in from top edge)
    pub const MARGIN_TOP: f64 = 72.0;
    /// Bottom margin
    pub const MARGIN_BOTTOM: f64 = 72.0;
    /// Courier 12pt character advance width (10 cpi → 7.2pt)
    pub const CHAR_W: f64 = 7.2;
    /// Line height (single-spaced 12pt)
    pub const LINE_H: f64 = 12.0;
    /// Maximum lines per page
    pub const LINES_PER_PAGE: usize = 55;
    /// Text area width in points
    pub const TEXT_W: f64 = Self::PAPER_W - Self::MARGIN_LEFT - Self::MARGIN_RIGHT; // 432pt = 60 chars

    /// First baseline Y (from top) for line index 0
    pub const FIRST_BASELINE: f64 = Self::MARGIN_TOP + Self::LINE_H; // 84pt

    /// Page number X (right-aligned, 0.5in from right edge)
    pub const PAGE_NUM_X: f64 = Self::PAPER_W - 36.0 - 12.0; // right edge minus 0.5in, minus char width
    /// Page number baseline Y
    pub const PAGE_NUM_Y: f64 = 36.0 + 12.0; // 0.5in from top + one line
}

/// X offset (points from left paper edge) and max chars for each element type.
pub fn element_metrics(element: &str) -> (f64, usize) {
    match element {
        // (x_from_paper_left, max_chars)
        "scene_heading" => (108.0, 60), // 1.5in, 60 chars
        "action" => (108.0, 60),
        "character" => (266.4, 38), // 3.7in from left, ~38 chars
        "dialogue" => (180.0, 35),   // 2.5in from left, 35 chars
        "parenthetical" => (216.0, 26), // 3.0in from left
        "transition" => (540.0 - 7.2, 1), // right-aligned (x computed per string at render)
        "shot" => (108.0, 60),
        _ => (108.0, 60),
    }
}

/// Page number string for a 1-based page index (page 1 unnumbered).
pub fn page_number_string(page_index_1based: usize) -> Option<String> {
    if page_index_1based <= 1 {
        None
    } else {
        Some(format!("{page_index_1based}."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Design-doc invariant: baseline of line 54 sits at 720pt, leaving
    /// exactly 1in below — 72 + 54*12 + 72 == 792.
    #[test]
    fn line_budget_is_integral() {
        assert_eq!(
            PageGeometry::MARGIN_TOP + 54.0 * PageGeometry::LINE_H + PageGeometry::MARGIN_BOTTOM,
            PageGeometry::PAPER_H
        );
    }

    #[test]
    fn paper_is_us_letter() {
        assert_eq!(PageGeometry::PAPER_W, 612.0);
        assert_eq!(PageGeometry::PAPER_H, 792.0);
        assert_eq!(PageGeometry::LINES_PER_PAGE, 55);
    }

    #[test]
    fn text_area_is_60_chars() {
        assert_eq!(PageGeometry::TEXT_W, 432.0);
        assert_eq!(PageGeometry::TEXT_W / PageGeometry::CHAR_W, 60.0);
    }

    #[test]
    fn first_baseline_is_one_inch_plus_line() {
        assert_eq!(PageGeometry::FIRST_BASELINE, 84.0);
    }

    #[test]
    fn element_columns_match_spec() {
        assert_eq!(element_metrics("scene_heading"), (108.0, 60));
        assert_eq!(element_metrics("action"), (108.0, 60));
        assert_eq!(element_metrics("character").0, 266.4);
        assert_eq!(element_metrics("dialogue"), (180.0, 35));
        assert_eq!(element_metrics("parenthetical"), (216.0, 26));
        assert_eq!(element_metrics("shot"), (108.0, 60));
    }

    #[test]
    fn unknown_element_falls_back_to_action_column() {
        assert_eq!(element_metrics("nonsense"), (108.0, 60));
    }

    #[test]
    fn page_one_is_unnumbered() {
        assert!(page_number_string(1).is_none());
        assert!(page_number_string(0).is_none());
        assert_eq!(page_number_string(2).as_deref(), Some("2."));
        assert_eq!(page_number_string(37).as_deref(), Some("37."));
    }
}
