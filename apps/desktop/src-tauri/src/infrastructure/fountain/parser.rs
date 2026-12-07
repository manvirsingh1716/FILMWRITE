//! Fountain / plain-text parser: source → AST.

use super::model::*;

const SCENE_PREFIXES: [&str; 6] = ["INT.", "EXT.", "EST.", "I/E.", "INT/EXT.", "I/E"];
const SHOT_KEYWORDS: [&str; 8] = [
    "AERIAL", "ANGLE ON", "CLOSE ON", "INSERT", "POV", "SPARE", "STOCK", "TITLE",
];
const TITLE_KEYS: [&str; 7] =
    ["Title:", "Credit:", "Author:", "Source:", "Draft date:", "Contact:", "Notes:"];

fn is_scene_heading(line: &str) -> bool {
    let up = line.to_uppercase();
    SCENE_PREFIXES.iter().any(|p| up.starts_with(p))
}

fn is_transition(line: &str) -> bool {
    let up = line.to_uppercase();
    up.ends_with("TO:")
        && line
            .chars()
            .all(|c| c.is_uppercase() || c == ' ' || c == '.' || c == ':')
}

fn is_shot(line: &str) -> bool {
    let up = line.to_uppercase();
    SHOT_KEYWORDS.iter().any(|k| up.starts_with(k))
}

fn is_all_caps(line: &str) -> bool {
    line.chars().any(|c| c.is_alphabetic()) && line.chars().all(|c| !c.is_lowercase())
}

fn warn(ast: &mut FountainAst, kind: WarningKind, line: usize, message: &str, excerpt: &str) {
    ast.warnings.push(ImportWarning {
        kind,
        line,
        message: message.to_string(),
        excerpt: excerpt.chars().take(60).collect(),
    });
}

