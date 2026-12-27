# Folio v1.0 — Design Specification

> **Name:** **Folio** *(Latin: leaf, sheet of paper, or numbered archival page)*
> **Date:** 2026-12-27
> **Status:** Approved
> **Companion Docs:** [AGENTS.md](../../../AGENTS.md) · [DESIGN.md](../../../DESIGN.md) · [Implementation Plan](../plans/2026-12-27-folio-v1.md)

---

## 1. Intent & The Why

Folio is a **universal, local-first desktop work-in-progress (WIP) tracker** built around two everyday realities:

1. **Software Engineers (creator's own daily driver):** Most productivity apps fail on Day 3 because logging work feels like paperwork. Missing two days leaves a noisy, stale board and causes *"where was I?"* context amnesia. Folio eliminates that friction with zero-form one-line capture, a global OS hotkey, a 1-line *"Where I Left Off"* note, and an action-first **Today's Briefing** home view.
2. **Office & Everyday Staff:** Front-desk clerks and administrative staff need to track active requests and physical records (including 3-7-20 working-day document SLAs) privately without learning complex software, creating cloud accounts, or risking data loss from browser cache clears.

**Rebranding Rule:** Folio uses consistent naming everywhere:
- Default vault folder: `Documents/Folio_Vault/`
- Full archive extension: `.folio`
- Delta patch extension: `.folio-patch`
- Structure-only template extension: `.blueprint.json`
- UI brand mark, window title, reports, and print headers: `Folio`

---

## 2. Goals, Non-Goals & Anti-Goals

### v1.0 Goals

1. **Native Desktop Application:** Tauri 2 + React 19 + TypeScript (strict) + Tailwind CSS v4 + native SQLite (`core.sqlite`) stored directly on disk inside the user's visible vault folder.
2. **Universal Composable Trait Engine:** Five composable traits (`pipeline`, `sla`, `physical`, `hierarchy`, `metrics`). Disabled traits are **strictly absent from the DOM**—never rendered as grayed-out placeholders.
3. **Anti-Abandonment Daily UX:**
   - Zero-form 1-line Quick Capture (`Enter` creates an item immediately with zero required fields).
   - Dual capture ergonomics: quiet 1-click shortcut pills beside the bar for everyday users, plus inline syntax (`@3d`, `@7d`, `@20d`, `@yesterday`, `@5pts`, `@high`) for fast typists.
   - **Global OS Quick-Capture Hotkey** (`Alt+Shift+Space` default, user-configurable) that opens a compact floating capture bar over any window without switching context.
   - **1-line "Where I Left Off" context note** per item (inline editable in the Inspector and directly visible on active items in Today's Briefing); updates are auto-logged to the immutable timeline.
   - **Today's Briefing** as the default home view, grouping only what needs attention right now.
4. **First-Run Setup (Under 20 Seconds):**
   - Single calm centered screen (never a multi-step wizard).
   - Lets users pick one or more starting profiles (*Software & Dev Work*, *Office WIP & 3-7-20 SLA*, *Personal Tasks*, *Simple Record Logbook*), confirm or change their `Folio_Vault` folder, optionally enter an operator name, choose Light/Dark theme, and opt in to sample items (checkbox **off** by default).
   - Choices persist in `app_settings` and remain fully editable anytime in **Settings**.
5. **Lightweight Custom Fields:**
   - Supports `text`, `single_select`, `date`, and `number`.
   - Blueprints ship with sensible defaults (e.g., *Applicant* / *Desk* for Office; *Area* / *Priority* for Software).
   - Users can add, rename, reorder, or archive fields in **Tracker Settings**.
   - Custom fields are **never required** during Quick Capture.
6. **Full 3-7-20 Working-Day SLA Engine:**
   - **Elapsed working hours (`3d` / `7d` / `20d`):** `N ×` daily working duration (e.g., Mon 10:00 AM + `3d` → Thu 10:00 AM, matching the prototype's live countdown timers).
   - Deterministic working-day math anchored to an explicit `iana_timezone` in `calendar_config` (defaults to the OS IANA timezone, e.g., `Asia/Manila` / UTC+08:00).
   - Configurable working weekdays and business hours (default `Mon–Fri`, `08:00–17:00`). Optional configurable lunch break (`lunch_break: { start: "12:00", end: "13:00" } | null`; **Agent Call:** defaults to `12:00–13:00` so `08:00–17:00` equals 8 working hours/day, removable in Working Calendar settings for straight 9-hour shifts).
   - Captures logged outside working hours or on non-working days start the SLA clock at the next working minute.
   - Declared holidays and sudden work suspensions (full-day or partial-day `start_time`/`end_time` window) exclude only the suspended time and recalculate active items in one click.
   - Clock pause/resume driven both by `category = 'paused'` status flags and a manual Pause/Resume toggle in the Inspector.
7. **Physical Bridge (v1.0 Scope):**
   - Sequential monospace Control Codes (e.g., `D1-044`).
   - 4-second perforated **Stamp-Ticket HUD** on item creation when `physical` trait is enabled.
   - Deterministic offline SVG QR code card in the Inspector.
   - Printable **Claim Stub / Release Slip** (`@media print` supporting `58mm`/`80mm` thermal receipt printers and standard paper) showing Control Code, QR code, received timestamp, and projected target release date.
   - Printable **Batch A4 QR Sticker Sheet** (`@media print`).
8. **Active Operator Switcher:**
   - Zero-auth topbar pill (`Operator: Maria S. ▾`) stamping `item_events.actor_name` on every mutation for shared-workstation chain of custody.
   - Shown by default when an Office/SLA profile is picked during First-Run Setup; hidden by default for solo setups; toggleable anytime in Settings.
9. **Portability, Privacy & Optional Local Protection:**
   - Real SQLite file directly inside `Folio_Vault/core.sqlite`.
   - **`.folio` Full Archive** backup/restore (plain or optionally passphrase-encrypted with Argon2id + AES-256-GCM).
   - **`.folio-patch` Delta File** deterministic JSON export/import for air-gapped USB/shared-folder transfers.
   - **`.blueprint.json` Structure-Only Template** export/import (traits, fields, statuses, SLA rules, vocabulary, ink—**zero private items or events**).
   - **Read-Only HTML Manager Report** export (single self-contained `.html` file; optional Chain of Custody log inclusion).
   - **Optional Local Lock** (off by default): **casual UI PIN/passphrase blur-lock screen** on launch and after configurable inactivity timeout over standard `core.sqlite`. Stops shoulder-surfing and casual desk access while keeping SQLite/FTS5 simple and reliable; UI clearly notes this is a screen lock, not full disk encryption (exported `.folio` backups remain optionally encrypted with Argon2id + AES-256-GCM).
10. **Data Safety & Undo:**
    - Soft-delete tombstones (`is_archived = 1`, `deleted_at`) across trackers, items, and subtasks. **Zero `ON DELETE CASCADE`** on trackers or items.
    - Trash view with restore and explicit *"Empty Trash (Older than 30 Days)"* maintenance action.
    - Automatic pre-migration and pre-restore backups in `Folio_Vault/backups/` (pruned to keep the last 5).
    - Global `Ctrl+Z` / `Cmd+Z` Undo stack with non-blocking bottom-right toast.

### Deferred Non-Goals

| Target | Feature | Notes |
| :--- | :--- | :--- |
| **v1.1** | Live Camera QR Scanner (`zxing`) | Desktop webcams vary; defer until after 1-week dogfooding gate. |
| **v1.1** | Photo/File Attachments (`blobs.sqlite` + WebP compression) | Vault directory reserves `blobs.sqlite` path; attach via SQLite `ATTACH DATABASE` with zero `core.sqlite` migration. |
| **v1.5** | Live P2P Sync (WebRTC / Animated QR) | Deferred until real user hardware/network constraints are observed. |
| **v1.5** | Mobile Companion & Optional User-Owned Cloud Sync | Desktop-first v1.0. |
| **Cut Permanently** | Cloud login, user accounts, or hosted backend | Breaks the zero-login, strictly-on-device privacy promise. |
| **Cut Permanently** | Base32 manual quick-sync tokens (`OT1-0423-...`) | Error-prone UX; replaced by `.folio-patch`. |
| **Cut Permanently** | Jira/Linear-style Git integrations, rich code editors, burndowns | Out of scope for universal WIP tracking. |
| **Cut Permanently** | Formula/relation/rollup custom database builders (Notion/Airtable) | Causes the high-maintenance setup trap Folio exists to eliminate. |

### Anti-Goals

- Mandatory multi-field creation forms.
- Disabled traits displayed as muted/grayed-out UI controls.
- Technical jargon (`SQLite`, `WAL`, `FTS5`, `opfs-sahpool`) shown in default everyday chrome; default status reads *"Saved on this device"*. Technical details live behind an expandable *Advanced / Storage* section in Settings.
- Defaulting the app launch to a noisy wall of stale backlog items instead of **Today's Briefing**.
- Silent destructive deletes, blocking `window.alert()` / `window.confirm()`, or unbacked-up schema migrations.

---

## 3. Constraints

- **Platform:** Windows 10/11 primary target (Tauri 2 uses system WebView2); architecture remains cross-platform (macOS/Linux compatible).
- **Offline (Strict Zero External Assets):** 100% functional with zero network access and zero runtime HTTP requests. `Instrument Sans` and `JetBrains Mono` variable `.woff2` fonts are already vendored in `src/assets/fonts/` (loaded via `src/styles/fonts.css`); icons are inline SVGs; QR generation is pure TypeScript (`uqr`). `src-tauri/tauri.conf.json` enforces a strict Content Security Policy blocking all external origins (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' ipc: http://ipc.localhost;`). No CDNs, telemetry, or remote update pings.
- **Tech Stack Guardrail:** **Tailwind CSS v4** (`@tailwindcss/vite`, `@import "tailwindcss";`, `@theme`). **NEVER** generate `tailwind.config.js` or legacy `@tailwind base;` directives.
- **Datetime & Timezone Contract:**
  - Anchor application/database timestamps to local timezone authority (`iana_timezone`, default OS local / `Asia/Manila` UTC+08:00).
  - Store native ISO-8601 strings with explicit offset (e.g., `2026-12-27T21:15:00+08:00`) or epoch milliseconds where sorting/math requires integers; never apply ad-hoc downstream `+8h` / `-8h` adjustments in UI, reports, or printouts.
  - Format human-facing timestamps (UI, reports, claim stubs, chat summaries) as `MMM D, YYYY h:mm A` (e.g., `Dec 27, 2026 9:15 PM`).
  - Keep working-day SLA calculations inside `src/core/sla-engine/` using `@date-fns/tz`.
- **Single-Writer Safety:** Only one Folio instance opens a given `Folio_Vault` directory at a time (enforced via Tauri single-instance or lock file in vault directory).
- **Portable Mode Vault Resolution (Agent Call):** Standard NSIS per-user install defaults to `%USERPROFILE%\Documents\Folio_Vault\`. Portable `.exe` builds default to `.\Folio_Vault\` beside the executable when writable, falling back to `%USERPROFILE%\Documents\Folio_Vault\` if launched from a read-only folder.

---

## 4. Approaches Considered & Selection

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :--- |
| **A. Tauri 2 Desktop + Native SQLite** | React 19 + TypeScript + Tailwind v4 inside system WebView2; Rust backend with bundled `rusqlite` (FTS5, WAL) writing directly to `Documents/Folio_Vault/core.sqlite`. | ~8–12 MB binary; real disk files survive browser wipes; enables global OS Quick-Capture hotkey; eliminates WASM/OPFS/multi-tab complexity. Trade-off: unsigned `.exe` triggers Windows SmartScreen once; requires Rust + VS C++ Build Tools on dev machine. | **Selected** |
| B. Local-First Web PWA + SQLite WASM (`opfs-sahpool`) | Browser app with Web Worker SQLite, debounced 2s folder mirroring on Chrome/Edge, `navigator.locks` single-tab guard. | Zero-install on locked-down office PCs and mobile browsers. Trade-off: browser eviction risk outside Chrome/Edge, no global OS hotkey, extra WASM/Workbox/Worker complexity. | Rejected |
| C. Electron Desktop + `better-sqlite3` | Same Node/TS stack with Chromium bundled. | Zero Rust toolchain needed. Trade-off: ~120–150 MB binary overhead vs Tauri 2's ~8–12 MB footprint. | Rejected |
| D. Web PWA + IndexedDB (`Dexie.js`) + JSON Mirror | Browser IndexedDB with in-memory JS search and JSON vault mirror. | Smallest bundle, fastest boot. Trade-off: poor 20k+ row query/search scaling, full-file JSON rewrite overhead, rewrite needed for native SQLite/blobs later. | Rejected |

---

## 5. Architecture & Module Boundaries

### Directory Layout

```text
folio/
├── index.html
├── vite.config.ts                  # Vite + @tailwindcss/vite + Tauri dev config
├── src/
│   ├── assets/
│   │   └── fonts/                  # Vendored variable .woff2 fonts + OFL licenses (Instrument Sans, JetBrains Mono)
│   ├── styles/
│   │   ├── fonts.css               # Local @font-face rules pointing strictly to ../assets/fonts/
│   │   ├── tokens.css              # Design tokens, dark mode, 5 fountain inks (Tailwind v4)
│   │   └── print.css               # @media print rules for Claim Stub (58/80mm, paper) & A4 stickers
│   ├── core/                       # Pure TypeScript — ZERO Tauri/DOM dependencies (Vitest tested)
│   │   ├── types.ts                # Domain types, traits, custom fields, StorageClient interface
│   │   ├── sla-engine.ts           # 3-7-20 working-day math, holiday/pause calc (@date-fns/tz)
│   │   ├── quick-capture-parser.ts # @3d/@7d/@20d/@yesterday/@5pts/@high parser
│   │   ├── briefing-classifier.ts  # Groups items into Today's Briefing buckets
│   │   ├── blueprint-codec.ts      # .blueprint.json export/import + schema validation
│   │   ├── patch-codec.ts          # .folio-patch deterministic diff/merge + tombstone handling
│   │   ├── qr-svg.ts               # Deterministic offline SVG QR generator
│   │   ├── html-report.ts          # Self-contained read-only HTML manager snapshot generator
│   │   └── presets.ts              # Built-in Blueprints (Office SLA, Software Sprint, Logbook, Personal)
│   ├── services/
│   │   └── tauri-storage.ts        # Implements StorageClient via Tauri invoke()
│   ├── components/                 # Shell, Briefing, Table (virtualized), Kanban, Inspector, Modals, HUD
│   └── main.tsx
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json             # NSIS per-user installer + portable target, native window chrome
    └── src/
        ├── main.rs / lib.rs
        ├── db/                     # rusqlite init, PRAGMA user_version migrations, backups, FTS5
        ├── crypto.rs               # Argon2id + AES-256-GCM for optional Local Lock & encrypted .folio
        ├── vault.rs                # Vault path management, lockfile, archive/patch I/O
        └── commands.rs             # Typed Tauri IPC command surface
```

### Runtime Vault Layout (User-Visible on Disk)

```text
%USERPROFILE%\Documents\Folio_Vault\   (user-configurable in First-Run Setup or Settings)
├── core.sqlite                        # Active database (WAL mode, FTS5, foreign_keys=ON)
├── core.sqlite-wal / -shm             # Managed automatically by SQLite WAL mode
├── .folio.lock                        # Prevents two instances writing same vault concurrently
├── backups/                           # Automatic pre-migration & pre-restore snapshots (keep last 5)
└── (blobs.sqlite)                     # Reserved for v1.1 photo/file attachments
```

> **Agent Call — Window Chrome & Packaging:** Use standard native OS titlebar (`decorations: true`) for reliable Windows Snap, multi-monitor DPI scaling, and accessibility. Configure NSIS per-user install (no admin rights required) alongside a portable `.exe` option.

> **Agent Call — Quick-Capture Window:** Implement as a secondary lightweight Tauri window (`capture`, hidden when unfocused, toggled by `Alt+Shift+Space`). Pressing `Enter` persists via the shared Rust DB handle, emits an event to refresh the main window, shows brief confirmation, and hides the capture window. Default target tracker is the last-active tracker (with a quick tracker selector pill inside the bar).

> **Agent Call — Fonts:** Variable `.woff2` files for `Instrument Sans` (v6.0.0, weights 400–700) and `JetBrains Mono` (v6.0.1, weights 100–800) plus their OFL-1.1 licenses are pre-vendored under `src/assets/fonts/` and imported via `src/styles/fonts.css`—no runtime font fetches or external CDNs.

---

## 6. SQLite `core.sqlite` Schema & Data Contracts

All tables enforce `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, and **no `ON DELETE CASCADE` on `trackers` or `items`**. Migrations run via `PRAGMA user_version`; before any migration increments the version, Rust creates a timestamped backup in `backups/` and prunes backups older than the newest 5 files.

### Tables

```sql
-- Key/value application state & configuration
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Standard keys:
--   "setup_completed": true/false
--   "selected_profiles": ["software", "office_sla", ...]
--   "theme": "light" | "dark"
--   "density": "compact" | "airy"
--   "active_operator": "Maria S." | null
--   "operator_list": ["Maria S.", "J. Lim"]
--   "show_operator_switcher": true/false
--   "global_hotkey": "Alt+Shift+Space"
--   "last_patch_export_at": "2026-12-27T21:15:00+08:00" | null
--   "calendar_config": {
--     "iana_timezone": "Asia/Manila",
--     "work_days": [1,2,3,4,5],
--     "work_start": "08:00",
--     "work_end": "17:00",
--     "lunch_break": { "start": "12:00", "end": "13:00" },
--     "holidays": [{ "id": "...", "date": "2026-12-30", "end_date": null, "start_time": null, "end_time": null, "label": "Rizal Day" }]
--   }
--   "local_lock": { "enabled": false, "salt_b64": "...", "verifier_b64": "...", "auto_lock_minutes": 15 }
--   "last_active_tracker_id": "..."

-- Trackers (Blueprints instantiated into user workspaces)
CREATE TABLE trackers (
  id TEXT PRIMARY KEY,                    -- UUIDv4
  name TEXT NOT NULL,
  ink TEXT NOT NULL,                      -- 'prussian' | 'indigo' | 'pine' | 'terracotta' | 'plum'
  icon_key TEXT NOT NULL,
  traits_json TEXT NOT NULL,              -- { pipeline, sla, physical, hierarchy, metrics }
  vocabulary_json TEXT NOT NULL,          -- { statusLabel, placeholder, secondaryLabel, codePrefix }
  statuses_json TEXT NOT NULL,            -- [{ id, label, color, category: 'backlog'|'active'|'paused'|'done' }]
  custom_fields_json TEXT NOT NULL,       -- [{ id, label, type: 'text'|'single_select'|'date'|'number', options?, archived? }]
  sla_rules_json TEXT NOT NULL,           -- { tiers: [{ key: '3d', label: 'Simple (3d)', workDays: 3 }, ...], defaultTier: '3d', warningPct: 20 }
  next_seq INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,                     -- Unix epoch ms when soft-deleted; NULL if active
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Tracked Items / Records
CREATE TABLE items (
  id TEXT PRIMARY KEY,                    -- UUIDv4
  tracker_id TEXT NOT NULL REFERENCES trackers(id),
  code TEXT NOT NULL,                     -- e.g. 'D1-044', 'ENG-116' (non-unique across offline desks)
  title TEXT NOT NULL,
  status_id TEXT NOT NULL,
  priority TEXT,                          -- 'low' | 'normal' | 'high' | 'urgent' | NULL
  last_context_note TEXT NOT NULL DEFAULT '',  -- 1-line "Where I Left Off" note
  custom_values_json TEXT NOT NULL DEFAULT '{}',
  searchable_values_text TEXT NOT NULL DEFAULT '', -- Clean space-separated custom field VALUES only (no JSON keys)
  points REAL,                            -- Used when metrics trait enabled
  -- SLA fields (used when sla trait enabled)
  sla_tier TEXT,                          -- Key from tracker.sla_rules_json.tiers (e.g. '3d', '7d', '20d')
  sla_started_at TEXT,                    -- ISO-8601 with offset (normalized to next working minute if captured after hours)
  sla_due_at TEXT,                        -- Computed ISO-8601 deadline with offset
  sla_paused_at TEXT,                     -- Non-null when clock is currently frozen
  sla_pause_intervals_json TEXT NOT NULL DEFAULT '[]', -- [{ pausedAt, resumedAt? }] for exact recalculation across retroactive holidays
  sla_completed_at TEXT,                  -- Set on entering category='done' status
  -- Lifecycle & soft-delete tombstones
  is_archived INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,                     -- Unix epoch ms; NULL if active
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_items_tracker_active ON items(tracker_id, deleted_at, is_archived);
CREATE INDEX idx_items_code ON items(code);
CREATE INDEX idx_items_sla_due ON items(sla_due_at) WHERE deleted_at IS NULL;

-- Sub-items (Hierarchy trait)
CREATE TABLE subtasks (
  id TEXT PRIMARY KEY,                    -- UUIDv4
  item_id TEXT NOT NULL REFERENCES items(id),
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_subtasks_item ON subtasks(item_id, deleted_at);

-- Immutable Chain-of-Custody & Audit Timeline
CREATE TABLE item_events (
  id TEXT PRIMARY KEY,                    -- UUIDv4
  item_id TEXT NOT NULL REFERENCES items(id),
  tracker_id TEXT NOT NULL REFERENCES trackers(id),
  event_type TEXT NOT NULL,               -- 'created' | 'status_changed' | 'context_updated' | 'sla_paused' | 'sla_resumed' | 'sla_recalculated' | 'field_updated' | 'subtask_updated' | 'archived' | 'restored' | 'reverted'
  message TEXT NOT NULL,
  actor_name TEXT,                        -- Stamped from active_operator when set
  payload_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_events_item_time ON item_events(item_id, created_at DESC);

-- Lightweight Purge Tombstones (prevents purged items from resurrecting via older .folio-patch files)
CREATE TABLE purged_tombstones (
  entity_type TEXT NOT NULL,              -- 'tracker' | 'item' | 'subtask'
  entity_id TEXT NOT NULL,
  deleted_at_ms INTEGER NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

-- Full-Text Search (FTS5) — values only, zero JSON key pollution
CREATE VIRTUAL TABLE items_fts USING fts5(
  item_id UNINDEXED,
  tracker_id UNINDEXED,
  code,
  title,
  last_context_note,
  searchable_values_text,
  tokenize = 'unicode61 remove_diacritics 2'
);
```

**FTS5 Sync Rule:** Maintain `items_fts` inside Rust transactionally on every `items` insert/update/soft-delete (delete from `items_fts` when `deleted_at IS NOT NULL`, re-insert/update when active). Compute `searchable_values_text` from custom field values only (never raw JSON keys).

### File Formats & Merge Contracts

1. **`.folio` Full Archive:**
   - Binary envelope with magic header (`FOLIO1`), version byte, encryption flag (`0` = plain SQLite snapshot, `1` = Argon2id + AES-256-GCM encrypted payload), optional salt/nonce, and payload (consistent SQLite backup created via SQLite Online Backup API / `VACUUM INTO`).
   - Restoring creates a pre-restore backup in `Folio_Vault/backups/` before replacing `core.sqlite`.
2. **`.folio-patch` Delta File (Agent Calls):**
   - UTF-8 JSON: `{ format: "folio-patch", schemaVersion: 1, exportedAt, sinceCursor, trackers: [...], items: [...], subtasks: [...], itemEvents: [...] }`.
   - Export lets the user pick a window (*Since last export*, *Last 7 days*, *Last 30 days*, or *All*) so sharing patches with multiple desks never skips edits.
   - Deterministic idempotent import: parse ISO-8601 `updated_at` timestamps to epoch ms and merge via Last-Write-Wins by UUID. A strictly newer Trash restore (`deleted_at = NULL`, newer `updated_at`) beats an older delete; an older active patch never resurrects a newer tombstone or any ID recorded in `purged_tombstones`. `item_events` are append-only deduplicated by `id`.
   - **Offline Control Code Collisions:** `items.code` is intentionally non-unique; if an imported item shares a `code` with a different UUID, import keeps both records and surfaces a non-blocking warning so printed stickers are never silently renumbered.
3. **`.blueprint.json` Template File:**
   - UTF-8 JSON: `{ format: "folio-blueprint", schemaVersion: 1, exportedAt, blueprint: { name, ink, iconKey, traits, vocabulary, statuses, customFields, slaRules } }`.
   - Strictly excludes all `items`, `subtasks`, `item_events`, `next_seq`, and operator/vault data.

### Undo & Trash Purge Rules (Agent Calls)
- **Immutable Audit Trail on Undo:** `Ctrl+Z` / `Cmd+Z` reverts item field/status mutations, bulk status/archive changes, and calendar recalculations by appending a compensating `event_type = 'reverted'` row to `item_events`—existing audit rows are never deleted. Tracker archiving and `.folio-patch` imports rely on Trash Restore and pre-import backups rather than `Ctrl+Z`.
- **30-Day Trash Purge:** Inside a single SQLite transaction, explicitly delete child `subtasks` and `item_events` for eligible purged items, remove rows from `items_fts`, delete the `items`/`trackers`, and record their IDs in `purged_tombstones` so stale patches cannot resurrect them.

---

## 7. UI, Visual System & Interaction Contract

Folio's visual system, tokens, overlays, motion, and print contracts are defined in [DESIGN.md](../../../DESIGN.md):
- **Color Palette:** Warm Archival Vellum light mode (`#f1efe9` canvas / `#ffffff` ledger / `#181715` carbon ink) and Warm Obsidian Studio dark mode (`#0f0f0e` / `#161614` / `#f2f0eb`), plus the 5 per-tracker Fountain Inks (`prussian`, `indigo`, `pine`, `terracotta`, `plum`).
- **Typography:** `Instrument Sans` + `JetBrains Mono` with mandatory `tabular-nums` for control codes, IDs, SLA timers, dates, points, and counts.
- **Z-Index Scale & Overlay Taxonomy:** Strictly honor the 5 overlay patterns (Centered Middle Modals, Top-Third `Ctrl+K` Command Palette, 432px Slide-Over Right Inspector, Anchored Popovers, Bottom Floating HUD / Bulk Bar / Undo Toast).
- **Trait-Adaptive DOM Matrix:** Disabled traits are absent from the DOM.
- **Motion:** GPU-only properties (`transform`, `opacity`, SVG `stroke-dashoffset`) plus mandatory `prefers-reduced-motion` guard.
- **Density:** `38px` compact default rows / `44px` airy toggle.

### New v1.0 Surfaces Beyond the HTML Reference

1. **First-Run Setup Card** (Centered Middle Modal, shown only when `setup_completed` is false):
   - Heading: *"Folio — 100% Private. Your records stay on this device."*
   - Multi-select profile cards (pre-create selected Blueprint trackers).
   - Vault folder readout (`Documents\Folio_Vault`) with *"Change Folder..."* picker. **Existing-vault detection (Agent Call):** if the selected folder already contains `core.sqlite`, skip onboarding and open that vault directly.
   - Optional *"Your name"* input (seeds `active_operator` and `operator_list`; if Office/SLA profile is selected, enables `show_operator_switcher` by default).
   - Light/Dark theme toggle.
   - *"Include a few sample items to explore"* checkbox (default **unchecked**).
   - Primary button: *"Start Using Folio"*.
2. **Today's Briefing Home View** (top nav item in sidebar, default landing view on launch):
   - Cross-tracker action summary with quick tracker filter chips.
   - Four automatic buckets (driven by explicit `status.category`: `'backlog' | 'active' | 'paused' | 'done'` — **Agent Call** so `Backlog`/`Queued` items never flood the Briefing, and `pipeline: false` Record Logbooks appear only when they carry an overdue/due-soon SLA):
     1. **Overdue / Breached** (Red — SLA-enabled items past deadline)
     2. **Due Today / Expiring Soon** (Amber — SLA-enabled items within warning threshold)
     3. **In Progress / Active** (items in `category = 'active'`, showing the 1-line *"Where I Left Off"* note right under each item title for instant context recovery)
     4. **Paused / Waiting** (Blue/Muted — `category = 'paused'` or frozen SLA clocks)
   - Plus a collapsible **Recently Completed** section (last 7 days).
   - Clicking any row opens the 432px Slide-Over Inspector without leaving the Briefing.
   - Clean zero-guilt empty state when nothing is urgent/active.
3. **1-Line "Where I Left Off" Note:**
   - Dedicated single-line input inside the Slide-Over Inspector directly beneath the title/status row.
   - On save/blur, persists `items.last_context_note` and appends a `context_updated` entry to `item_events`.
   - Displayed as a muted single-line breadcrumb under active items in Today's Briefing (and optionally on Kanban cards).
4. **Global Quick-Capture Floating Window (`Alt+Shift+Space`):**
   - Minimal 520px-wide bar matching the main app's Quick Capture aesthetic, with tracker ink pip, tracker picker dropdown, parsed token chips (`@3d`, `@5pts`), and `Enter` to log + hide.
   - Also works with `Esc` to dismiss without saving.
5. **Quick Capture Helper Pills:**
   - Alongside inline `@token` parsing, show compact optional 1-click pills beside/below the focused capture bar corresponding to enabled traits (e.g., `3d` / `7d` / `20d` when `sla` is ON; `1` / `3` / `5` pts when `metrics` is ON) so non-technical users never need to memorize syntax.
   - When `sla` is enabled and no `@tier` is entered, default to `tracker.sla_rules.defaultTier` (`3d`) and display it as a subtle removable chip so the deadline is always transparent (**Agent Call**). `@high` writes directly to `items.priority` rather than relying on a mutable custom field (**Agent Call**).
6. **Active Operator Switcher (Topbar Pill):**
   - Rendered only when `show_operator_switcher` is true.
   - Opens an anchored popover to switch the current operator or add/remove names (zero passwords).
7. **Tracker Settings Modal** (Centered Middle Modal, triggered from tracker header gear icon or sidebar context menu):
   - Rename, change Fountain Ink, edit vocabulary labels & control code prefix.
   - Toggle active traits (`pipeline`, `sla`, `physical`, `hierarchy`, `metrics`).
   - Edit statuses (label, color, `category: 'backlog' | 'active' | 'paused' | 'done'`; deleting a status with active items requires choosing a destination status inside the modal—no `window.confirm()`).
   - Configure **SLA Tiers** (default `3d`, `7d`, `20d`, default tier, warning %) when `sla` trait is ON.
   - Manage **Lightweight Custom Fields** (`text`, `single_select`, `date`, `number`).
   - 1-click **Export Template (`.blueprint.json`)** and **Archive Tracker**.
8. **App Settings Modal / View** (organized into calm tabs):
   - *General:* Starting profile shortcuts, theme, row density, Global Quick-Capture hotkey (rebindable).
   - *Vault & Backups:* Visible vault path (`Open Folder` button), `Change Vault Folder` (dialog asks *"Move my current vault there"* vs. *"Open / start a vault at that folder"* — **Agent Call**), Export/Import `.folio` (optional passphrase), Export/Import `.folio-patch`, Import `.blueprint.json`.
   - *Shared Desk:* Toggle `show_operator_switcher`, manage operator names.
   - *Working Calendar:* `iana_timezone`, working weekdays, business hours, declared holidays/suspensions with *"Apply & Recalculate"*.
   - *Privacy Lock:* Optional Local Lock (PIN/passphrase, off by default, auto-lock timeout).
   - *Trash & Maintenance:* Restore soft-deleted trackers/items, *"Empty Trash (Older than 30 Days)"*, expandable *Advanced Storage Info* (SQLite path, schema version, DB size, backup count).
9. **Claim Stub / Release Slip & Batch A4 Label Print View:**
   - Inside the Inspector's Physical Bridge card: *"Print Claim Stub"* button (formatted via `@media print` with selector for `58mm thermal`, `80mm thermal`, or `Standard Sheet`). Shows Control Code, SVG QR Code, Item Title, Received (`MMM D, YYYY h:mm A`), and Projected Release Date (`MMM D, YYYY h:mm A`).
   - Inside Bulk Action Bar (when `physical` trait is ON): *"Print QR Labels (A4)"* for batch sticker printing.
10. **Optional Local Lock Screen:**
    - Full-window blurred UI lock overlay when enabled and locked over plain `core.sqlite` (explicitly labeled as a casual screen lock, not disk encryption; use encrypted `.folio` exports for file-level confidentiality). Prompts for PIN/passphrase and verifies against Argon2id hash stored in `app_settings`.
    - **Locked Hotkey Behavior (Agent Call):** when locked, pressing `Alt+Shift+Space` brings forward the lock prompt and requires unlocking before capturing new items (no blind background writes).

---

## 8. What Is Left to the Builder

- Exact minor versions of npm crates/packages (pin compatible Tauri 2 + Tailwind v4 + React 19 + `rusqlite` versions).
- Client state library choice (React Context + lightweight hooks or Zustand).
- Exact visual spacing of `58mm` / `80mm` / A4 print CSS templates (verify with Print Preview).
- Internal decomposition of React components and Rust helper modules.
- Default warning threshold for SLA "Expiring Soon" (e.g., remaining working time ≤ 25% of tier duration or ≤ 1 working day; agent call to settle as `max(2 working hours, 20% of tier duration)` or exact value configured in `sla-engine.ts`).

---

## 9. Verification Strategy & 1-Week Dogfooding Gate

### Automated Tests
1. **Frontend Unit Tests (`vitest` on `src/core/`):**
   - `sla-engine`: 3-7-20 elapsed working-hour math across weekends, default `12:00–13:00` lunch break (and null straight-shift mode), after-hours capture normalization, declared holidays, partial-day sudden work suspensions, clock pause/resume intervals, `category = 'paused'` transitions, and `iana_timezone` consistency (no `±8h` drift).
   - `quick-capture-parser`: inline `@3d`/`@7d`/`@20d`/`@yesterday`/`@5pts`/`@high` extraction, trait-disabled pass-through (ignored when trait is OFF).
   - `briefing-classifier`: accurate grouping into Overdue, Due Today, In Progress, Paused, Recently Completed; soft-deleted items excluded.
   - `blueprint-codec`: strict assertion that exported `.blueprint.json` contains **zero** items, subtasks, or events.
   - `patch-codec`: idempotent import, LWW merge on `updated_at`, tombstone preservation (deleted record never resurrected by older active patch).
2. **Rust Integration Tests (`cargo test` in `src-tauri/`):**
   - `core.sqlite` initialization, `PRAGMA user_version` migration with pre-migration backup + 5-file pruning.
   - FTS5 values-only search (searching a custom field **key** name returns 0 results; searching its **value** finds the item).
   - Soft-delete tombstones, restore, and 30-day Trash purge (confirming no unintended cascade wipe).
   - Plain and Argon2id/AES-256-GCM encrypted `.folio` archive round-trip (wrong passphrase rejected cleanly).

### Manual Verification
- Clean First-Run Setup creates `Documents/Folio_Vault/core.sqlite` and honors selected profiles/sample-item opt-in.
- Global `Alt+Shift+Space` hotkey captures while another window is focused and refreshes the main window immediately.
- All 5 overlay patterns, dark/light themes, 5 fountain inks, and Trait-Adaptive DOM absence match [DESIGN.md](../../../DESIGN.md).
- Print Preview check for Claim Stub (`58mm`/`80mm`/paper) and A4 QR label sheet.

### Mandatory 1-Week Dogfooding Gate
Before starting **v1.1** (Camera QR + `blobs.sqlite` attachments), use Folio v1.0 daily for 7 days to track real software engineering work **and** simulate a 3-7-20 office document workflow. Feed friction points discovered in real use directly into the v1.1 scope.
