<div align="center">
  <img src="public/favicon.svg" alt="Folio logo" width="96" height="96" />
  <h1>Folio</h1>
  <p>
    <em>A private, 100% offline Windows app for office staff and engineers — track documents, deadlines, claim stubs, and daily tasks right on your computer.</em>
  </p>

  <p>
    <a href="https://github.com/khenojhones/folio/releases/latest"><img src="https://img.shields.io/github/v/release/khenojhones/folio?style=flat-square&color=BC5E34" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/100%25%20Offline-No%20Cloud%20or%20Tracking-2E7D32?style=flat-square" alt="100% Offline, No Cloud or Tracking" />
    <a href="LICENSE"><img src="https://img.shields.io/github/license/khenojhones/folio?style=flat-square&color=2E3844" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%20PC-0078D4?style=flat-square" alt="Platform: Windows PC" />
  </p>

  <p>
    <a href="#download--install">Download</a> ·
    <a href="#privacy--security">Privacy &amp; Security</a> ·
    <a href="#features">Features</a> ·
    <a href="#faq">FAQ</a> ·
    <a href="#for-developers">For Developers</a>
  </p>
</div>

---

Folio helps **office staff** track physical documents, 3-7-20 working-day deadlines, tracking codes, and printable claim stubs — and helps **software engineers** pick up ongoing tasks without losing track of where they stopped. Everything stays on your computer: no account to create, no internet required, and nothing ever sent to the cloud.

## Download & Install

