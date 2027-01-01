use rust_xlsxwriter::{Color, ExcelDateTime, Format, FormatAlign, FormatBorder, Workbook};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;

const MAX_SHEET_NAME_CHARS: usize = 31;
const MIN_COL_WIDTH: f64 = 13.0;
const MAX_COL_WIDTH: f64 = 56.0;
const FONT_NAME: &str = "Segoe UI";
const DEFAULT_ROW_HEIGHT: f64 = 22.0;

// Archival palette aligned with Folio's warm-slate identity
const COLOR_HEADER_BG: u32 = 0x26303C;
const COLOR_HEADER_FG: u32 = 0xFFFFFF;
const COLOR_TITLE_FG: u32 = 0x1A2129;
const COLOR_SUBTITLE_FG: u32 = 0x5F6A77;
const COLOR_ZEBRA_BG: u32 = 0xFAF8F4;
const COLOR_BORDER: u32 = 0xE5E0D8;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkbookSpec {
    pub sheets: Vec<SheetSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SheetSpec {
    pub name: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    pub columns: Vec<ColumnSpec>,
    pub rows: Vec<Vec<CellValue>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ColumnSpec {
    pub header: String,
    pub width: f64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CellTone {
    Ok,
    Warn,
    Danger,
    Muted,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CellValue {
    Empty,
    Text {
        value: String,
        #[serde(default)]
        quote_prefix: bool,
        #[serde(default)]
        tone: Option<CellTone>,
        #[serde(default)]
        wrap: bool,
    },
    Number {
        value: f64,
    },
    Date {
        year: u16,
        month: u8,
        day: u8,
    },
    Datetime {
        year: u16,
        month: u8,
        day: u8,
        hour: u8,
        minute: u8,
        second: u8,
    },
}

struct StyleSet {
    title: Format,
    subtitle: Format,
    header: Format,
    body: [Format; 2],
    body_wrap: [Format; 2],
    body_quoted: [Format; 2],
    body_quoted_wrap: [Format; 2],
    int_num: [Format; 2],
    dec_num: [Format; 2],
    date: [Format; 2],
    datetime: [Format; 2],
    tone_ok: Format,
    tone_warn: Format,
    tone_danger: Format,
    tone_muted: Format,
}

fn base_body_format(zebra: bool) -> Format {
    let mut fmt = Format::new()
        .set_font_name(FONT_NAME)
        .set_font_size(10)
        .set_font_color(Color::RGB(COLOR_TITLE_FG))
        .set_align(FormatAlign::VerticalCenter)
        .set_border(FormatBorder::Thin)
        .set_border_color(Color::RGB(COLOR_BORDER));
    if zebra {
        fmt = fmt.set_background_color(Color::RGB(COLOR_ZEBRA_BG));
    } else {
        fmt = fmt.set_background_color(Color::RGB(0xFFFFFF));
    }
    fmt
}

fn tone_format(bg: u32, fg: u32, bold: bool) -> Format {
    let mut fmt = Format::new()
        .set_font_name(FONT_NAME)
        .set_font_size(10)
        .set_background_color(Color::RGB(bg))
        .set_font_color(Color::RGB(fg))
        .set_align(FormatAlign::VerticalCenter)
        .set_border(FormatBorder::Thin)
        .set_border_color(Color::RGB(COLOR_BORDER));
    if bold {
        fmt = fmt.set_bold();
    }
    fmt
}

impl StyleSet {
    fn new() -> Self {
        let title = Format::new()
            .set_font_name(FONT_NAME)
            .set_font_size(14)
            .set_bold()
            .set_font_color(Color::RGB(COLOR_TITLE_FG))
            .set_align(FormatAlign::VerticalCenter);

        let subtitle = Format::new()
            .set_font_name(FONT_NAME)
            .set_font_size(9.5)
            .set_font_color(Color::RGB(COLOR_SUBTITLE_FG))
            .set_align(FormatAlign::VerticalCenter);

        let header = Format::new()
            .set_font_name(FONT_NAME)
            .set_font_size(10)
            .set_bold()
            .set_font_color(Color::RGB(COLOR_HEADER_FG))
            .set_background_color(Color::RGB(COLOR_HEADER_BG))
            .set_border(FormatBorder::Thin)
            .set_border_color(Color::RGB(COLOR_HEADER_BG))
            .set_align(FormatAlign::VerticalCenter)
            .set_align(FormatAlign::Left);

        let body_even = base_body_format(false);
        let body_odd = base_body_format(true);

        Self {
            title,
            subtitle,
            header,
            body: [body_even.clone(), body_odd.clone()],
            body_wrap: [
                body_even.clone().set_text_wrap(),
                body_odd.clone().set_text_wrap(),
            ],
            body_quoted: [
                body_even.clone().set_quote_prefix(),
                body_odd.clone().set_quote_prefix(),
            ],
            body_quoted_wrap: [
                body_even.clone().set_quote_prefix().set_text_wrap(),
                body_odd.clone().set_quote_prefix().set_text_wrap(),
            ],
            int_num: [
                body_even.clone().set_num_format("#,##0").set_align(FormatAlign::Right),
                body_odd.clone().set_num_format("#,##0").set_align(FormatAlign::Right),
            ],
            dec_num: [
                body_even.clone().set_num_format("#,##0.00").set_align(FormatAlign::Right),
                body_odd.clone().set_num_format("#,##0.00").set_align(FormatAlign::Right),
            ],
            date: [
                body_even.clone().set_num_format("mmm d, yyyy"),
                body_odd.clone().set_num_format("mmm d, yyyy"),
            ],
            datetime: [
                body_even.set_num_format("mmm d, yyyy h:mm AM/PM"),
                body_odd.set_num_format("mmm d, yyyy h:mm AM/PM"),
            ],
            tone_ok: tone_format(0xEAF7F0, 0x1B7A4B, false),
            tone_warn: tone_format(0xFEF4E5, 0xB54708, true),
            tone_danger: tone_format(0xFDECEC, 0xB42318, true),
            tone_muted: tone_format(0xF2EFEA, 0x5F6A77, false),
        }
    }

    fn tone(&self, tone: CellTone) -> &Format {
        match tone {
            CellTone::Ok => &self.tone_ok,
            CellTone::Warn => &self.tone_warn,
            CellTone::Danger => &self.tone_danger,
            CellTone::Muted => &self.tone_muted,
        }
    }
}

fn estimate_row_height(row: &[CellValue], col_widths: &[f64]) -> f64 {
    let mut max_lines = 1usize;
    for (idx, cell) in row.iter().enumerate() {
        if let CellValue::Text { value, wrap, .. } = cell {
            if !*wrap && !value.contains('\n') {
                continue;
            }
            let width = col_widths.get(idx).copied().unwrap_or(MIN_COL_WIDTH);
            let chars_per_line = (width - 2.0).max(10.0) as usize;
            let lines: usize = value
                .split('\n')
                .map(|line| (line.chars().count().max(1) + chars_per_line - 1) / chars_per_line)
                .sum();
            if lines > max_lines {
                max_lines = lines;
            }
        }
    }
    if max_lines <= 1 {
        DEFAULT_ROW_HEIGHT
    } else {
        (max_lines as f64 * 14.5 + 8.0).clamp(DEFAULT_ROW_HEIGHT, 96.0)
    }
}

pub fn sanitize_sheet_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| !matches!(c, '\\' | '/' | '?' | '*' | '[' | ']' | ':'))
        .collect();
    let trimmed = cleaned.trim().trim_matches('\'').trim();
    if trimmed.is_empty() {
        return "Records".to_string();
    }
    let truncated: String = trimmed.chars().take(MAX_SHEET_NAME_CHARS).collect();
    let final_name = truncated.trim_end().trim_end_matches('\'').trim();
    if final_name.is_empty() {
        "Records".to_string()
    } else {
        final_name.to_string()
    }
}

pub fn ensure_unique_sheet_name(raw: &str, used_lower: &mut HashSet<String>) -> String {
    let base = sanitize_sheet_name(raw);
    if used_lower.insert(base.to_lowercase()) {
        return base;
    }
    let mut counter = 2usize;
    loop {
        let suffix = format!(" ({counter})");
        let max_base_chars = MAX_SHEET_NAME_CHARS.saturating_sub(suffix.chars().count());
        let prefix: String = base.chars().take(max_base_chars).collect();
        let candidate = format!("{}{}", prefix.trim_end(), suffix);
        if used_lower.insert(candidate.to_lowercase()) {
            return candidate;
        }
        counter += 1;
    }
}

pub fn write_workbook_to_path(dest_path: &Path, spec: &WorkbookSpec) -> Result<(), String> {
    if spec.sheets.is_empty() {
        return Err("Workbook contains no sheets to export.".to_string());
    }

    let mut workbook = Workbook::new();
    let styles = StyleSet::new();
    let mut used_names = HashSet::new();

    for sheet_spec in &spec.sheets {
        let ws = workbook.add_worksheet();
        let safe_name = ensure_unique_sheet_name(&sheet_spec.name, &mut used_names);
        ws.set_name(&safe_name)
            .map_err(|e| format!("Invalid sheet name \"{safe_name}\": {e}"))?;

        let col_count = sheet_spec.columns.len();
        if col_count == 0 {
            return Err(format!(
                "Sheet \"{safe_name}\" has no enabled columns to export."
            ));
        }

        let last_col = (col_count - 1) as u16;
        let has_banner = sheet_spec
            .title
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);

        let header_row: u32 = if has_banner {
            let title_text = sheet_spec.title.as_deref().unwrap_or("").trim();
            ws.set_row_height(0, 26.0)
                .map_err(|e| format!("Failed to set title row height: {e}"))?;
            if last_col > 0 {
                ws.merge_range(0, 0, 0, last_col, title_text, &styles.title)
                    .map_err(|e| format!("Failed to write title banner: {e}"))?;
            } else {
                ws.write_string_with_format(0, 0, title_text, &styles.title)
                    .map_err(|e| format!("Failed to write title cell: {e}"))?;
            }

            if let Some(sub) = sheet_spec.subtitle.as_deref().filter(|s| !s.trim().is_empty()) {
                ws.set_row_height(1, 18.0)
                    .map_err(|e| format!("Failed to set subtitle row height: {e}"))?;
                if last_col > 0 {
                    ws.merge_range(1, 0, 1, last_col, sub.trim(), &styles.subtitle)
                        .map_err(|e| format!("Failed to write subtitle banner: {e}"))?;
                } else {
                    ws.write_string_with_format(1, 0, sub.trim(), &styles.subtitle)
                        .map_err(|e| format!("Failed to write subtitle cell: {e}"))?;
                }
            }

            ws.set_row_height(2, 8.0)
                .map_err(|e| format!("Failed to set spacer row height: {e}"))?;
            3
        } else {
            0
        };

        ws.set_row_height(header_row, 26.0)
            .map_err(|e| format!("Failed to set header row height: {e}"))?;

        let mut col_widths = Vec::with_capacity(col_count);
        for (col_idx, col) in sheet_spec.columns.iter().enumerate() {
            let c = col_idx as u16;
            ws.write_string_with_format(header_row, c, &col.header, &styles.header)
                .map_err(|e| format!("Failed to write header cell: {e}"))?;
            let clamped = if col.width.is_finite() {
                col.width.clamp(MIN_COL_WIDTH, MAX_COL_WIDTH)
            } else {
                MIN_COL_WIDTH
            };
            col_widths.push(clamped);
            ws.set_column_width(c, clamped)
                .map_err(|e| format!("Failed to set column width: {e}"))?;
        }

        for (row_offset, row) in sheet_spec.rows.iter().enumerate() {
            let r = header_row + 1 + row_offset as u32;
            let z = row_offset % 2;
            let row_height = estimate_row_height(row, &col_widths);
            ws.set_row_height(r, row_height)
                .map_err(|e| format!("Failed to set row height: {e}"))?;

            for col_idx in 0..col_count {
                let c = col_idx as u16;
                let cell = row.get(col_idx).unwrap_or(&CellValue::Empty);
                match cell {
                    CellValue::Empty => {
                        ws.write_blank(r, c, &styles.body[z])
                            .map_err(|e| format!("Failed to write blank cell: {e}"))?;
                    }
                    CellValue::Text {
                        value,
                        quote_prefix,
                        tone,
                        wrap,
                    } => {
                        let fmt = if let Some(t) = tone {
                            if *quote_prefix {
                                &styles.body_quoted[z]
                            } else {
                                styles.tone(*t)
                            }
                        } else if *quote_prefix && *wrap {
                            &styles.body_quoted_wrap[z]
                        } else if *quote_prefix {
                            &styles.body_quoted[z]
                        } else if *wrap {
                            &styles.body_wrap[z]
                        } else {
                            &styles.body[z]
                        };
                        ws.write_string_with_format(r, c, value, fmt)
                            .map_err(|e| format!("Failed to write text cell: {e}"))?;
                    }
                    CellValue::Number { value } => {
                        if value.is_finite() {
                            let fmt = if value.fract().abs() < 1e-9 {
                                &styles.int_num[z]
                            } else {
                                &styles.dec_num[z]
                            };
                            ws.write_number_with_format(r, c, *value, fmt)
                                .map_err(|e| format!("Failed to write number cell: {e}"))?;
                        } else {
                            ws.write_blank(r, c, &styles.body[z])
                                .map_err(|e| format!("Failed to write blank cell: {e}"))?;
                        }
                    }
                    CellValue::Date { year, month, day } => {
                        match ExcelDateTime::from_ymd(*year, *month, *day) {
                            Ok(dt) => ws
                                .write_datetime_with_format(r, c, &dt, &styles.date[z])
                                .map_err(|e| format!("Failed to write date cell: {e}"))?,
                            Err(_) => ws
                                .write_string_with_format(
                                    r,
                                    c,
                                    format!("{year:04}-{month:02}-{day:02}"),
                                    &styles.body[z],
                                )
                                .map_err(|e| format!("Failed to write fallback date cell: {e}"))?,
                        };
                    }
                    CellValue::Datetime {
                        year,
                        month,
                        day,
                        hour,
                        minute,
                        second,
                    } => {
                        let parsed = ExcelDateTime::from_ymd(*year, *month, *day)
                            .and_then(|dt| dt.and_hms(u16::from(*hour), *minute, *second));
                        match parsed {
                            Ok(dt) => ws
                                .write_datetime_with_format(r, c, &dt, &styles.datetime[z])
                                .map_err(|e| format!("Failed to write datetime cell: {e}"))?,
                            Err(_) => ws
                                .write_string_with_format(
                                    r,
                                    c,
                                    format!("{year:04}-{month:02}-{day:02} {hour:02}:{minute:02}:{second:02}"),
                                    &styles.body[z],
                                )
                                .map_err(|e| format!("Failed to write fallback datetime cell: {e}"))?,
                        };
                    }
                }
            }
        }

        ws.set_freeze_panes(header_row + 1, 0)
            .map_err(|e| format!("Failed to freeze header row: {e}"))?;

        let last_row = header_row + sheet_spec.rows.len() as u32;
        ws.autofilter(header_row, 0, last_row, last_col)
            .map_err(|e| format!("Failed to enable autofilter: {e}"))?;

        // Print-ready defaults: landscape, fit all columns to 1 page wide, repeat header row.
        ws.set_landscape();
        ws.set_print_fit_to_pages(1, 0);
        ws.set_repeat_rows(header_row, header_row)
            .map_err(|e| format!("Failed to set print repeat rows: {e}"))?;
    }

    workbook.save(dest_path).map_err(|e| {
        format!(
            "Failed to save Excel file (close it first if it is open in Excel): {e}"
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn test_sanitize_and_dedupe_sheet_names() {
        assert_eq!(sanitize_sheet_name("Permits: A/B?*[2027]"), "Permits AB2027");
        assert_eq!(sanitize_sheet_name("   ///   "), "Records");
        let long = "This Is A Very Long Workspace Name Exceeding Limit";
        assert!(sanitize_sheet_name(long).chars().count() <= 31);

        let mut used = HashSet::new();
        assert_eq!(ensure_unique_sheet_name("Audit Log", &mut used), "Audit Log");
        assert_eq!(ensure_unique_sheet_name("audit log", &mut used), "audit log (2)");
        assert!(ensure_unique_sheet_name(long, &mut used).chars().count() <= 31);
    }

    #[test]
    fn test_write_single_and_two_sheet_xlsx() {
        let tmp = std::env::temp_dir().join(format!("folio_excel_test_{}.xlsx", Uuid::new_v4()));
        let spec = WorkbookSpec {
            sheets: vec![
                SheetSpec {
                    name: "Permits: Desk/1".to_string(),
                    title: Some("Permits & Licensing".to_string()),
                    subtitle: Some("Exported Jan 1, 2027 4:00 PM (Asia/Manila) · 2 records".to_string()),
                    columns: vec![
                        ColumnSpec { header: "Control No.".to_string(), width: 14.0 },
                        ColumnSpec { header: "Title".to_string(), width: 32.0 },
                        ColumnSpec { header: "SLA Status".to_string(), width: 14.0 },
                        ColumnSpec { header: "Fee".to_string(), width: 12.0 },
                        ColumnSpec { header: "Target Date".to_string(), width: 16.0 },
                        ColumnSpec { header: "Created".to_string(), width: 23.0 },
                        ColumnSpec { header: "Remarks".to_string(), width: 18.0 },
                    ],
                    rows: vec![
                        vec![
                            CellValue::Text { value: "D1-001".to_string(), quote_prefix: false, tone: None, wrap: false },
                            CellValue::Text { value: "=SUM(A1:B1)".to_string(), quote_prefix: true, tone: None, wrap: false },
                            CellValue::Text { value: "Overdue".to_string(), quote_prefix: false, tone: Some(CellTone::Danger), wrap: false },
                            CellValue::Number { value: 12500.0 },
                            CellValue::Date { year: 2027, month: 1, day: 15 },
                            CellValue::Datetime { year: 2027, month: 1, day: 1, hour: 9, minute: 30, second: 0 },
                            CellValue::Empty,
                        ],
                        vec![
                            CellValue::Text { value: "D1-002".to_string(), quote_prefix: false, tone: None, wrap: false },
                            CellValue::Text { value: "Environmental Compliance Endorsement — Solar Rooftop Array Phase Two".to_string(), quote_prefix: false, tone: None, wrap: true },
                            CellValue::Text { value: "On Track".to_string(), quote_prefix: false, tone: Some(CellTone::Ok), wrap: false },
                            CellValue::Number { value: 1250.5 },
                            CellValue::Date { year: 2027, month: 1, day: 20 },
                            CellValue::Datetime { year: 2027, month: 1, day: 1, hour: 10, minute: 15, second: 0 },
                            CellValue::Empty,
                        ],
                    ],
                },
                SheetSpec {
                    name: "Audit Log".to_string(),
                    title: Some("Permits & Licensing — Audit Log".to_string()),
                    subtitle: Some("Chain of Custody · 1 event (Asia/Manila)".to_string()),
                    columns: vec![
                        ColumnSpec { header: "Code".to_string(), width: 12.0 },
                        ColumnSpec { header: "Event".to_string(), width: 18.0 },
                    ],
                    rows: vec![vec![
                        CellValue::Text { value: "D1-001".to_string(), quote_prefix: false, tone: None, wrap: false },
                        CellValue::Text { value: "created".to_string(), quote_prefix: false, tone: None, wrap: false },
                    ]],
                },
            ],
        };

        write_workbook_to_path(&tmp, &spec).expect("xlsx write should succeed");
        let bytes = fs::read(&tmp).expect("xlsx file should be readable");
        let _ = fs::remove_file(&tmp);

        assert!(bytes.len() > 1500, "expected non-trivial xlsx archive");
        assert_eq!(&bytes[0..4], b"PK\x03\x04", "expected valid ZIP/XLSX magic header");
    }

    #[test]
    fn test_single_column_banner_sheet_succeeds() {
        let tmp = std::env::temp_dir().join(format!("folio_excel_1col_{}.xlsx", Uuid::new_v4()));
        let spec = WorkbookSpec {
            sheets: vec![SheetSpec {
                name: "Titles".to_string(),
                title: Some("Single Column".to_string()),
                subtitle: Some("1 record".to_string()),
                columns: vec![ColumnSpec { header: "Title".to_string(), width: 24.0 }],
                rows: vec![vec![CellValue::Text {
                    value: "Permit".to_string(),
                    quote_prefix: false,
                    tone: None,
                    wrap: false,
                }]],
            }],
        };

        write_workbook_to_path(&tmp, &spec).expect("1-column banner xlsx should succeed");
        let _ = fs::remove_file(&tmp);
    }
}
