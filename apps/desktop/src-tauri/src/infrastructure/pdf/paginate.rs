//! Pagination: line stream → `Vec<Page>` with keep-together, widow control
//! and dialogue-continuation (`(MORE)` / `(CONT'D)`) rules.
//!
//! The paginator is a pure function of the layout stream. Pages hold at
//! most `PageGeometry::LINES_PER_PAGE` (55) line slots; blank separators
//! occupy a slot but emit no `PlacedLine`.

use super::geometry::PageGeometry;
use super::layout::{LayoutLine, LineKind};
use super::parse::{ElementType, FontVariant};

/// A placed line with absolute coordinates.
#[derive(Debug, Clone, PartialEq)]
pub struct PlacedLine {
    /// Final render text (uppercased if the element requires it).
    pub text: String,
    /// (text, variant) pairs, uppercased alongside `text`.
    pub spans: Vec<(String, FontVariant)>,
    /// Points from the left paper edge.
    pub x: f64,
    /// Baseline, points from the top of the page.
    pub y: f64,
    /// Dominant variant (for single-font rendering).
    pub variant: FontVariant,
    /// Underline this line (title-page title).
    pub underlined: bool,
}

/// A rendered page.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Page {
    pub lines: Vec<PlacedLine>,
    /// 1-based; 0 for the title page.
    pub number: usize,
    /// False for page 1 and the title page.
    pub has_number: bool,
    /// True if a dialogue (MORE) split happened at the bottom.
    pub more_at_bottom: bool,
}

/// Result of the pagination pass.
#[derive(Debug, Clone, PartialEq)]
pub struct PaginationResult {
    pub pages: Vec<Page>,
}

const LINES: usize = PageGeometry::LINES_PER_PAGE;
const MORE_X: f64 = 180.0; // dialogue column
const CONTD_X: f64 = 266.4; // character column

/// Baseline (pt from paper top) of the given 0-based line slot.
fn baseline(slot: usize) -> f64 {
    PageGeometry::MARGIN_TOP + slot as f64 * PageGeometry::LINE_H
}

/// Build a `PlacedLine` from a stream line at a slot.
fn place(line: &LayoutLine, slot: usize) -> PlacedLine {
    let casing = |s: &str| {
        if line.uppercase {
            s.to_uppercase()
        } else {
            s.to_string()
        }
    };
    let text = casing(&line.text());
    let spans = line
        .spans
        .iter()
        .map(|s| (casing(&s.text), s.variant))
        .collect();
    let variant = line
        .spans
        .first()
        .map(|s| s.variant)
        .unwrap_or(FontVariant::Regular);
    PlacedLine {
        text,
        spans,
        x: line.x,
        y: baseline(slot),
        variant,
        underlined: false,
    }
}

/// Synthesized `(MORE)` marker at the dialogue column.
fn more_line(slot: usize) -> PlacedLine {
    PlacedLine {
        text: "(MORE)".to_string(),
        spans: vec![("(MORE)".to_string(), FontVariant::Regular)],
        x: MORE_X,
        y: baseline(slot),
        variant: FontVariant::Regular,
        underlined: false,
    }
}

/// Synthesized `NAME (CONT'D)` cue at the character column.
fn contd_line(name: &str, slot: usize) -> PlacedLine {
    let text = format!("{name} (CONT'D)");
    PlacedLine {
        spans: vec![(text.clone(), FontVariant::Regular)],
        text,
        x: CONTD_X,
        y: baseline(slot),
        variant: FontVariant::Regular,
        underlined: false,
    }
}

/// Character name for a (CONT'D) cue, derived from the cue line text
/// (extension and parenthetical stripped, uppercased).
fn cue_name(cue_text: &str) -> String {
    let base = cue_text.split('(').next().unwrap_or(cue_text).trim();
    for ext in ["V.O.", "O.S.", "O.C.", "CONT'D"] {
        if let Some(stripped) = base.strip_suffix(ext) {
            return stripped.trim().to_uppercase();
        }
    }
    base.to_uppercase()
}

