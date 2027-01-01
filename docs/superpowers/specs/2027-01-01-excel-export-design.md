# Folio — Excel (`.xlsx`) Export with Dynamic Columns per Tracker

**Date:** 2027-01-01  
**Target Version:** `v1.3.0` (SemVer `MINOR` — backward-compatible feature)  
**Status:** Draft — awaiting approval

## 1. Intent & Why

Office staff need editable `.xlsx` spreadsheets for monthly accomplishment reports, supervisor review, filtering/pivot tables, and physical office logbooks. Folio's existing read-only HTML report covers viewing and archiving, but staff cannot filter, sort, add remarks, or submit HTML files into Excel-based workflows. Providing native `.xlsx` export also removes concern about local-first data lock-in.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Export any workspace (`Tracker`) to a 100% offline, spec-compliant `.xlsx` workbook.
- Automatically derive default columns from each workspace's enabled traits and active `custom_fields`.
- Persist **one saved column layout per tracker** allowing users to:
  - Toggle columns on/off and reorder them.
  - Rename any column header (e.g., `Code` → `Control No.`, `Title` → `Particulars`).
  - Add **Blank** fill-in columns (e.g., `Remarks`, `Received By / Signature`).
  - Add **Fixed-text** columns (e.g., `Office / Unit` populated with a constant string on every row).
- Filter exported rows by **Status Scope** (`All`, `Open`, `Completed`) and **Date Range** (`All time`, `This month`, `Last 30 days`, `Custom`) anchored to `calendar_config.iana_timezone`.
- Optionally include a second worksheet (`Audit Log`) with Chain of Custody events.
- Write native Excel cell types (local wall-clock dates/datetimes, numbers, strings) and neutralize spreadsheet formula injection.

### Non-Goals
- Importing `.xlsx` files back into Folio.
- Uploading an existing `.xlsx` template and injecting rows into arbitrary cell coordinates.
- Custom formula builders or embedded Excel charts.
- Multiple named export templates/presets per tracker.
- Generating `.xlsx` downloads in browser-only preview mode (desktop Tauri shell writes `.xlsx` directly).

### Anti-Goals
- Re-cluttering the `Topbar` with another export button.
- Adding a SQLite schema migration or breaking `.folio`, `.folio-patch`, or `.blueprint.json` formats.
- Hand-rolling OOXML/ZIP strings that risk Microsoft Excel *"We found a problem with some content"* repair warnings.

## 3. Approaches Considered

1. **Approach 1 — Selected:** Pure-TS planner (`src/core/excel-export.ts`) + Rust `rust_xlsxwriter` writer (`src-tauri/src/excel.rs`, IPC `export_xlsx_file`).
   - All column resolution, filtering, timezone conversion, SLA status, and formula-injection escaping live in pure TypeScript and are unit-tested in Vitest. Rust writes the styled `.xlsx` directly to disk via `rust_xlsxwriter`.
   - Zero JS bundle bloat, spec-compliant Excel output, strong AutoFilter/freeze/styling support, and clean separation matching `AGENTS.md`. Trade-off: adds one Rust crate (`rust_xlsxwriter`) and ~15s initial compile time.
2. **Approach 2 — Rejected:** Zero-dependency pure-TS OpenXML + ZIP serializer + Rust `export_binary_file`.
   - Avoids dependencies and works in web preview, but pushes control-character escaping, 1900 leap-year serial dates, sheet-name rules, and ZIP CRC32 maintenance onto our codebase with higher Excel compatibility risk.
3. **Approach 3 — Rejected:** Frontend npm library (`write-excel-file`) + Rust `export_binary_file`.
   - Adds JS bundle weight and an npm dependency while offering weaker AutoFilter and worksheet formatting control than `rust_xlsxwriter`.

## 4. Architecture & Data Contract

### Persistence (Zero Schema Migration)
Store per-tracker export configurations inside the existing `app_settings` table under key `excel_export_configs`:

```ts
excel_export_configs: Record<string, ExcelExportConfig> // defaults to {}
```

