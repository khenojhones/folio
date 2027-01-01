use rust_xlsxwriter::{Color, ExcelDateTime, Format, FormatAlign, FormatBorder, Workbook};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;

const MAX_SHEET_NAME_CHARS: usize = 31;
const MIN_COL_WIDTH: f64 = 12.0;
const MAX_COL_WIDTH: f64 = 48.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkbookSpec {
    pub sheets: Vec<SheetSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SheetSpec {
    pub name: String,
    pub columns: Vec<ColumnSpec>,
    pub rows: Vec<Vec<CellValue>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ColumnSpec {
    pub header: String,
    pub width: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CellValue {
    Empty,
    Text {
        value: String,
        #[serde(default)]
        quote_prefix: bool,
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
    let header_fmt = Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0xF3F0EA))
        .set_border_bottom(FormatBorder::Thin)
        .set_border_bottom_color(Color::RGB(0xD5CEC2))
        .set_align(FormatAlign::VerticalCenter);
    let quoted_text_fmt = Format::new().set_quote_prefix();
    let date_fmt = Format::new().set_num_format("mmm d, yyyy");
    let datetime_fmt = Format::new().set_num_format("mmm d, yyyy h:mm AM/PM");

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

        ws.set_row_height(0, 22.0)
            .map_err(|e| format!("Failed to set header row height: {e}"))?;

        for (col_idx, col) in sheet_spec.columns.iter().enumerate() {
            let c = col_idx as u16;
            ws.write_string_with_format(0, c, &col.header, &header_fmt)
                .map_err(|e| format!("Failed to write header cell: {e}"))?;
            let clamped = if col.width.is_finite() {
                col.width.clamp(MIN_COL_WIDTH, MAX_COL_WIDTH)
            } else {
                MIN_COL_WIDTH
            };
            ws.set_column_width(c, clamped)
                .map_err(|e| format!("Failed to set column width: {e}"))?;
        }

        for (row_offset, row) in sheet_spec.rows.iter().enumerate() {
            let r = (row_offset + 1) as u32;
            for (col_idx, cell) in row.iter().take(col_count).enumerate() {
                let c = col_idx as u16;
                match cell {
                    CellValue::Empty => {}
                    CellValue::Text { value, quote_prefix } => {
                        if *quote_prefix {
                            ws.write_string_with_format(r, c, value, &quoted_text_fmt)
                        } else {
                            ws.write_string(r, c, value)
                        }
                        .map_err(|e| format!("Failed to write text cell: {e}"))?;
                    }
                    CellValue::Number { value } => {
                        if value.is_finite() {
                            ws.write_number(r, c, *value)
                                .map_err(|e| format!("Failed to write number cell: {e}"))?;
                        }
                    }
                    CellValue::Date { year, month, day } => {
                        match ExcelDateTime::from_ymd(*year, *month, *day) {
                            Ok(dt) => ws
                                .write_datetime_with_format(r, c, &dt, &date_fmt)
                                .map_err(|e| format!("Failed to write date cell: {e}"))?,
                            Err(_) => ws
                                .write_string(r, c, format!("{year:04}-{month:02}-{day:02}"))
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
                                .write_datetime_with_format(r, c, &dt, &datetime_fmt)
                                .map_err(|e| format!("Failed to write datetime cell: {e}"))?,
                            Err(_) => ws
                                .write_string(
                                    r,
                                    c,
                                    format!("{year:04}-{month:02}-{day:02} {hour:02}:{minute:02}:{second:02}"),
                                )
                                .map_err(|e| format!("Failed to write fallback datetime cell: {e}"))?,
                        };
                    }
                }
            }
        }

        ws.set_freeze_panes(1, 0)
            .map_err(|e| format!("Failed to freeze header row: {e}"))?;

        let last_row = sheet_spec.rows.len() as u32;
        let last_col = (col_count - 1) as u16;
        ws.autofilter(0, 0, last_row, last_col)
            .map_err(|e| format!("Failed to enable autofilter: {e}"))?;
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
                    columns: vec![
                        ColumnSpec { header: "Control No.".to_string(), width: 14.0 },
                        ColumnSpec { header: "Title".to_string(), width: 32.0 },
                        ColumnSpec { header: "Points".to_string(), width: 10.0 },
                        ColumnSpec { header: "Target Date".to_string(), width: 16.0 },
                        ColumnSpec { header: "Created".to_string(), width: 22.0 },
                        ColumnSpec { header: "Remarks".to_string(), width: 18.0 },
                    ],
                    rows: vec![vec![
                        CellValue::Text { value: "D1-001".to_string(), quote_prefix: false },
                        CellValue::Text { value: "=SUM(A1:B1)".to_string(), quote_prefix: true },
                        CellValue::Number { value: 5.0 },
                        CellValue::Date { year: 2027, month: 1, day: 15 },
                        CellValue::Datetime { year: 2027, month: 1, day: 1, hour: 9, minute: 30, second: 0 },
                        CellValue::Empty,
                    ]],
                },
                SheetSpec {
                    name: "Audit Log".to_string(),
                    columns: vec![
                        ColumnSpec { header: "Code".to_string(), width: 12.0 },
                        ColumnSpec { header: "Event".to_string(), width: 18.0 },
                    ],
                    rows: vec![vec![
                        CellValue::Text { value: "D1-001".to_string(), quote_prefix: false },
                        CellValue::Text { value: "created".to_string(), quote_prefix: false },
                    ]],
                },
            ],
        };

        write_workbook_to_path(&tmp, &spec).expect("xlsx write should succeed");
        let bytes = fs::read(&tmp).expect("xlsx file should be readable");
        let _ = fs::remove_file(&tmp);

        assert!(bytes.len() > 1000, "expected non-trivial xlsx archive");
        assert_eq!(&bytes[0..4], b"PK\x03\x04", "expected valid ZIP/XLSX magic header");
    }
}