/// Number of stream lines (from `i`) that belong to the block started at
/// `i` — same `block_id`, text lines (no blanks inside a block).
fn block_len(stream: &[LayoutLine], i: usize) -> usize {
    let bid = stream[i].block_id;
    let mut n = 0usize;
    let mut j = i;
    while j < stream.len() && stream[j].block_id == bid && stream[j].line_kind == LineKind::Text {
        n += 1;
        j += 1;
    }
    n
}

/// Does this element kind start an unsplittable block (keep with ≥2
/// following lines)?
fn is_fixed_block(kind: &ElementType) -> bool {
    matches!(kind, ElementType::SceneHeading | ElementType::Shot | ElementType::Transition)
}

/// Paginate the layout stream into pages of ≤55 line slots.
///
/// Loop invariant: `slots <= 55` at the top of each iteration; every
/// stream line before `i` is placed on the current or a flushed page, or
/// was dropped as a page-leading blank. Every iteration places ≥1 line or
/// flushes a page (and the fresh page always accepts the next line), so
/// the loop terminates.
pub fn paginate(stream: &[LayoutLine]) -> PaginationResult {
    let mut pages: Vec<Page> = Vec::new();
    let mut lines: Vec<PlacedLine> = Vec::new();
    let mut slots = 0usize;

    // Open dialogue-composite state.
    let mut comp_open = false;
    let mut comp_block_id = usize::MAX;
    let mut comp_name = String::new();
    let mut comp_cue_index = 0usize;
    let mut comp_rollback_lines = 0usize; // lines.len() before the cue was placed
    let mut comp_at_page_top = false;

    // Flush the current page.
    macro_rules! flush {
        ($more:expr) => {{
            pages.push(Page {
                lines: std::mem::take(&mut lines),
                number: 0,
                has_number: false,
                more_at_bottom: $more,
            });
        }};
    }

    let mut i = 0usize;
    while i < stream.len() {
        let line = &stream[i];

        // ---- Blank separator ------------------------------------------------
        if line.line_kind == LineKind::Blank {
            comp_open = false;
            if slots == 0 {
                // Never start a page with a blank.
                i += 1;
                continue;
            }
            if slots + 1 > LINES {
                let more = false;
                flush!(more);
                slots = 0;
                continue;
            }
            slots += 1;
            i += 1;
            continue;
        }

        // Text lines: close the composite when a foreign block arrives.
        if comp_open && line.block_id != comp_block_id {
            comp_open = false;
        }

        // ---- Composite member (dialogue / parenthetical / cue continuation) --
        if comp_open && line.block_id == comp_block_id {
            let remaining = block_len(stream, i);
            if slots + remaining <= LINES {
                // Whole remainder fits.
                for k in 0..remaining {
                    lines.push(place(&stream[i + k], slots));
                    slots += 1;
                }
                    i += remaining;
                continue;
            }

            let take = LINES - slots - 1; // reserve one slot for (MORE)
            if take >= 2 && remaining - take >= 2 {
                // Legal split: fill, (MORE), flush, (CONT'D) atop next page.
                for k in 0..take {
                    lines.push(place(&stream[i + k], slots));
                    slots += 1;
                }
                    lines.push(more_line(slots));
                let more = true;
                flush!(more);
                lines.push(contd_line(&comp_name, 0));
                slots = 1;
                comp_at_page_top = true;
                i += take;
                continue;
            }

            if !comp_at_page_top {
                // Not enough lines on either side: move the whole composite
                // to the next page (roll back its placed lines and the
                // preceding blank, then re-place from the cue).
                lines.truncate(comp_rollback_lines);
                let more = false;
                flush!(more);
                slots = 0;
                i = comp_cue_index;
                comp_open = false;
                continue;
            }

            // Composite starts at the page top and still overflows: hard
            // split (slots >= 1 because the cue or (CONT'D) is placed).
            let take = LINES - slots - 1;
            for k in 0..take {
                lines.push(place(&stream[i + k], slots));
                slots += 1;
            }
            lines.push(more_line(slots));
            let more = true;
            flush!(more);
            lines.push(contd_line(&comp_name, 0));
            slots = 1;
            i += take;
            continue;
        }

        let is_start = line.is_block_start;

        // ---- Fixed block: scene heading / shot / transition ------------------
        if is_start && is_fixed_block(&line.kind) {
            let blen = block_len(stream, i);
            // heading + up to 2 following lines must fit
            let follow = 2usize.min(stream.len().saturating_sub(i + blen));
            if slots > 0 && slots + blen + follow > LINES {
                // Move to next page; drop the blank at the bottom.
                let more = false;
                flush!(more);
                slots = 0;
                continue;
            }
            for k in 0..blen {
                lines.push(place(&stream[i + k], slots));
                slots += 1;
            }
            i += blen;
            continue;
        }

        // ---- Character cue (opens a dialogue composite) ------------------------
        if is_start && line.kind == ElementType::Character {
            // cue + >= 1-2 dialogue lines + margin must fit
            if slots > 0 && slots + 4 > LINES {
                let more = false;
                flush!(more);
                slots = 0;
                continue;
            }
            comp_open = true;
            comp_block_id = line.block_id;
            comp_name = cue_name(&line.text());
            comp_cue_index = i;
            comp_rollback_lines = lines.len();
            comp_at_page_top = slots == 0;
            lines.push(place(line, slots));
            slots += 1;
            i += 1;
            continue;
        }

        // ---- Splittable block start: action / standalone dialogue ------------
        if is_start {
            let blen = block_len(stream, i);
            let avail = LINES - slots;
            if blen <= avail {
                for k in 0..blen {
                    lines.push(place(&stream[i + k], slots));
                    slots += 1;
                }
                i += blen;
                    continue;
            }
            if slots == 0 {
                // Fresh page, block longer than a page: hard split keeping
                // >= 2 lines on each side.
                let take = LINES.min(blen - 2).max(2);
                for k in 0..take {
                    lines.push(place(&stream[i + k], slots));
                    slots += 1;
                }
                let more = false;
                flush!(more);
                slots = 0;
                i += take;
                continue;
            }
            if avail >= 2 && blen - avail >= 2 {
                // Widow-legal split mid-page.
                for k in 0..avail {
                    lines.push(place(&stream[i + k], slots));
                    slots += 1;
                }
                let more = false;
                flush!(more);
                slots = 0;
                i += avail;
                continue;
            }
            // Move the whole block to the next page (drop its blank).
            let more = false;
            flush!(more);
            slots = 0;
            continue;
        }

        // ---- Continuation line: general fill ----------------------------------
        if slots < LINES {
            lines.push(place(line, slots));
            slots += 1;
            i += 1;
        } else {
            let more = false;
            flush!(more);
            slots = 0;
        }
    }

    if !lines.is_empty() || pages.is_empty() {
        let more = false;
        flush!(more);
    }

    // Page 1 is unnumbered; pages >= 2 carry "n.".
    for (idx, page) in pages.iter_mut().enumerate() {
        page.number = idx + 1;
        page.has_number = page.number >= 2;
    }

    PaginationResult { pages }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tl(kind: ElementType, text: &str, block_id: usize, start: bool) -> LayoutLine {
        let x = match kind {
            ElementType::SceneHeading | ElementType::Action | ElementType::Shot => 108.0,
            ElementType::Character => 266.4,
            ElementType::Dialogue => 180.0,
            ElementType::Parenthetical => 216.0,
            ElementType::Transition => 540.0 - 7.2,
        };
        let uppercase = matches!(
            kind,
            ElementType::SceneHeading
                | ElementType::Character
                | ElementType::Transition
                | ElementType::Shot
        );
        LayoutLine {
            spans: vec![super::super::parse::Span {
                text: text.to_string(),
                variant: FontVariant::Regular,
            }],
            kind,
            line_kind: LineKind::Text,
            x,
            block_id,
            is_block_start: start,
            uppercase,
        }
    }

    fn blank(block_id: usize) -> LayoutLine {
        LayoutLine {
            spans: Vec::new(),
            kind: ElementType::Action,
            line_kind: LineKind::Blank,
            x: 0.0,
            block_id,
            is_block_start: true,
            uppercase: false,
        }
    }

    /// N one-line action elements (each: blank + line), plus a first block.
    fn many_actions(n: usize) -> Vec<LayoutLine> {
        let mut s = vec![tl(ElementType::Action, "A single action line.", 0, true)];
        for b in 1..n {
            s.push(blank(b));
            s.push(tl(ElementType::Action, "A single action line.", b, true));
        }
        s
    }

    /// One action element wrapping to `n` lines (single block).
    fn action_block(n: usize) -> Vec<LayoutLine> {
        let mut s = Vec::new();
        for i in 0..n {
            s.push(tl(
                ElementType::Action,
                "x".repeat(60).as_str(),
                0,
                i == 0,
            ));
        }
        s
    }

    #[test]
    fn up_to_55_lines_yield_a_single_page() {
        let stream = action_block(55);
        let r = paginate(&stream);
        assert_eq!(r.pages.len(), 1);
        assert_eq!(r.pages[0].lines.len(), 55);
        assert_eq!(r.pages[0].number, 1);
        assert!(!r.pages[0].has_number);
        assert!(!r.pages[0].more_at_bottom);
        // Last slot's baseline: 72 + 54 * 12.
        assert_eq!(r.pages[0].lines.last().unwrap().y, 720.0);
    }

    #[test]
    fn sixty_lines_yield_two_pages_with_55_slots_first() {
        let stream = action_block(60);
        let r = paginate(&stream);
        assert_eq!(r.pages.len(), 2);
        assert_eq!(r.pages[0].lines.len(), 55);
        // Page 1 exactly fills slots 0..54.
        assert_eq!(r.pages[0].lines.last().unwrap().y, 720.0);
        // No blanks at page 2 start: first continuation line at slot 0.
        assert_eq!(r.pages[1].lines[0].y, 72.0);
        assert_eq!(r.pages[1].lines.len(), 5);
        assert_eq!(r.pages[1].number, 2);
        assert!(r.pages[1].has_number);
    }

    #[test]
    fn scene_heading_at_bottom_moves_to_next_page() {
        // 53 action lines (slots 0..52), blank (slot 53), heading (slot 54
        // would be alone) — heading must move; the blank is dropped.
        let mut stream = action_block(53);
        stream.push(blank(1));
        stream.push(tl(ElementType::SceneHeading, "INT. ROOM - DAY", 1, true));
        stream.push(tl(ElementType::Action, "Something happens here now.", 2, true));
        stream.push(tl(ElementType::Action, "More content follows suit.", 2, false));
        let r = paginate(&stream);
        assert_eq!(r.pages.len(), 2);
        // Page 1 ends with the last action line at slot 52.
        let last = r.pages[0].lines.last().unwrap();
        assert_eq!(last.y, 72.0 + 52.0 * 12.0);
        // Page 2 starts with the heading at slot 0, followed by 2 lines.
        assert_eq!(r.pages[1].lines[0].text, "INT. ROOM - DAY");
        assert_eq!(r.pages[1].lines[0].y, 72.0);
        assert_eq!(r.pages[1].lines[0].x, 108.0);
        assert!(r.pages[1].lines[0].text.chars().all(|c| !c.is_lowercase()));
    }

    #[test]
    fn character_cue_near_bottom_moves_with_dialogue() {
        // 52 action lines (slots 0..51), blank (52), cue (53) — cue needs
        // 4 slots, only 2 remain: the composite moves.
        let mut stream = action_block(52);
        stream.push(blank(1));
        stream.push(tl(ElementType::Character, "MARA", 1, true));
        stream.push(tl(ElementType::Dialogue, "I knew this would happen.", 1, false));
        let r = paginate(&stream);
        assert_eq!(r.pages.len(), 2);
        // Page 1 ends with the last action line.
        assert_eq!(r.pages[0].lines.last().unwrap().y, 72.0 + 51.0 * 12.0);
        // Page 2: cue first, at least 1 dialogue line with it.
        assert_eq!(r.pages[1].lines[0].text, "MARA");
        assert_eq!(r.pages[1].lines[0].x, 266.4);
        assert_eq!(r.pages[1].lines[1].text, "I knew this would happen.");
        assert!(r.pages[1].lines.len() >= 2);
    }

    #[test]
    fn long_dialogue_splits_with_more_and_contd() {
        // 48 action lines (slots 0..47), blank (48), cue (49), 10 dialogue
        // lines: split at slot 53 with (MORE), (CONT'D) atop page 2, and
        // >= 2 lines on each side.
        let mut stream = action_block(48);
        stream.push(blank(1));
        stream.push(tl(ElementType::Character, "MARA", 1, true));
        for k in 0..10 {
            stream.push(tl(
                ElementType::Dialogue,
                &format!("Dialogue line number {k} of the speech."),
                1,
                false,
            ));
        }
        let r = paginate(&stream);
        assert_eq!(r.pages.len(), 2);
        let p1 = &r.pages[0];
        assert!(p1.more_at_bottom);
        let more = p1.lines.last().unwrap();
        assert_eq!(more.text, "(MORE)");
        assert_eq!(more.x, 180.0);
        assert_eq!(more.y, 720.0); // slot 54 — page exactly full
        // (MORE) preceded by >= 2 dialogue lines.
        let dialogue_on_p1 = p1
            .lines
            .iter()
            .filter(|l| l.x == 180.0 && l.text != "(MORE)")
            .count();
        assert!(dialogue_on_p1 >= 2, "only {dialogue_on_p1} dialogue lines on page 1");
        // Page 2 starts with the (CONT'D) cue.
        let p2 = &r.pages[1];
        assert_eq!(p2.lines[0].text, "MARA (CONT'D)");
        assert_eq!(p2.lines[0].x, 266.4);
        assert_eq!(p2.lines[0].y, 72.0);
        let contd_dialogue = p2.lines.iter().filter(|l| l.x == 180.0).count();
        assert!(contd_dialogue >= 2, "only {contd_dialogue} dialogue lines on page 2");
    }

    #[test]
    fn pagination_is_deterministic() {
        let mut stream = many_actions(40);
        stream.push(blank(40));
        stream.push(tl(ElementType::Character, "MARA", 40, true));
        stream.push(tl(ElementType::Dialogue, "Words spoken aloud.", 40, false));
        let a = paginate(&stream);
        let b = paginate(&stream);
        assert_eq!(a, b);
    }

    #[test]
    fn hundred_line_dialogue_and_two_hundred_line_action_terminate() {
        // 100-line dialogue composite.
        let mut stream = vec![tl(ElementType::Character, "MARA", 0, true)];
        for k in 0..100 {
            stream.push(tl(
                ElementType::Dialogue,
                &format!("Long speech line {k}."),
                0,
                false,
            ));
        }
        let r = paginate(&stream);
        assert!(r.pages.len() >= 2, "expected a split, got {}", r.pages.len());
        for p in &r.pages {
            assert!(p.lines.len() <= LINES);
        }
        // Page 1: cue + 53 dialogue + (MORE) = 55 slots.
        assert_eq!(r.pages[0].lines.len(), 55);
        assert!(r.pages[0].more_at_bottom);
        assert_eq!(r.pages[0].lines.last().unwrap().text, "(MORE)");
        assert_eq!(r.pages[1].lines[0].text, "MARA (CONT'D)");

        // 200-line action block.
        let stream = action_block(200);
        let r = paginate(&stream);
        assert_eq!(r.pages.len(), 4);
        let placed: usize = r.pages.iter().map(|p| p.lines.len()).sum();
        assert_eq!(placed, 200);
        for p in &r.pages {
            assert!(p.lines.len() <= LINES);
            assert!(!p.more_at_bottom);
        }
    }
}
