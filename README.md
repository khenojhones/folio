<div align="center">
  <img src="public/favicon.svg" alt="Folio logo" width="96" height="96" />
  <h1>Folio</h1>
  <p>
    <em>Latin: leaf, sheet of paper, or numbered archival page</em><br />
    A privacy-first, 100% offline desktop work-in-progress tracker for office staff and software engineers.
  </p>

  <p>
    <a href="https://github.com/khenojhones/folio/releases/latest"><img src="https://img.shields.io/github/v/release/khenojhones/folio?style=flat-square&color=BC5E34" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/100%25%20Offline-Zero%20Telemetry-2E7D32?style=flat-square" alt="100% Offline, Zero Telemetry" />
    <a href="LICENSE"><img src="https://img.shields.io/github/license/khenojhones/folio?style=flat-square&color=2E3844" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%20x64-0078D4?style=flat-square" alt="Platform: Windows x64" />
    <img src="https://img.shields.io/badge/stack-Tauri%202%20%7C%20Rust%20%7C%20React%2019%20%7C%20SQLite-1A2129?style=flat-square" alt="Stack: Tauri 2, Rust, React 19, SQLite" />
  </p>

  <p>
    <a href="#download--install">Download</a> ·
    <a href="#privacy--security">Privacy &amp; Security</a> ·
    <a href="#features">Features</a> ·
    <a href="#architecture--vault-layout">Architecture</a> ·
    <a href="#faq">FAQ</a> ·
    <a href="#development">Development</a> ·
    <a href="#contributing">Contributing</a>
  </p>
</div>

---

Folio helps **office staff** track physical records, 3-7-20 working-day SLAs, Control Codes, and printable Claim Stubs — and helps **software engineers** defeat Day-3 abandonment and context amnesia. All data stays strictly on your device in a local SQLite database, with zero cloud accounts, zero telemetry, and zero external network requests.

## Download & Install

