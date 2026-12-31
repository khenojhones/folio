# DESIGN.md — Folio v1.1 Design System

> **Usage for AI Coding Agents:** Treat this document as the strict visual, layout, interaction, overlay, print, and motion contract for all UI implementation. Every view, component, modal, and transition MUST adhere to the tokens, ink accents, density rules, z-index scale, trait-visibility matrix, and animation choreography defined below.
>
> **Tech Stack Guardrail:** This project uses **Tailwind CSS v4** (`@tailwindcss/vite` + `@import "tailwindcss";` + `@theme`). **NEVER** generate `tailwind.config.js` or legacy `@tailwind base;` directives.

---

## 1. Design Personality: "Tactile Atelier meets Precision Instrument"

Folio (*Latin: leaf, sheet of paper, or numbered archival page*) bridges **physical archival folders** and **precision engineering workflows**. Its visual identity draws from **Japanese stationery, Dieter Rams hardware, and Linear's keyboard speed**:

1. **Warm Archival Surfaces, Never Sterile Gray:** Light Mode uses warm vellum-stone framing (`#f1efe9`) around crisp ivory-white ledger sheets (`#ffffff`) with carbon-charcoal ink (`#181715`). Dark Mode uses warm obsidian studio tones (`#0f0f0e` / `#161614`) with warm chalk ink (`#f2f0eb`)—high contrast without harsh `#000000` glare.
2. **Per-Tracker "Fountain Ink" Identity:** Every tracker adopts one of 5 curated archival ink accents (*Prussian*, *Indigo*, *Pine*, *Terracotta*, or *Plum*). Switching trackers smoothly transitions `--accent` across the active rail pip, focus ring, quick-capture glyph, and progress tracks—making each tracker feel like opening a distinct physical notebook while keeping 92% of the UI calm monochrome.
3. **Physical-Digital Tactile Micro-Details:**
   - **Perforated Stamp-Ticket HUD:** Logging a physical item pops a compact desk-ticket HUD with a dashed tear-line, crisp `38px` monospace Control Code (`D1-049`) landing with a tactile stamp-settle animation, and a live 4-second countdown bar (pauses on hover).
   - **SLA Runway Burn Bar & Frozen Hatch:** SLA pills include a razor-thin `2px` bottom runway indicator; paused clocks display a subtle diagonal-hatch pattern (`repeating-linear-gradient(-45deg, ...)`) with a dashed border so "frozen time" is unmistakable in 100ms.
   - **Calm Breach Wash & Focus Ring (Zero Left Stripes):** Breached active rows use a subtle crimson surface wash plus `SlaPill`; keyboard-focused rows (`J`/`K`) use hover background plus an inset `1px` `--border-strong` ring. Avoid left-edge `2.5px` accent bars and decorative dots; use semantic SVG `StatusIcon` glyphs (`backlog`, `active`, `paused`, `done`) and crisp `WorkspaceIcon` line icons instead.
   - **Integrated Frameless Window Chrome:** The main desktop window uses a `36px` canvas-blended `WindowTitlebar` (`decorations: false`, `shadow: true`) with draggable regions and flush top-right window controls (`—`, `□`/restore, `×`). Window size and maximized state persist across launches, while position always centers dynamically on the active monitor's work area.
   - **Single-Workspace Purpose Navigation:** New users see a single tailored workspace with trait-derived sidebar pages (*Today's Briefing*, *All [Records/Tasks/Entries]*, *Board*, *Deadlines*, *Codes & Print*, *Completed*) and a serene full-screen 1-by-1 First-Run Setup. Multi-workspace switching appears only after the user adds a second workspace in *Settings → General*.
   - **Centered New Item Modal:** Creation uses a far-right primary Topbar `+ New [Item]` button (and `N` shortcut) opening a centered `540px` `NewItemModal` with live `@3d`/`@5pts`/`@high` parsing, optional context note, trait-adaptive controls, and a *Create another* toggle.
   - **Calm Settings Placement:** Working Calendar, Theme, Row Density, and Font Size live inside *Settings* rather than cluttering the Topbar.
   - **Custom Scrollbars, Sliders & Toasts:** Thin warm archival scrollbars and themed range sliders adapt to Light/Dark mode. `UndoToast` auto-hides after 5s (pausing on hover) with a countdown hairline while keeping `Ctrl+Z` active.
4. **Compact, High-Signal Density:** Data owns **>84%** of the viewport. Table rows are `38px` tall (`44px` in Airy density toggle); zero hero banners or marketing fluff inside the app shell.
5. **Choreographed, Purposeful Motion:** GPU-composited (`transform`, `opacity`, SVG `stroke-dashoffset`) physics—including a spring-gliding sidebar indicator, animated checkmark stroke-draw, smooth segmented switcher, centered dialog rise-and-scale, and `<16ms` optimistic feedback.
6. **Calm Human Copy:** Default everyday chrome reads *"Saved on this device"* (never raw `SQLite`, `WAL`, or `FTS5` jargon). Technical storage details live inside *Settings → Trash & Maintenance → Advanced Storage Info*.

---

## 2. Color System, Per-Tracker Ink Accents & Z-Index Scale (Tailwind v4)

All tokens live in `src/styles/tokens.css`. Light/Dark themes toggle via `[data-theme="dark"]`, and per-tracker ink accents swap via `[data-ink="prussian" | "indigo" | "pine" | "terracotta" | "plum"]`.

```css
@import "tailwindcss";

@theme {
  --font-sans: "Instrument Sans", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "JetBrains Mono", "SF Mono", ui-monospace, SFMono-Regular, monospace;

  --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-snappy: cubic-bezier(0.2, 0, 0, 1);
  --ease-spring: cubic-bezier(0.32, 1.28, 0.64, 1);
}

:root {
  /* Light Mode — Warm Archival Vellum & Carbon Ink */
  --bg-canvas: #f1efe9;          /* Recessed desk frame, sidebar rail */
  --bg-surface: #ffffff;         /* Primary ledger workspace, cards */
  --bg-subtle: #f8f7f3;          /* Table header, recessed inputs, tracks */
  --bg-elevated: #ffffff;        /* Popovers, inspector, modals, HUD */
  --bg-hover: #f4f2ec;           /* Row hover, ghost button hover */
  --bg-active: #eae6dd;          /* Pressed tactile state */

  /* Warm Hairline Borders & Specular Highlights */
  --border-subtle: #ece9e1;      /* Row dividers, internal splits */
  --border-default: #dfdbd1;     /* Controls, cards, inset workspace frame */
  --border-strong: #c6c0b4;      /* Hover borders, active outlines */
  --highlight-inner: inset 0 1px 0 rgba(255, 255, 255, 0.9);

  /* Ink Hierarchy (WCAG AA+ >= 4.5:1 on primary & secondary) */
  --ink-primary: #181715;        /* Deep carbon ink */
  --ink-secondary: #57534c;      /* Warm graphite */
  --ink-tertiary: #878176;       /* Muted pencil metadata */
  --ink-inverse: #ffffff;

  /* Default Ink Accent (Prussian Stamp Blue — overridden per tracker) */
  --accent: #244cc8;
  --accent-hover: #1c3da6;
  --accent-soft: rgba(36, 76, 200, 0.09);
  --accent-ring: rgba(36, 76, 200, 0.22);

  /* Semantic SLA Tokens (Strictly reserved for SLA status — never decorative) */
  --sla-ok-fg: #0e7449;
  --sla-ok-bg: #e8f7f0;
  --sla-ok-border: #bce6d2;

  --sla-warn-fg: #9f5407;
  --sla-warn-bg: #fef4e6;
  --sla-warn-border: #f5d6a3;

  --sla-breach-fg: #c62430;
  --sla-breach-bg: #fdecef;
  --sla-breach-border: #f6c2c8;

  --sla-paused-fg: #57534c;
  --sla-paused-bg: #f1efe9;
  --sla-paused-border: #d4cfc3;

  /* Density */
  --row-height: 38px;

  /* Warm Ambient + Crisp Contact Shadows */
  --shadow-frame: 0 1px 3px rgba(24, 23, 21, 0.06), 0 0 0 1px rgba(24, 23, 21, 0.03);
  --shadow-xs: 0 1px 2px rgba(24, 23, 21, 0.05);
  --shadow-sm: 0 4px 10px -2px rgba(24, 23, 21, 0.08), 0 1px 2px rgba(24, 23, 21, 0.04);
  --shadow-popover: 0 14px 34px -6px rgba(24, 23, 21, 0.14), 0 2px 6px rgba(24, 23, 21, 0.06);
  --shadow-lg: 0 24px 52px -10px rgba(24, 23, 21, 0.22), 0 4px 14px rgba(24, 23, 21, 0.08);
  --backdrop: rgba(24, 23, 21, 0.34);

  /* Strict Z-Index Scale */
  --z-sticky: 10;
  --z-popover: 25;
  --z-bulk: 30;
  --z-inspector: 40;
  --z-toast: 48;
  --z-hud: 52;
  --z-modal: 60;
}

[data-density="airy"] { --row-height: 44px; }

/* Curated Per-Tracker Ink Accents (Light) */
[data-ink="prussian"]   { --accent: #244cc8; --accent-hover: #1c3da6; --accent-soft: rgba(36, 76, 200, 0.09);  --accent-ring: rgba(36, 76, 200, 0.22); }
[data-ink="indigo"]     { --accent: #5d3fd3; --accent-hover: #4a2fb8; --accent-soft: rgba(93, 63, 211, 0.09);  --accent-ring: rgba(93, 63, 211, 0.22); }
[data-ink="pine"]       { --accent: #187556; --accent-hover: #125c44; --accent-soft: rgba(24, 117, 86, 0.09);  --accent-ring: rgba(24, 117, 86, 0.22); }
[data-ink="terracotta"] { --accent: #c84b26; --accent-hover: #a63b1c; --accent-soft: rgba(200, 75, 38, 0.095); --accent-ring: rgba(200, 75, 38, 0.22); }
[data-ink="plum"]       { --accent: #9b336b; --accent-hover: #7f2656; --accent-soft: rgba(155, 51, 107, 0.09); --accent-ring: rgba(155, 51, 107, 0.22); }

[data-theme="dark"] {
  /* Dark Mode — Warm Obsidian Studio & Chalk Ink */
  --bg-canvas: #0f0f0e;
  --bg-surface: #161614;
  --bg-subtle: #1c1b19;
  --bg-elevated: #201f1d;
  --bg-hover: #252421;
  --bg-active: #2e2c28;

  --border-subtle: #252420;
  --border-default: #312f2a;
  --border-strong: #46433c;
  --highlight-inner: inset 0 1px 0 rgba(255, 255, 255, 0.05);

  --ink-primary: #f2f0eb;
  --ink-secondary: #a7a196;
  --ink-tertiary: #757067;
  --ink-inverse: #141311;

  --sla-ok-fg: #4ade80;
  --sla-ok-bg: rgba(34, 197, 94, 0.13);
  --sla-ok-border: rgba(34, 197, 94, 0.26);

  --sla-warn-fg: #fbbf24;
  --sla-warn-bg: rgba(245, 158, 11, 0.14);
  --sla-warn-border: rgba(245, 158, 11, 0.28);

  --sla-breach-fg: #fb7185;
  --sla-breach-bg: rgba(244, 63, 94, 0.15);
  --sla-breach-border: rgba(244, 63, 94, 0.30);

  --sla-paused-fg: #a7a196;
  --sla-paused-bg: rgba(167, 161, 150, 0.11);
  --sla-paused-border: rgba(167, 161, 150, 0.24);

  --shadow-frame: 0 1px 3px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.03);
  --shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.38);
  --shadow-sm: 0 4px 12px rgba(0, 0, 0, 0.44);
  --shadow-popover: 0 16px 38px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.06);
  --shadow-lg: 0 26px 58px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.07);
  --backdrop: rgba(0, 0, 0, 0.62);
}

/* Curated Per-Tracker Ink Accents (Dark) */
[data-theme="dark"][data-ink="prussian"]   { --accent: #6c8eff; --accent-hover: #8ba6ff; --accent-soft: rgba(108, 142, 255, 0.15); --accent-ring: rgba(108, 142, 255, 0.30); }
[data-theme="dark"][data-ink="indigo"]     { --accent: #9a82ff; --accent-hover: #b29fff; --accent-soft: rgba(154, 130, 255, 0.16); --accent-ring: rgba(154, 130, 255, 0.30); }
[data-theme="dark"][data-ink="pine"]       { --accent: #3ecf9a; --accent-hover: #5ddab0; --accent-soft: rgba(62, 207, 154, 0.15);  --accent-ring: rgba(62, 207, 154, 0.28); }
[data-theme="dark"][data-ink="terracotta"] { --accent: #f27a54; --accent-hover: #f59575; --accent-soft: rgba(242, 122, 84, 0.16);  --accent-ring: rgba(242, 122, 84, 0.30); }
[data-theme="dark"][data-ink="plum"]       { --accent: #e879b4; --accent-hover: #ef95c5; --accent-soft: rgba(232, 121, 180, 0.15); --accent-ring: rgba(232, 121, 180, 0.30); }
```

---

## 3. Typography & Numeric Discipline

**`Instrument Sans`** (variable weights 400–700) and **`JetBrains Mono`** (variable weights 100–800) are vendored directly in `src/assets/fonts/` and loaded via `src/styles/fonts.css`—zero external font or icon CDNs. Use inline SVGs for all icons.

| Role | Font | Size / Line-Height | Weight | Tracking | Formatting Rules |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Workspace Title** | `Instrument Sans` | `15px` / `20px` | `600` | `-0.022em` | Single line, ellipsis |
| **Dialog / Inspector Title** | `Instrument Sans` | `14px`–`16.5px` / `21px` | `600` | `-0.022em` | Crisp hierarchy |
| **Section / Table Header** | `Instrument Sans` | `10.5px` / `16px` | `600` | `+0.055em` | Uppercase, `--ink-tertiary` |
| **Primary Row Title** | `Instrument Sans` | `13px` / `18px` | `500` | `-0.008em` | `--ink-primary`, single-line ellipsis |
| **Secondary Metadata / Context Note** | `Instrument Sans` | `12px` / `18px` | `400` | `0` | `--ink-secondary` |
| **Control Code / ID** | `JetBrains Mono` | `11.5px` / `16px` | `500` | `0` | `tabular-nums`, muted ink |
| **SLA Timer / Points / Counts** | `JetBrains Mono` | `11px` / `16px` | `500` | `-0.01em` | **Mandatory `tabular-nums`** |
| **Stamp-Ticket HUD Code** | `JetBrains Mono` | `38px` / `40px` | `700` | `+0.04em` | Instant paper-scribble legibility |
| **Keycap (`Ctrl+K`, `J/K`)** | `JetBrains Mono` | `10px` / `13px` | `500` | `0` | `1px` border, `4px` radius |

**Human-Facing Timestamp Format:** Format all visible dates/times (UI, reports, claim stubs) as `MMM D, YYYY h:mm A` (e.g., `Dec 27, 2026 9:15 PM`). Keep database columns and sorting/filtering values as native ISO-8601 strings or epoch ms.

---

## 4. Layout Geometry & Inset Ledger Framing

Use standard **native OS titlebar** (`decorations: true`) for reliable Windows Snap, multi-monitor DPI scaling, and accessibility. Inside the window:

```text
┌────────────────┬──────────────────────────────────────────────────────────┐
│ Warm Desk      │ ┌──────────────────────────────────────────────────────┐ │
│ Sidebar Rail   │ │ Topbar (46px): Ink Pip + Title | Clock* | Operator*  │ │
│ (236px)        │ │                Traits | [Table|Kanban] | Density | ☾ │ │
│                │ ├──────────────────────────────────────────────────────┤ │
│ Folio          │ │ Quick Capture Bar (36px inside 9px 14px wrap)        │ │
│ [Ctrl+K Jump]  │ │ "+ Add... @3d @5pts" + quiet 1-click helper pills    │ │
│                │ ├──────────────────────────────────────────────────────┤ │
│ Today's Brief. │ │ Filter Strip (38px): Pills + Search ("/") | Rollups  │ │
│                │ ├──────────────────────────────────────────────────────┤ │
│ TRACKERS   [+] │ │ Today's Briefing OR Virtualized Table (38px/44px)    │ │
│ ▐ Doc SLA    6 │ │ OR Kanban Board (274px cols, drag-and-drop)          │ │
│   Sprint     5 │ │   • 34px-step spring-gliding sidebar rail highlight  │ │
│   Mail Log   4 │ │   • 31px sticky table headers                        │ │
│                │ │   • Multi-select reveals inverted Bulk Action Bar    │ │
│ Active Traits  │ ├──────────────────────────────────────────────────────┤ │
│ [Settings]     │ │ Keybind Status Footer (26px): J/K · ↵ · X · N · ⌘Z  │ │
│ [Saved locally]│ └──────────────────────────────────────────────────────┘ │
└────────────────┴──────────────────────────────────────────────────────────┘
                                        [Slide-Over Inspector: 432px →]
```

**Narrow Viewport (`< 860px`):** Sidebar collapses into an off-canvas drawer (`translateX(-100%) → 0`). Workspace runs flush (`0px` outer margin, `0px` radius). A `48px` circular accent FAB appears bottom-right for Quick Capture.

---

## 5. Overlay & Modal Taxonomy

Select the exact overlay container based on user intent:

| Surface Pattern | Positioning & Geometry | Mandatory Use | Do NOT Use For |
| :--- | :--- | :--- | :--- |
| **1. Centered Middle Modal** | True vertical & horizontal center. Width `468px–520px` (`max-width: 92vw`), `max-height: 86vh`, `12px` radius, `1px` border + `--shadow-lg`, `backdrop-filter: blur(4px)`. 3-part **Header / Scrollable Body / Sticky Footer**. | • First-Run Setup Card<br>• + New Tracker Blueprint Picker<br>• Tracker Settings (incl. safe status deletion remap)<br>• App Settings<br>• Working Calendar & Holiday SLA Config<br>• Read-Only HTML Report Export<br>• Claim Stub / A4 Print Preview dialog | Quick single-field edits, row inspection, or dynamic search palettes. |
| **2. Top-Third Command Modal** | Horizontally centered at `padding-top: 12vh`, width `530px`. | • **`Ctrl+K` / `⌘K` Command Palette & Quick Jump** (top-anchoring prevents vertical jumps as result count changes). | Creation forms, settings, confirmations. |
| **3. Slide-Over Right Inspector** | Fixed right inset (`top: 6px; right: 6px; bottom: 6px`), `432px` wide, `10px` radius, light scrim (`rgba(24,23,21,0.16)`). | • Item Detail View, 1-line *Where I Left Off* note, Custom Fields, Sub-items, QR Sticker card + Claim Stub trigger, Chain of Custody timeline. | Blocking confirmations or multi-step setup. |
| **4. Anchored Popover** | Beside trigger button (`min-width: 206px`), `9px` radius, `--shadow-popover`. | • Inline Status Picker<br>• Live Trait Toggles<br>• Active Operator Switcher<br>• Local Storage Quick Menu | Multi-field forms or file previews. |
| **5. Bottom Floating HUD / Dock** | Fixed bottom-center (`bottom: 20px–22px`), non-blocking (no backdrop). | • 4-Second Perforated Stamp-Ticket HUD (`min-width: 344px`)<br>• Inverted Multi-Select Bulk Action Bar (`40px` tall)<br>• Global `Ctrl+Z` Undo Toast (bottom-right, `36px` tall) | Complex input inside ephemeral HUDs. |

### Middle Modal Anatomy Standard
1. **Header (`min-height: 48px`):** `14px` title + optional `11.5px` subtitle on left; `28px` square `✕` close button on right; `1px solid var(--border-subtle)` bottom divider.
2. **Body (`padding: 16px`):** Scannable controls with `14px` vertical rhythm; `overflow-y: auto` when exceeding available height.
3. **Footer (`min-height: 52px`):** `background: var(--bg-subtle)`, `1px solid var(--border-subtle)` top divider. Optional muted monospace hint left; Cancel (`.ctrl-btn`) + Primary/Danger button right.

---

## 6. Trait-Adaptive UI Matrix

Disabled traits MUST be **absent from the DOM**—never rendered as grayed-out placeholders.

| Trait | Rendered When Enabled | Removed When Disabled |
| :--- | :--- | :--- |
| **Pipeline** | Interactive Status Pill + anchored Status Popover, **Kanban** view toggle (drag-and-drop), stage advance in Bulk Bar | Hide Kanban toggle (force Table), hide Status column (pure Logbook mode) |
| **Timekeeper (SLA)** | SLA Runway Pill (`2px` burn bar + diagonal hatch when paused), `2.5px` left urgency rule on breached rows, clickable **Working Hours Pill** (opens Calendar/Holiday Middle Modal), **Pause/Resume Clock** in Inspector, `@3d`/`@7d`/`@20d`/`@yesterday` chips + 1-click pills | Hide SLA column, hide Working-Hours pill, hide Pause Clock & urgency counters |
| **Physical Bridge** | Monospace Control Code (`D1-044`), **Perforated Stamp-Ticket HUD** on creation, Inspector **QR Sticker Card** + **Print Claim Stub** button, Bulk Bar **Print QR Labels (A4)** | Hide Stamp HUD, hide QR Card, hide print sticker actions |
| **Hierarchy** | Progress ring + count badge (`2/3`) on rows/cards, interactive **Sub-items Checklist** in Inspector | Hide sub-item progress badges and checklist section |
| **Metrics / Rollup** | Numeric badge (`5 pts`), `@5pts` chip + 1-click pills, live completed/total rollup in Filter Strip | Hide numeric column and rollup summary |

*(Live Camera QR Scanning and Photo Attachments are deferred to v1.1; do not render stub buttons for them in v1.0.)*

---

## 7. New v1.0 Surface Contracts

1. **First-Run Setup Card:** Single Centered Middle Modal (`520px`). Calm heading (*"Folio — 100% Private. Your records stay on this device."*), 2×2 multi-select profile cards, vault path readout with *Change Folder...*, optional operator name input, Light/Dark toggle, *Include a few sample items* checkbox (**unchecked** by default), and *Start Using Folio* button.
2. **Today's Briefing Home View:** Default landing view and top sidebar item above `TRACKERS`. Cross-tracker filter chips at top; 4 clean grouped sections (**Overdue / Breached** in `--sla-breach-fg`, **Due Today / Expiring Soon** in `--sla-warn-fg`, **In Progress / Active** showing muted 1-line *Where I Left Off* breadcrumb beneath each title, **Paused / Waiting** in `--sla-paused-fg`), plus collapsible **Recently Completed**. Clicking any row opens the 432px Inspector in place. Calm zero-guilt empty state when clear.
3. **1-Line "Where I Left Off" Note:** Single-line recessed input inside the Inspector directly below the title/status row. Saves on `Enter` or blur and appends a `context_updated` event.
4. **Quick Capture Helper Pills:** Quiet optional pills (`3d` / `7d` / `20d` when `sla` ON; `1` / `3` / `5 pts` when `metrics` ON) shown beside/below the focused capture bar so everyday users never need to memorize `@token` syntax. Default SLA tier renders as a removable chip.
5. **Global Quick-Capture Window (`Alt+Shift+Space`):** Compact `520px`-wide frameless floating Tauri window (`capture`). Matches Quick Capture bar styling (`--bg-elevated`, `--shadow-lg`, `10px` radius, ink pip, compact tracker dropdown, parsed token chips, `Enter` to save & hide, `Esc` to dismiss). When Local Lock is active, prompts to unlock instead of accepting blind writes.
6. **Active Operator Switcher:** Compact topbar pill (`Operator: Maria S. ▾`) rendered only when `show_operator_switcher` is true. Anchored popover switches active operator or adds/removes names.
7. **Optional Local Lock Screen:** Full-window overlay with `backdrop-filter: blur(10px)` and centered card (`380px`). Clearly labeled as a casual screen lock (not full disk encryption). Unlocks via PIN/passphrase verified in Rust.
8. **`@media print` Templates (`src/styles/print.css`):**
   - **Claim Stub / Release Slip:** Mode selector for `58mm` thermal roll, `80mm` thermal roll, or standard paper. Crisp high-contrast black-on-white monochrome output: Control Code (`tabular-nums`), SVG QR code, Item Title, Received (`MMM D, YYYY h:mm A`), and Projected Release Date (`MMM D, YYYY h:mm A`).
   - **Batch A4 QR Sticker Sheet:** Clean multi-column grid with dashed cut borders, QR code, bold Control Code, and truncated title.

---

## 8. Motion & Animation Choreography

Animate **only** `transform`, `opacity`, and SVG `stroke-dashoffset`.

| Interaction | Duration | Easing | Specification |
| :--- | :--- | :--- | :--- |
| **Hover / Press / Focus Ring** | `110ms` | `--ease-snappy` | Tactile `:active` compression `scale(0.97)` |
| **Sidebar Nav Glider** | `230ms` | `--ease-out-expo` | Vertical `translateY(idx * 34px)` + ink accent fade (`240ms`) |
| **Checkbox SVG Draw** | `180ms` | `--ease-out-expo` | `stroke-dashoffset: 24 → 0` + subtle `scale(1.05)` pop |
| **Segmented View Indicator** | `220ms` | `--ease-out-expo` | Horizontal `translateX(100%)` pill glide |
| **View / Row Stagger** | `200ms` | `--ease-out-expo` | First 8 rows settle `translateY(5px) → 0` (`14ms` stagger); columns `28ms` |
| **Optimistic Row Insert** | `640ms` | `--ease-out-expo` | Slides `translateY(-6px) → 0`, fades in, soft `--accent-soft` highlight decay |
| **Centered Middle Modal** | `200ms` | `--ease-out-expo` | Backdrop fades (`160ms`); dialog `scale(0.95) translateY(8px)` → `scale(1) translateY(0)` |
| **Top Command Palette (`Ctrl+K`)** | `165ms` | `--ease-out-expo` | `scale(0.97) translateY(-6px)` → `scale(1) translateY(0)` |
| **Stamp-Ticket HUD** | `260ms` | `--ease-spring` | Ticket lifts `translateY(20px) scale(0.94)` → `0 / 1`; code punches `scale(1.1) → 1`; 4s countdown bar |
| **Anchored Popovers** | `145ms` | `--ease-out-expo` | `scale(0.96) translateY(-4px)` → `scale(1) translateY(0)` |
| **Slide-Over Inspector** | `240ms` | `--ease-out-expo` | `translateX(calc(100% + 16px))` → `translateX(0)` |

### Mandatory Reduced-Motion Guard
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## 9. Visual Guardrails

1. Stick to the Warm Archival Vellum / Obsidian Studio tokens and curated per-tracker ink accents (zero generic SaaS neon gradients, glowing orbs, or hero banners inside the shell).
2. Center all forms, settings, configurations, exports, and destructive/migration confirmations inside Middle Modals; reserve top-third alignment strictly for `Ctrl+K`.
3. Enforce `tabular-nums` on every ID, control code, timer, date, count, and story point.
4. Resolve all domain labels ("Document Stage", "Issue Status", "Applicant / Desk", code prefix) dynamically via `tracker.vocabulary`.
5. Keep animations strictly on `transform`, `opacity`, and SVG `stroke-dashoffset`.
