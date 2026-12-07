//! Title page construction from `TitlePageData`.
//!
//! All text is Courier 12pt (7.2pt per character). The page is unnumbered
//! (`number: 0`, `has_number: false`) and omitted entirely when every
//! field is empty.

use serde::Deserialize;

use super::geometry::PageGeometry;
use super::paginate::{Page, PlacedLine};
use super::parse::FontVariant;

/// User-facing title-page fields (from the export dialog).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct TitlePageData {
    #[serde(default)]
    pub title: String,
    /// "Written by" attribution line.
    #[serde(default)]
    pub written_by: String,
    #[serde(default)]
    pub author: String,
    /// Multi-line (newline-separated) contact block.
    #[serde(default)]
    pub contact: String,
    #[serde(default)]
    pub draft_date: String,
}

impl TitlePageData {
    fn is_empty(&self) -> bool {
        self.title.is_empty()
            && self.written_by.is_empty()
            && self.author.is_empty()
            && self.contact.is_empty()
            && self.draft_date.is_empty()
    }
}

/// Greedy word wrap at `max_chars`.
fn wrap(text: &str, max_chars: usize) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut cur_len = 0usize;
    for word in text.split_whitespace() {
        let wlen = word.chars().count();
        let sep = if cur_len > 0 { 1 } else { 0 };
        if cur_len + sep + wlen <= max_chars {
            if sep == 1 {
                cur.push(' ');
            }
            cur.push_str(word);
            cur_len += sep + wlen;
        } else {
            if !cur.is_empty() {
                lines.push(std::mem::take(&mut cur));
            }
            cur_len = 0;
            if wlen <= max_chars {
                cur.push_str(word);
                cur_len = wlen;
            } else {
                // Unbreakable: hard-split.
                let chars: Vec<char> = word.chars().collect();
                for chunk in chars.chunks(max_chars) {
                    let seg: String = chunk.iter().collect();
                    cur_len = seg.chars().count();
                    lines.push(seg);
                }
            }
        }
    }
    if !cur.is_empty() {
        lines.push(cur);
    }
    lines
}

/// Centered x for a text of `chars` Courier 12pt characters.
fn centered_x(chars: usize) -> f64 {
    (PageGeometry::PAPER_W - chars as f64 * PageGeometry::CHAR_W) / 2.0
}

/// Right-aligned x (right edge at 540pt).
fn right_x(chars: usize) -> f64 {
    540.0 - chars as f64 * PageGeometry::CHAR_W
}

fn plain(text: &str, x: f64, y: f64, underlined: bool) -> PlacedLine {
    PlacedLine {
        text: text.to_string(),
        spans: vec![(text.to_string(), FontVariant::Regular)],
        x,
        y,
        variant: FontVariant::Regular,
        underlined,
    }
}