Get the latest Windows version from [GitHub Releases](https://github.com/khenojhones/folio/releases/latest):

| Download | Best For | Where Your Records Are Saved |
| :--- | :--- | :--- |
| **Windows Installer (Recommended)**<br>`Folio_1.2.1_x64-setup.exe` | Most users. Double-click to install like any normal app (no admin password needed). | Your **Documents → Folio_Vault** folder |
| **Windows Portable (No Install Needed)**<br>`folio.exe` | Running from a USB drive or any folder without installing. | A **Folio_Vault** folder right next to the app |

> **Windows SmartScreen Note:** Because Folio is a free independent app without a paid Microsoft signing certificate yet, Windows may show a blue *"Windows protected your PC"* popup the first time you open it. If you downloaded it directly from this repository's Releases page, click **More info → Run anyway** (optional SHA-256 verification instructions are included on the Releases page).

## Privacy & Security

Folio is built for sensitive office records and personal work that should never be uploaded to the internet:

- **Saved Only on Your PC:** Everything lives in a folder on your computer — no sign-in, no cloud server, and no subscription.
- **Works Completely Offline:** Folio never connects to the internet, even for fonts, icons, or QR codes. It works on office PCs with no internet access at all.
- **Automatic Safety Backups:** Folio automatically saves safety copies before updates (keeping the 5 most recent backups) and keeps deleted items in Trash instead of erasing them right away.
- **Password-Protected Backup Files:** When you export a `.folio` backup file to move or store elsewhere, you can lock it with a strong password so nobody else can read it.
- **Quick PIN Screen Lock (Honest Limit):** You can turn on a PIN lock to hide the app when stepping away from your desk (it also blocks the quick-entry shortcut while locked). Note that this is a **screen lock**, not full hard-drive encryption — use password-protected `.folio` backups or Windows BitLocker if you need files encrypted on disk.

<details>
<summary><strong>Technical security details (for IT &amp; developers)</strong></summary>

- **No-network CSP** enforced in `src-tauri/tauri.conf.json`:
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' ipc: http://ipc.localhost;`
- **Zero external assets:** `Instrument Sans` and `JetBrains Mono` variable fonts are vendored locally under `src/assets/fonts/`, icons are inline SVGs, and QR codes are rendered offline via `uqr`.
- **Encrypted archives:** Optional passphrase protection on `.folio` backups uses **Argon2id + AES-256-GCM**.
- **Local database integrity:** SQLite (`core.sqlite`) with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, soft-delete tombstones (`is_archived`, `deleted_at`) plus `purged_tombstones`, and automatic pre-migration snapshots pruned to the newest 5.
- **Local Lock boundary:** Screen lock gates the UI and `Alt+Shift+Space` Quick Capture IPC writes while locked; `core.sqlite` remains unencrypted on disk.

</details>

## Features

### Simple Setup & Clean Layout
- **20-Second Guided Setup:** Walks you through choosing a setup that fits your work, one simple step at a time.
- **Only Shows Pages You Use:** Side menu adapts to what you turn on (*Today's Briefing*, *All Records/Tasks*, *Board*, *Deadlines*, *Codes & Print*, *Completed*). You can also enable multiple workspaces in *Settings → General*.
- **Light & Dark Themes:** Switch between light (*Warm Archival Vellum*) and dark (*Obsidian Studio*) modes, plus five accent colors.

### Only the Tools You Need
Turn off any feature you don't use and it disappears from the screen:
- **Processing Stages & Board View:** Track each item from start to finish in a list or drag-friendly board.
- **3-7-20 Working-Day Deadlines:** Automatically counts working days (skips weekends and holidays), with pause and resume when waiting on someone else.
- **Tracking Codes, QR Codes & Printable Claim Stubs:** Auto-generates codes like `D1-049`, offline QR codes, printable claim/release slips (`58mm` / `80mm` receipt printers and standard paper), and sheet-ready A4 QR stickers.
- **Checklists / Sub-items:** Break larger records or tasks into smaller steps with progress indicators.
- **Priority & Effort Scores:** Flag urgent work and estimate effort when helpful.

### Quick Entry & Never Lose Your Place
- **Fast Entry Window (`N`):** Add items in seconds with optional quick tags (`@3d`, `@7d`, `@20d`, `@5pts`, `@high`, `@yesterday`), a 1-line *"Where I Left Off"* note, and a *"Create another"* toggle for batch logging.
- **Quick Entry From Anywhere (`Alt+Shift+Space`):** Pop open a compact input bar over any Windows app to jot something down without switching windows (asks for your PIN first if locked).
- **Instant Search (`Ctrl+K`):** Jump to any record, task, or setting right away.
- **Undo That Keeps Your History (`Ctrl+Z`):** Reverts accidental edits while keeping a clear trail of what changed in the activity log.

### Backups, Offline Sharing & Printable Reports
- **Full Backup Files (`.folio`):** Save and restore your entire workspace — with optional password encryption.
- **Offline Updates Between PCs (`.folio-patch`):** Share only recent changes between computers without needing the internet.
- **Blank Workspace Templates (`.blueprint.json`):** Share your setup and columns with teammates without including any private records.
- **Printable Manager Reports:** Export a clean, single-file HTML summary ready to print or attach to an email.

## FAQ

#### Why is it called "Folio"?
In bookmaking and offices, a *folio* is a single sheet of paper or numbered page in a ledger. It reflects the goal of the app: calm, organized, numbered records that stay on your desk and under your control.

#### Where are my records saved, and how do I move them to another PC?
If you used the installer, your records live in **Documents → Folio_Vault**. If you used the portable version, they live in a **Folio_Vault** folder right next to `folio.exe`. Open *Settings → Trash & Maintenance → Advanced Storage Info* to view or change the folder, or export a `.folio` backup file to move your records to another computer.

#### Does Folio ever use the internet?
No. Every font, icon, and QR code generator is built directly into the app, and Folio is blocked from making external network requests.

#### Does the PIN lock encrypt my hard drive?
No. The PIN lock hides the screen from casual onlookers and blocks quick-entry writes while locked, but the database file on your computer stays unencrypted. If you need encrypted files on disk, use password-protected `.folio` backup exports or Windows BitLocker.

#### Why does Windows show a blue warning screen when I open the installer?
Windows shows *"Windows protected your PC"* for new apps that don't yet have a paid Microsoft signing certificate. If you downloaded Folio from this repository's [Releases](https://github.com/khenojhones/folio/releases/latest) page, click **More info → Run anyway** (or build it yourself using the developer steps below).

## For Developers

Built with **Tauri 2**, **Rust**, **SQLite (WAL + FTS5)**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

### Architecture & Vault Layout

```mermaid
flowchart LR
  UI["React 19 + Tailwind v4 UI"] --> Core["Pure TypeScript Core (src/core/: SLA, Parser, Codecs)"]
  Core --> IPC["StorageClient IPC"]
  IPC --> Rust["Tauri 2 Rust Backend (commands, crypto, hotkey, vault)"]
  Rust --> DB["Local SQLite Vault (WAL + FTS5 + Backups)"]
```

- **Pure Core Separation:** `src/core/` has zero Tauri, DOM, or browser storage imports so business logic runs directly in Vitest.
- **SQLite Integrity:** `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, soft-delete tombstones, and automatic pre-migration backups (newest 5 retained).

```text
%USERPROFILE%\Documents\Folio_Vault\   (or .\Folio_Vault\ beside portable .exe)
├── core.sqlite                        # Active database (WAL, FTS5)
├── .folio.lock                        # Single-writer OS file lock
├── backups/                           # Automatic snapshots (newest 5 retained)
└── (blobs.sqlite)                     # Reserved for future attachments
```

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

### Contributing

Contributions are welcome:
1. Open an issue or pull request describing the change and why it helps.
2. Follow the architectural and offline-first invariants in [AGENTS.md](AGENTS.md) and visual contracts in [DESIGN.md](DESIGN.md).
3. Run `npm run test`, `cargo test --manifest-path src-tauri/Cargo.toml`, and `npm run build` before submitting.

**AI-assisted contributions** are welcome, provided a human personally reviews every line, runs the verification suite, and can answer review questions about the change.

### License

Folio is licensed under the [MIT License](LICENSE).

Vendored fonts are distributed under the SIL Open Font License 1.1:
- **Instrument Sans** — [src/assets/fonts/instrument-sans/LICENSE](src/assets/fonts/instrument-sans/LICENSE)
- **JetBrains Mono** — [src/assets/fonts/jetbrains-mono/LICENSE](src/assets/fonts/jetbrains-mono/LICENSE)