/// Parse source text into an AST.
pub fn parse_fountain(source: &str, mode: ParseMode) -> FountainAst {
    let mut ast = FountainAst::default();
    let lines: Vec<&str> = source
        .strip_prefix('\u{feff}')
        .unwrap_or(source)
        .split('\n')
        .map(|l| l.trim_end_matches('\r'))
        .collect();

    let mut i = 0usize;
    let in_title = mode == ParseMode::Fountain
        && lines.iter().take(5).any(|l| l.contains(':'))
        && lines.iter().take(10).any(|l| TITLE_KEYS.iter().any(|k| l.starts_with(*k)));

    // ── Title page section (Fountain only) ────────────────────────────────
    if in_title {
        let mut current_key: Option<String> = None;
        while i < lines.len() {
            let line = lines[i];
            if line.trim().is_empty() {
                i += 1;
                // End of title block after a blank following key lines
                if current_key.is_some() {
                    break;
                }
                // Allow one blank before the first key
                if i < lines.len() && !TITLE_KEYS.iter().any(|k| lines[i].starts_with(k)) {
                    break;
                }
                continue;
            }
            let matched = TITLE_KEYS.iter().find(|k| line.starts_with(**k));
            if let Some(key) = matched {
                let value = line[key.len()..].trim().to_string();
                match *key {
                    "Title:" => ast.title_page.title = value,
                    "Credit:" => ast.title_page.credit = value,
                    "Author:" => ast.title_page.author = value,
                    "Source:" => ast.title_page.source = value,
                    "Draft date:" => ast.title_page.draft_date = value,
                    "Contact:" => ast.title_page.contact = value,
                    "Notes:" => ast.title_page.notes = value,
                    _ => {}
                }
                current_key = Some((*key).to_string());
            } else if let Some(_k) = &current_key {
                // Multi-line value continuation — append to notes
                ast.title_page.notes.push('\n');
                ast.title_page.notes.push_str(line);
            } else if line.contains(':') {
                // Unknown key
                warn(&mut ast, WarningKind::Unsupported, i + 1, "unknown title-page key preserved in notes", line);
                ast.title_page.notes.push_str(&format!("\n{line}"));
            } else {
                break;
            }
            i += 1;
        }
    }

    // ── Body ──────────────────────────────────────────────────────────────
    while i < lines.len() {
        let line = lines[i];
        let line_no = i + 1;

        if line.trim().is_empty() {
            i += 1;
            continue;
        }

        // Blank-line-separated block: gather until next blank
        let block_start = i;
        let mut block: Vec<&str> = Vec::new();
        while i < lines.len() && !lines[i].trim().is_empty() {
            block.push(lines[i]);
            i += 1;
        }
        let first = block[0];
        let _ = block_start;

        // ── Fountain sigils ────────────────────────────────────────────
        if mode == ParseMode::Fountain {
            if first.starts_with("[[") || first.ends_with("]]") {
                warn(&mut ast, WarningKind::Dropped, line_no, "note [[ ]] dropped", first);
                ast.blocks.push(PositionedBlock {
                    block: AstBlock::Dropped { reason: "note" },
                    line: line_no,
                });
                continue;
            }
            if first.starts_with("/*") || first.ends_with("*/") {
                warn(&mut ast, WarningKind::Dropped, line_no, "boneyard /* */ dropped", first);
                ast.blocks.push(PositionedBlock {
                    block: AstBlock::Dropped { reason: "boneyard" },
                    line: line_no,
                });
                continue;
            }
            if first == "===" || first == "***" {
                warn(&mut ast, WarningKind::Unsupported, line_no, "page break not supported", first);
                ast.blocks.push(PositionedBlock {
                    block: AstBlock::Dropped { reason: "page break" },
                    line: line_no,
                });
                continue;
            }
            if let Some(rest) = first.strip_prefix('#') {
                let level = first.chars().take_while(|c| *c == '#').count().min(6) as u8;
                let text = rest.trim().to_string();
                ast.blocks.push(PositionedBlock {
                    block: AstBlock::SectionHeading { level, text },
                    line: line_no,
                });
                continue;
            }
            if first.starts_with('>') && first.ends_with('<') && first.len() > 1 {
                // Centered text → action with centered flag
                let text = first[1..first.len() - 1].trim().to_string();
                if !text.is_empty() {
                    ast.blocks.push(PositionedBlock {
                        block: AstBlock::AsAction { text, reason: "centered text rendered as action" },
                        line: line_no,
                    });
                }
                continue;
            }
            if let Some(rest) = first.strip_prefix('.') {
                let text = rest.trim().to_string();
                if !text.is_empty() {
                    ast.blocks.push(PositionedBlock {
                        block: AstBlock::SceneHeading { text },
                        line: line_no,
                    });
                    continue;
                }
            }
            if let Some(rest) = first.strip_prefix('@') {
                let text = rest.trim().to_string();
                if !text.is_empty() {
                    ast.blocks.push(PositionedBlock {
                        block: AstBlock::Character { name: text },
                        line: line_no,
                    });
                    // consume dialogue
                    i = consume_dialogue(&lines, i, &mut ast, line_no);
                    continue;
                }
            }
            if let Some(rest) = first.strip_prefix('>') {
                let text = rest.trim().to_string();
                if !text.is_empty() {
                    ast.blocks.push(PositionedBlock {
                        block: AstBlock::Transition { text },
                        line: line_no,
                    });
                    continue;
                }
            }
            if let Some(rest) = first.strip_prefix('!') {
                let text = rest.trim().to_string();
                if !text.is_empty() {
                    ast.blocks.push(PositionedBlock {
                        block: AstBlock::Action { text, centered: false },
                        line: line_no,
                    });
                    continue;
                }
            }
            // Dual dialogue marker
            if first.starts_with('^') {
                warn(&mut ast, WarningKind::Unsupported, line_no, "dual dialogue not supported", first);
            }
        }

        // ── Scene heading ───────────────────────────────────────────────
        if is_scene_heading(first) {
            let mut text = first.trim().to_string();
            // Scene number suffix "#N#" — warn + strip
            if mode == ParseMode::Fountain {
                if let Some(pos) = text.find('#') {
                    if text.ends_with('#') && pos > 0 {
                        warn(&mut ast, WarningKind::Unsupported, line_no, "scene number suffix dropped", &text);
                        text = text[..pos].trim().to_string();
                    }
                }
            }
            if mode == ParseMode::PlainText {
                warn(&mut ast, WarningKind::HeuristicGuess, line_no, "detected scene heading (INT./EXT. prefix)", first);
            }
            ast.blocks.push(PositionedBlock {
                block: AstBlock::SceneHeading { text },
                line: line_no,
            });
            continue;
        }

        // ── Character + dialogue (block of multiple lines, first all-caps) ─
        let next_after_block_is_text = i < lines.len(); // something follows (heuristic refinement below)
        if is_all_caps(first)
            && first.len() <= 40
            && block.len() >= 2
            && !is_transition(first)
            && !is_shot(first)
            && !first.contains(':')
            && !first.ends_with('.')
        {
            // check next line is not blank (it's in the same block so it isn't)
            let name = first.trim().to_string();
            if mode == ParseMode::PlainText {
                warn(&mut ast, WarningKind::HeuristicGuess, line_no, "detected character cue (all-caps followed by text)", first);
            }
            ast.blocks.push(PositionedBlock {
                block: AstBlock::Character { name },
                line: line_no,
            });
            // Consume the rest of the block as dialogue/parenthetical
            let mut k = 1usize;
            while k < block.len() {
                let bl = block[k];
                let blno = line_no + k;
                if bl.trim_start().starts_with('(') && bl.trim_end().ends_with(')') {
                    ast.blocks.push(PositionedBlock {
                        block: AstBlock::Parenthetical { text: bl.trim().to_string() },
                        line: blno,
                    });
                } else {
                    // join consecutive dialogue lines with \n
                    let mut text = bl.trim_end().to_string();
                    let mut j = k + 1;
                    while j < block.len()
                        && !block[j].trim_start().starts_with('(')
                        && !is_all_caps(block[j])
                    {
                        text.push('\n');
                        text.push_str(block[j].trim());
                        j += 1;
                    }
                    k = j - 1;
                    ast.blocks.push(PositionedBlock {
                        block: AstBlock::Dialogue { text },
                        line: blno,
                    });
                }
                k += 1;
            }
            let _ = next_after_block_is_text;
            continue;
        }

        // ── Transition ──────────────────────────────────────────────────
        if is_transition(first) && block.len() == 1 {
            if mode == ParseMode::PlainText {
                warn(&mut ast, WarningKind::HeuristicGuess, line_no, "detected transition (ends in TO:)", first);
            }
            ast.blocks.push(PositionedBlock {
                block: AstBlock::Transition { text: first.trim().to_string() },
                line: line_no,
            });
            continue;
        }

        // ── Shot (remaining block lines become action) ───────────────────
        if is_shot(first) {
            ast.blocks.push(PositionedBlock {
                block: AstBlock::Shot { text: first.trim().to_string() },
                line: line_no,
            });
            if block.len() > 1 {
                let rest: Vec<&str> = block[1..].to_vec();
                let text = rest
                    .iter()
                    .map(|l| l.trim_end())
                    .collect::<Vec<_>>()
                    .join("\n");
                ast.blocks.push(PositionedBlock {
                    block: AstBlock::Action { text, centered: false },
                    line: line_no + 1,
                });
            }
            continue;
        }

        // ── Default: action (whole block joined with \n) ──────────────────
        let text = block
            .iter()
            .map(|l| l.trim_end())
            .collect::<Vec<_>>()
            .join("\n");
        if !text.trim().is_empty() {
            if mode == ParseMode::PlainText
                && (is_all_caps(first) && block.len() == 1)
            {
                warn(&mut ast, WarningKind::HeuristicGuess, line_no, "all-caps single line kept as action", first);
            }
            ast.blocks.push(PositionedBlock {
                block: AstBlock::Action { text, centered: false },
                line: line_no,
            });
        }
    }

    ast
}

/// After a character cue, consume the following block as dialogue.
fn consume_dialogue(lines: &[&str], mut i: usize, ast: &mut FountainAst, cue_line: usize) -> usize {
    // skip to next non-blank block
    while i < lines.len() && lines[i].trim().is_empty() {
        i += 1;
    }
    let mut k = i;
    while k < lines.len() && !lines[k].trim().is_empty() {
        let l = lines[k];
        let lno = k + 1;
        if l.trim_start().starts_with('(') && l.trim_end().ends_with(')') {
            ast.blocks.push(PositionedBlock {
                block: AstBlock::Parenthetical { text: l.trim().to_string() },
                line: lno,
            });
        } else {
            let mut text = l.trim_end().to_string();
            let mut j = k + 1;
            while j < lines.len() && !lines[j].trim().is_empty() {
                text.push('\n');
                text.push_str(lines[j].trim());
                j += 1;
            }
            k = j - 1;
            ast.blocks.push(PositionedBlock {
                block: AstBlock::Dialogue { text },
                line: lno,
            });
        }
        k += 1;
    }
    let _ = cue_line;
    k
}
