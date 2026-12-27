# Folio

**Folio** *(Latin: leaf, sheet of paper, or numbered archival page)* is a private, local-first desktop work-in-progress tracker designed for both **software engineers** (defeating Day-3 abandonment and context amnesia) and **office staff** (tracking physical records and 3-7-20 working-day SLAs with zero cloud accounts).

## Core Features (v1.0)

- **100% On-Device Storage:** Real SQLite database (`Documents/Folio_Vault/core.sqlite`) with FTS5 search, WAL safety, automatic pre-migration backups, soft-delete tombstones, and global `Ctrl+Z` Undo.
- **Composable Trait Engine:** Mix `Pipeline`, `Timekeeper (3-7-20 SLA)`, `Physical Bridge (Control Codes, QR & Claim Stubs)`, `Hierarchy (Sub-items)`, and `Metrics` per tracker. Disabled traits disappear from the UI completely.
- **Anti-Abandonment Capture:** Zero-form 1-line Quick Capture (inline `@3d`/`@5pts`/`@high` tokens + 1-click helper pills), Global OS hotkey (`Alt+Shift+Space`), 1-line *"Where I Left Off"* note, and an action-first **Today's Briefing** home view.
- **Zero-Login Privacy & Portability:** First-Run Setup (<20s), optional Active Operator switcher for shared desks, optional casual UI PIN lock, `.folio` backup/restore (optional Argon2id + AES-256-GCM encryption), `.folio-patch` delta exchange, `.blueprint.json` structure-only templates, and self-contained Read-Only HTML Manager Reports.
- **100% Offline & Zero External Requests:** `Instrument Sans` and `JetBrains Mono` variable fonts are already vendored in `src/assets/fonts/` (loaded via `src/styles/fonts.css`), icons are inline SVGs, QR codes render offline, and Tauri enforces a strict no-network CSP.
- **Print Support:** `@media print` Claim Stub / Release Slip (`58mm` / `80mm` thermal & standard paper) and batch A4 QR sticker sheets.

## Vault Layout

```text
%USERPROFILE%\Documents\Folio_Vault\   (or .\Folio_Vault\ beside portable .exe)
├── core.sqlite                        # Active database (WAL, FTS5)
├── .folio.lock                        # Single-writer instance guard
├── backups/                           # Auto snapshots (newest 5 retained)
└── (blobs.sqlite)                     # Reserved for v1.1 attachments
```

## Prerequisites (Windows)

- **Node.js** LTS (`>= 20`, tested on `26.x`) & `npm`
- **Rust** (`rustup` / `rustc` / `cargo`)
- **Visual Studio 2022 C++ Build Tools** (`Microsoft.VisualStudio.Workload.VCTools`)

## Commands (Once Scaffolded)

```powershell
npm install                                      # Install frontend deps
npm run tauri dev                                # Launch desktop app in dev mode
npm run test                                     # Run pure-TS Vitest unit suite
cargo test --manifest-path src-tauri/Cargo.toml  # Run Rust SQLite & crypto tests
npm run build                                    # Build frontend production bundle
npm run tauri build                              # Build Windows NSIS / portable binary
```

## Documentation Map

| Document | Purpose |
| :--- | :--- |
| [AGENTS.md](AGENTS.md) | Engineering rules, invariants, context pointers, and verification commands for AI coding agents |
| [DESIGN.md](DESIGN.md) | Visual tokens, typography, overlays, motion, Trait-Adaptive DOM matrix, and print contracts |
| [docs/superpowers/specs/2026-12-27-folio-design.md](docs/superpowers/specs/2026-12-27-folio-design.md) | Approved v1.0 product & architecture specification (schema, file formats, v1.0 vs v1.1 scope) |
| [docs/superpowers/plans/2026-12-27-folio-v1.md](docs/superpowers/plans/2026-12-27-folio-v1.md) | Swarm-ready 10-task TDD implementation plan across 5 execution waves |
