# AGENTS.md — Folio Engineering Guide

**Folio** is a local-first desktop work-in-progress tracker built with **Tauri 2** (Rust + bundled `rusqlite` with FTS5/WAL) and **Vite + React 19 + TypeScript (strict) + Tailwind CSS v4**.

## Context Pointers

Read only the document that matches the branch you are working on:

- **Product scope, SQLite schema, SLA rules, `.folio` / `.folio-patch` / `.blueprint.json` formats, v1.0 vs v1.1 boundaries** → [docs/superpowers/specs/2026-12-27-folio-design.md](docs/superpowers/specs/2026-12-27-folio-design.md)
- **Color tokens, typography, layout geometry, overlay taxonomy, motion, Trait-Adaptive DOM matrix, print CSS** → [DESIGN.md](DESIGN.md)
- **Ordered TDD tasks, exact module interfaces, Swarm execution waves** → [docs/superpowers/plans/2026-12-27-folio-v1.md](docs/superpowers/plans/2026-12-27-folio-v1.md)

## Invariants

- **Tailwind CSS v4 only:** Configure styling via `@tailwindcss/vite`, `@import "tailwindcss";`, and `@theme` inside `src/styles/tokens.css`. Keep zero legacy `tailwind.config.js` or `@tailwind base;` files.
- **Pure core separation:** Keep `src/core/` free of Tauri, DOM, and browser storage imports so Vitest runs without the desktop shell. Route all persistence through `StorageClient` (`src/services/tauri-storage.ts`) into typed Rust IPC commands.
- **Trait-adaptive DOM:** Render only enabled traits; omit disabled traits completely from the DOM. Resolve all domain labels and placeholders from `tracker.vocabulary`.
- **SQLite integrity & auditability:** Enforce `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`. Use soft-delete tombstones (`is_archived`, `deleted_at`) plus `purged_tombstones` with zero `ON DELETE CASCADE` on `trackers` or `items`. Index custom-field **values only** (`searchable_values_text`) in `items_fts`. On `Ctrl+Z` Undo, append a compensating `reverted` event to `item_events` instead of deleting history.
- **Migrations & backups:** Version schema via `PRAGMA user_version`. Snapshot `core.sqlite` into `Folio_Vault/backups/` (prune to newest 5) before any migration or `.folio` restore.
- **Local timezone authority:** Anchor timestamps to `calendar_config.iana_timezone` (default OS local / `Asia/Manila` UTC+08:00), store ISO-8601 strings with explicit offset, compute SLA math exclusively in `src/core/sla-engine.ts` using `@date-fns/tz`, and format human-facing timestamps as `MMM D, YYYY h:mm A`.
- **Offline-first & zero external references:** Fonts (`Instrument Sans`, `JetBrains Mono`) are already vendored under `src/assets/fonts/` and loaded via `src/styles/fonts.css`; icons are inline SVGs; QR SVGs are generated offline (`uqr`). Enforce strict no-network CSP in `src-tauri/tauri.conf.json` (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' ipc: http://ipc.localhost;`). Keep zero CDNs, external URLs, Google Fonts links, telemetry, or runtime update pings. Use plain human copy (*"Saved on this device"*) in default UI; place SQLite/path diagnostics under *Settings → Trash & Maintenance → Advanced Storage Info*.
- **Casual UI lock boundary:** Keep Local Lock explicitly labeled as a screen lock over plain `core.sqlite` (not disk encryption); require unlocking before `Alt+Shift+Space` Quick Capture writes when locked.
- **Versioning policy (SemVer):** Follow `MAJOR.MINOR.PATCH` (`PATCH` for bug fixes/polish, `MINOR` for backward-compatible features/UX, `MAJOR` for breaking schema/format changes). Keep the version synchronized across `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and UI version displays (e.g. `src/components/modals/SettingsModal.tsx`) whenever shipping user-facing changes.

## Verification Bar

After edits, run and report passing output for the layers you touched:

```powershell
npm run test
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
```

For final release/integration checks, also verify `npm run tauri build` (or note why skipped).