Grab the latest Windows build from [GitHub Releases](https://github.com/khenojhones/folio/releases/latest) (verified SHA-256 checksums are published in the release notes):

| File | Type | Vault Location |
| :--- | :--- | :--- |
| `Folio_1.2.1_x64-setup.exe` | Windows x64 NSIS installer (current-user install) | `%USERPROFILE%\Documents\Folio_Vault\` |
| `folio.exe` | Portable Windows x64 executable (no install) | `.\Folio_Vault\` beside the `.exe` when running in portable mode |

> **Windows SmartScreen Note:** Release binaries are currently unsigned. On first launch, Windows SmartScreen may show an unrecognized app warning — click **More info → Run anyway** if you verified the SHA-256 checksum from this repository's Releases page, or build directly from source under [Development](#development).

## Privacy & Security

Folio is built for sensitive office records and private day-to-day work where cloud uploads are unwanted or prohibited:

| Layer | Protection |
| :--- | :--- |
| **Zero Network & Zero Telemetry** | No accounts, no cloud sync, no analytics, no update pings, and no external API calls. Fonts (`Instrument Sans`, `JetBrains Mono`) are vendored in `src/assets/fonts/`, icons are inline SVGs, and QR codes are generated locally via `uqr`. Tauri enforces a strict no-network CSP (`default-src 'self'`), so Folio works on air-gapped office PCs. |
| **On-Device Vault** | All records live locally in SQLite (`core.sqlite`) with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, soft-delete tombstones, and automatic pre-migration snapshots (newest 5 retained). |
| **Encrypted `.folio` Backups** | Full workspace archives can be protected with **Argon2id + AES-256-GCM** encryption when you supply a passphrase, keeping offsite backups confidential. |
| **Local Lock (Casual Screen Lock)** | An optional PIN lock hides the UI and blocks blind `Alt+Shift+Space` Quick Capture writes while locked. **Important:** Local Lock is a casual screen lock over plain `core.sqlite`, **not** full-disk encryption. Pair it with encrypted `.folio` exports or OS disk encryption (e.g., BitLocker) for encryption at rest. |

Full Content Security Policy enforced in `src-tauri/tauri.conf.json`:
```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' ipc: http://ipc.localhost;
```

## Features

### Workspace & Navigation
- **Guided 1-by-1 First-Run Setup:** Configures one focused workspace tailored to your role in under 20 seconds.
- **Single-Workspace Purpose Navigation:** Trait-derived sidebar pages (*Today's Briefing*, *All [Records/Tasks/Entries]*, *Board*, *Deadlines*, *Codes & Print*, *Completed*), with optional multi-workspace mode under *Settings → General*.
- **Integrated Frameless Window:** Custom titlebar that dynamically centers on launch, with Light (*Warm Archival Vellum*) and Dark (*Obsidian Studio*) themes plus five Fountain Ink accents.

### Composable Trait Engine
Mix only the traits a workspace needs — disabled traits are omitted completely from the UI:
- **Pipeline:** Status workflows across list and Kanban board views.
- **Timekeeper (3-7-20 SLA):** Working-day SLA tracking anchored to your configured IANA timezone (default OS local / `Asia/Manila` UTC+08:00), with pause/resume support and working calendar holidays.
- **Physical Bridge:** Sequential Control Codes (e.g., `D1-049`), offline QR codes, `@media print` Claim Stub / Release Slips (`58mm` / `80mm` thermal & standard paper), and batch A4 QR sticker sheets.
- **Hierarchy:** Sub-items and completion progress badges.
- **Metrics:** Priority levels and effort points.

### Fast Capture & Context Recovery
- **Centered Capture Modal (`N`):** Inline token parsing (`@3d`, `@7d`, `@20d`, `@5pts`, `@high`, `@yesterday`), *Where I Left Off* context note, and *Create another* batch mode.
- **Global OS Quick Capture (`Alt+Shift+Space`):** Floating desktop capture bar accessible from any app (requires unlocking first when Local Lock is enabled).
- **Command Palette (`Ctrl+K`) & FTS5 Search:** Instant full-text search across items and custom-field values.
- **Audit-Safe Undo (`Ctrl+Z`):** Appends compensating `reverted` events to `item_events` instead of erasing history.

### Portability & Reporting
- **`.folio` Full Archive:** Export and restore your workspace with optional **Argon2id + AES-256-GCM** encryption.
- **`.folio-patch` Delta Exchange:** Sync incremental changes between devices offline with tombstone awareness.
- **`.blueprint.json` Templates:** Share structure-only workspace configurations with zero item data.
- **Read-Only HTML Manager Reports:** Generate self-contained, single-file reports ready to print or share.

## Architecture & Vault Layout

```mermaid
flowchart LR
  UI["React 19 + Tailwind v4 UI"] --> Core["Pure TypeScript Core (src/core/: SLA, Parser, Codecs)"]
  Core --> IPC["StorageClient IPC"]
  IPC --> Rust["Tauri 2 Rust Backend (commands, crypto, hotkey, vault)"]
  Rust --> DB["Local SQLite Vault (WAL + FTS5 + Backups)"]
```

- **Pure Core Separation:** `src/core/` contains zero Tauri, DOM, or browser storage imports so business logic runs cleanly in Vitest.
- **SQLite Integrity:** `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, soft-delete tombstones (`is_archived`, `deleted_at`) plus `purged_tombstones`, and automatic pre-migration snapshots pruned to the newest 5.

```text
%USERPROFILE%\Documents\Folio_Vault\   (or .\Folio_Vault\ beside portable .exe)
├── core.sqlite                        # Active database (WAL, FTS5)
├── .folio.lock                        # Single-writer OS file lock
├── backups/                           # Automatic snapshots (newest 5 retained)
└── (blobs.sqlite)                     # Reserved for future attachments
```

## FAQ

#### Why the name "Folio"?
In archival and bookmaking terms, a *folio* is a single leaf, sheet of paper, or numbered page. It reflects the app's goal: calm, durable, numbered records that stay on your desk and under your control.

#### Where is my data stored and how do I move it?
Your database lives in `%USERPROFILE%\Documents\Folio_Vault\core.sqlite` (or `.\Folio_Vault\` beside the portable `folio.exe`). Open *Settings → Trash & Maintenance → Advanced Storage Info* to inspect or change the vault folder, or export a `.folio` archive to move between machines.

#### Does Folio ever connect to the internet?
No. All fonts, icons, and QR generation are bundled locally, and Tauri enforces a strict no-network Content Security Policy.

#### Is Local Lock full-disk encryption?
No. Local Lock prevents casual shoulder-surfing inside the app UI and blocks Quick Capture writes while locked, but `core.sqlite` itself remains unencrypted on disk. Use encrypted `.folio` exports (Argon2id + AES-256-GCM) or OS-level disk encryption if you need encryption at rest.

#### Why does Windows SmartScreen warn when opening the installer?
The Windows builds are currently unsigned because they do not use a paid code-signing certificate. Click **More info → Run anyway** after verifying the SHA-256 checksum on this repository's [Releases](https://github.com/khenojhones/folio/releases/latest) page, or compile from source below.

## Development

### Prerequisites (Windows)
- **Node.js** LTS (`>= 20`, tested on `26.x`) & `npm`
- **Rust** (`rustup` / `rustc` / `cargo`)
- **Visual Studio 2022 C++ Build Tools** (`Microsoft.VisualStudio.Workload.VCTools`)

### Commands

```powershell
npm install                                      # Install frontend dependencies
npm run tauri dev                                # Launch desktop app in dev mode
npm run test                                     # Run pure-TS & UI Vitest suite
cargo test --manifest-path src-tauri/Cargo.toml  # Run Rust SQLite, vault & crypto tests
npm run build                                    # Type-check and build frontend bundle
npm run tauri build                              # Build Windows NSIS installer & exe
```

### Documentation Map

| Document | Purpose |
| :--- | :--- |
| [AGENTS.md](AGENTS.md) | Engineering rules, invariants, context pointers, and verification commands |
| [DESIGN.md](DESIGN.md) | Visual tokens, typography, overlays, motion, Trait-Adaptive DOM matrix, and print contracts |
| [docs/superpowers/specs/2026-12-27-folio-design.md](docs/superpowers/specs/2026-12-27-folio-design.md) | Product & architecture specification (schema, file formats, scope boundaries) |
| [docs/superpowers/plans/2026-12-27-folio-v1.md](docs/superpowers/plans/2026-12-27-folio-v1.md) | Original 10-task TDD implementation plan across 5 execution waves |

## Contributing

Contributions are welcome:
1. Open an issue or pull request describing the change and why it helps.
2. Follow the architectural and offline-first invariants in [AGENTS.md](AGENTS.md) and visual contracts in [DESIGN.md](DESIGN.md).
3. Run the verification suite before submitting:
   `npm run test`, `cargo test --manifest-path src-tauri/Cargo.toml`, and `npm run build`.

**AI-assisted contributions** are welcome, provided a human personally reviews every line, runs the verification suite, and can answer review questions about the change.

## License

Folio is licensed under the [MIT License](LICENSE).

Vendored fonts are distributed under the SIL Open Font License 1.1:
- **Instrument Sans** — [src/assets/fonts/instrument-sans/LICENSE](src/assets/fonts/instrument-sans/LICENSE)
- **JetBrains Mono** — [src/assets/fonts/jetbrains-mono/LICENSE](src/assets/fonts/jetbrains-mono/LICENSE)