/// Build the title page. `None` when all fields are empty.
///
/// Baselines (pt from paper top):
/// - title: 252 (3.5in), wrap lines 12pt apart, at most 60 chars each;
/// - "Written by": last title baseline + 36 (2 blank lines);
/// - author: one line below the attribution (+12);
/// - contact: bottom-left (x = 108), last baseline at 756 (10.5in),
///   additional lines 12pt above;
/// - draft/date: bottom-right, right-aligned to x = 540, same band.
pub fn render(data: &TitlePageData) -> Option<Page> {
    if data.is_empty() {
        return None;
    }

    let mut lines: Vec<PlacedLine> = Vec::new();

    // Title block.
    let mut last_title_y = 252.0;
    if !data.title.is_empty() {
        let title = data.title.trim().to_uppercase();
        for (i, seg) in wrap(&title, 60).into_iter().enumerate() {
            let y = 252.0 + i as f64 * 12.0;
            last_title_y = y;
            lines.push(plain(&seg, centered_x(seg.chars().count()), y, true));
        }
    }

    // Byline: label 2 blank lines below the title, author 1 line below.
    if !data.author.is_empty() || !data.written_by.is_empty() {
        let label = if data.written_by.is_empty() {
            "Written by"
        } else {
            data.written_by.trim()
        };
        let label_y = last_title_y + 36.0;
        lines.push(plain(label, centered_x(label.chars().count()), label_y, false));
        if !data.author.is_empty() {
            let author = data.author.trim();
            lines.push(plain(
                author,
                centered_x(author.chars().count()),
                label_y + 12.0,
                false,
            ));
        }
    }

    // Contact block, bottom-left.
    let contact: Vec<String> = data
        .contact
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    for (i, c) in contact.iter().enumerate() {
        let y = 756.0 - (contact.len() - 1 - i) as f64 * 12.0;
        lines.push(plain(c, 108.0, y, false));
    }

    // Draft/date, bottom-right.
    let drafts: Vec<String> = data
        .draft_date
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    for (i, d) in drafts.iter().enumerate() {
        let y = 756.0 - (drafts.len() - 1 - i) as f64 * 12.0;
        lines.push(plain(d, right_x(d.chars().count()), y, false));
    }

    Some(Page {
        lines,
        number: 0,
        has_number: false,
        more_at_bottom: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_data_renders_none() {
        assert!(render(&TitlePageData::default()).is_none());
    }

    #[test]
    fn non_empty_data_renders_a_page() {
        let data = TitlePageData {
            title: "The Rain".into(),
            author: "M. Writer".into(),
            ..Default::default()
        };
        let page = render(&data).expect("should render");
        assert_eq!(page.number, 0);
        assert!(!page.has_number);
        assert!(!page.more_at_bottom);
        assert!(!page.lines.is_empty());
    }

    #[test]
    fn title_is_uppercased_centered_and_underlined_at_252() {
        let data = TitlePageData {
            title: "the rain".into(),
            ..Default::default()
        };
        let page = render(&data).expect("should render");
        let t = &page.lines[0];
        assert_eq!(t.text, "THE RAIN");
        assert_eq!(t.y, 252.0);
        assert!(t.underlined);
        // 8 chars * 7.2 = 57.6pt wide, centered on 612.
        assert!((t.x - (612.0 - 57.6) / 2.0).abs() < 1e-9);
    }

    #[test]
    fn long_title_wraps_at_60_chars() {
        let data = TitlePageData {
            title: format!("{} {}", "A".repeat(30), "B".repeat(31)),
            ..Default::default()
        };
        let page = render(&data).expect("should render");
        let titles: Vec<&PlacedLine> = page.lines.iter().filter(|l| l.underlined).collect();
        assert_eq!(titles.len(), 2);
        assert_eq!(titles[0].y, 252.0);
        assert_eq!(titles[1].y, 264.0);
        assert!(titles[0].text.chars().count() <= 60);
        assert!(titles[1].text.chars().count() <= 60);
    }

    #[test]
    fn byline_and_author_baselines_follow_the_title() {
        let data = TitlePageData {
            title: "The Rain".into(),
            written_by: "Written by".into(),
            author: "M. Writer".into(),
            ..Default::default()
        };
        let page = render(&data).expect("should render");
        // line 0: title (252), line 1: written by (252 + 36), line 2: author (+12).
        assert_eq!(page.lines[1].y, 288.0);
        assert_eq!(page.lines[1].text, "Written by");
        assert_eq!(page.lines[2].y, 300.0);
        assert_eq!(page.lines[2].text, "M. Writer");
    }

    #[test]
    fn contact_block_anchors_bottom_left() {
        let data = TitlePageData {
            contact: "M. Writer\nLos Angeles\n555-0100".into(),
            ..Default::default()
        };
        let page = render(&data).expect("should render");
        let contact: Vec<&PlacedLine> =
            page.lines.iter().filter(|l| l.x == 108.0).collect();
        assert_eq!(contact.len(), 3);
        // Last line's baseline at 756, earlier lines above.
        assert_eq!(contact[2].y, 756.0);
        assert_eq!(contact[1].y, 744.0);
        assert_eq!(contact[0].y, 732.0);
        assert_eq!(contact[2].text, "555-0100");
    }

    #[test]
    fn draft_date_anchors_bottom_right() {
        let data = TitlePageData {
            draft_date: "Draft 2\n2024-05-01".into(),
            ..Default::default()
        };
        let page = render(&data).expect("should render");
        let drafts: Vec<&PlacedLine> = page
            .lines
            .iter()
            .filter(|l| (l.x - (540.0 - l.text.chars().count() as f64 * 7.2)).abs() < 1e-9)
            .collect();
        assert_eq!(drafts.len(), 2);
        assert_eq!(drafts[1].y, 756.0);
        // Right edge at 540.
        assert!((drafts[0].x + drafts[0].text.chars().count() as f64 * 7.2 - 540.0).abs() < 1e-9);
    }
}