Because `app_settings` lives inside `core.sqlite`, saved column layouts persist across launches and are automatically included in `.folio` backups with no `PRAGMA user_version` bump.

```ts
export type ExcelColumnKind = 'builtin' | 'custom_field' | 'blank' | 'static';
export type ExcelStatusScope = 'all' | 'open' | 'completed';
export type ExcelDateRangeMode = 'all_time' | 'this_month' | 'last_30d' | 'custom';

export interface ExcelColumnConfig {
  id: string;            // e.g. "builtin:code", "cf:fld_abc", "blank:xyz", "static:xyz"
  kind: ExcelColumnKind;
  fieldId?: string;      // CustomFieldDef.id when kind === 'custom_field'
  label: string;         // User-editable header label
  staticValue?: string;  // Constant value when kind === 'static'
  enabled: boolean;
}

export interface ExcelExportConfig {
  columns: ExcelColumnConfig[];
  statusScope: ExcelStatusScope;
  includeAudit: boolean;
}
```

### Column Resolution (`src/core/excel-export.ts`)
Pure TypeScript module with zero Tauri, DOM, or browser-storage imports.

**Available built-in columns (trait-gated):**
- `physical`: `code` (label: `Code`)
- Always: `title` (label: `Title`)
- `pipeline`: `status` (label: `tracker.vocabulary.statusLabel`)
- Always: `priority` (label: `Priority`)
- `sla`: `sla_tier` (`Tier`), `sla_status` (`SLA Status`), `sla_due_at` (`Target Due`), `sla_completed_at` (`Completed At`)
- `metrics`: `points` (`Points`)
- `hierarchy`: `subtasks_progress` (`Sub-items`, formatted `done/total`)
- Always: `last_context_note` (`Where I Left Off`), `created_at` (`Created`), `updated_at` (`Updated`)

**Custom fields:** All non-archived `tracker.custom_fields`, keyed by `CustomFieldDef.id`.

**`resolveExcelColumns(tracker, savedConfig)` rules:**
1. Preserve the saved order, `enabled` flag, renamed `label`, and any `blank` / `static` columns.
2. Drop any saved `builtin` column whose trait is now disabled, and any `custom_field` that is archived or deleted.
3. Append any newly enabled trait columns or newly added active custom fields at the end with `enabled: true`.
4. **Reset Defaults** discards saved overrides and regenerates the tracker's default column list.

### Row Filtering & Local Timezone Authority
All date boundaries are computed in `calendar_config.iana_timezone` using `@date-fns/tz`:
- **Status Scope:**
  - `all`: all non-deleted, non-archived items (`deleted_at === null && is_archived === 0`).
  - `open`: items whose status category is not `'done'`.
  - `completed`: items whose status category is `'done'`.
- **Date Range (`all_time` | `this_month` | `last_30d` | `custom`):**
  - `custom` accepts inclusive `YYYY-MM-DD` start/end dates in the configured local timezone.
  - Filters on `sla_completed_at ?? updated_at` when `statusScope === 'completed'`, and on `created_at` when `statusScope` is `'open'` or `'all'`.

### Cell Types & Formula-Injection Safety
Each cell in `WorkbookSpec` is a tagged union sent over IPC:
- `empty`
- `text`: sanitized string. Any string starting with `=`, `+`, `-`, `@`, `\t`, or `\r` is prefixed with a single quote (`'`) to prevent spreadsheet formula injection.
- `number`: `f64` for `points` and `number`-type custom fields (finite values only).
- `date`: naive local wall-clock `{ year, month, day }`, formatted in Excel as `mmm d, yyyy`.
- `datetime`: naive local wall-clock `{ year, month, day, hour, minute, second }` converted into `calendar_config.iana_timezone`, formatted in Excel as `mmm d, yyyy h:mm AM/PM`.

Native Excel date/datetime values preserve local wall-clock time while remaining natively sortable and filterable inside Excel.

### Workbook Serialization (`src-tauri/src/excel.rs`)
Uses `rust_xlsxwriter` behind a new Tauri IPC command registered in `src-tauri/src/lib.rs` and exposed via `StorageClient.exportXlsxFile(destPath, workbook)`:

```rust
#[tauri::command]
pub fn export_xlsx_file(dest_path: String, workbook: WorkbookSpec) -> Result<(), String>
```

- **Sheet 1:** Sheet name derived from `tracker.name`, stripped of `\ / ? * [ ] :`, trimmed, truncated to `<= 31` chars (fallback `"Records"`).
  - Row 0: bold header row with subtle warm-neutral fill and bottom border.
  - Frozen pane at `(1, 0)` (header row stays visible while scrolling).
  - AutoFilter enabled across header-to-last-row (when `columns` is non-empty).
  - Auto-fit column widths computed from header + cell display length, clamped to `[12, 48]`.
- **Sheet 2 (optional, when `includeAudit` is `true`):** `Audit Log` with columns `Code`, `Title`, `Timestamp`, `Event`, `Details`, `Staff`, plus frozen header, AutoFilter, and clamped widths.

## 5. UI & Entry Points

Keep the `Topbar` unchanged. Add two clean entry points:
1. **Settings → Vault & Backups → Reports & Exports** (renamed from *Read-Only HTML Report*): show **Export Excel (.xlsx)...** alongside **Export HTML Report...**.
2. **Command Palette (`Ctrl+K`):** add `Export Excel (.xlsx)`.

### `ExcelExportModal.tsx`
- Uses `ModalShell` with fixed desktop dimensions (`width={680}`, `height={560}`) and independently scrollable body.
- **Top controls:** Workspace selector, **Status Scope** segmented control (`All` / `Open` / `Completed`), and **Date Range** selector (`All time` / `This month` / `Last 30 days` / `Custom` with start/end date inputs).
- **Columns editor (scrollable):** Each row shows checkbox, up/down reorder buttons, editable header name input, compact kind badge (`Field` / `Custom` / `Blank` / `Fixed`), optional fixed-value input (when `kind === 'static'`), and remove button (for `blank` / `static` rows only).
  - Footer actions above list: **+ Add Blank Column**, **+ Add Fixed Column**, and **Reset Defaults**.
- **Options:** `Include Chain of Custody as "Audit Log" sheet` checkbox.
- **Modal footer:** Live readout (`N records · M columns`), **Cancel**, and **Export .xlsx** (disabled when `0` records match or `0` columns are enabled).
- Saves the tracker's column configuration via `updateSettings('excel_export_configs', ...)` on export (or explicit save), then opens Tauri `save()` dialog defaulting to `<tracker-slug>-YYYY-MM-DD.xlsx`.

## 6. Verification & Versioning

- **Vitest (`src/core/excel-export.test.ts`):**
  - Default columns match enabled traits and active custom fields only.
  - Saved reorders, header renames, blank columns, and fixed-text columns persist; disabled traits / archived custom fields are pruned; newly added fields append enabled.
  - Status scope and local-timezone date range filtering (`this_month`, `last_30d`, `custom` inclusive boundaries).
  - Formula-injection prefixing (`=`, `+`, `-`, `@`, `\t`, `\r`).
  - Native `number`, `date`, and local wall-clock `datetime` cell typing.
- **UI Test (`src/components/modals/modals.test.tsx`):**
  - Verify `ExcelExportModal` renames a header, adds a blank column, persists `excel_export_configs`, and calls `client.exportXlsxFile` with the expected `WorkbookSpec`.
- **Rust Test (`src-tauri/src/excel.rs`):**
  - Write 1-sheet and 2-sheet workbooks to a temp file and verify valid ZIP/XLSX signature, non-empty output, and sheet-name sanitization (`<= 31` chars, forbidden characters removed).
- **SemVer Sync (`1.2.1` → `1.3.0`):** Update `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `SettingsModal.tsx`.

## 7. Left to the Builder

- Exact Tailwind utility tokens matching `DESIGN.md` and Light/Dark theme contrast.
- On-demand loading of `subtasks` (only when `subtasks_progress` column is enabled) and `item_events` (only when `includeAudit` is checked).
- Concise IPC error messages for unwritable/locked target `.xlsx` files (e.g., file currently open in Microsoft Excel).
