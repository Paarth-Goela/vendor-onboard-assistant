---
name: "Vendor Onboarding"
description: "An architectural, high-craft operational workspace for verifying vendor paperwork, reviewing automated checks, and making auditable approval decisions."
---

## Overview

Vendor Onboarding is built for clarity under scrutiny, inspired by modern AI-employee and financial-operations platforms like Zamp AI. Reviewers need to scan open cases, inspect what the assistant verified, and act without second-guessing; vendors need a straightforward form and clear requests. The aesthetic is **Architectural / Editorial Ops**: a slim left navigation rail, warm architectural paper (`#FAF9F7`), crisp `1px` hairline-divided white surfaces (`#FFFFFF`), tight typographic hierarchy in **Inter** and **JetBrains Mono**, and obsidian ink (`#111111`) for primary actions.

Visual noise is kept to a minimum. Status colors—green, amber, and red—are reserved strictly for check results and decision states, never used decoratively, and always paired with a clear word label so color is never the sole indicator.

## Colors

The palette pairs obsidian ink primary (`#111111`) and semantic check colors with crisp neutral ink (`#111111`), warm architectural paper surfaces (`#FAF9F7` / `#F4F3F0`), and hairline borders (`#E6E5E0`).

- **Primary (`#111111`):** Obsidian ink reserved for the primary CTA ("Start a case") and active focus states.
- **Canvas & Surfaces (`#FAF9F7` / `#FFFFFF`):** Warm architectural paper canvas (`surface`) with pure white workspaces (`surface-container-lowest`) and crisp `1px` hairlines (`outline-variant`).
- **Semantic Status Colors (Check Results Only):**
  - **Success (`#16794F`):** Used for passed checks (`pass`) and approved states, paired with deep forest (`#0E5335`) on soft mint tints (`#ECF7F1`).
  - **Warning (`#9A6316`):** Used for amber checks (`ask`) where the vendor can fix an issue, paired with deep ochre (`#69410A`) on warm cream tints (`#FDF4E7`).
  - **Danger (`#B9382C`):** Used for red flags (`person`) and rejections, paired with deep crimson (`#842118`) on soft rose tints (`#FDF0EE`).

```yaml
colors:
  primary: "#111111"
  on-primary: "#FFFFFF"
  primary-container: "#EFEFEA"
  on-primary-container: "#111111"
  primary-hover: "#2A2A28"
  surface: "#FAF9F7"
  on-surface: "#111111"
  on-surface-variant: "#64645F"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F4F3F0"
  surface-container: "#EAE9E4"
  outline: "#7A7974"
  outline-variant: "#E6E5E0"
  success: "#16794F"
  success-container: "#ECF7F1"
  on-success-container: "#0E5335"
  warning: "#9A6316"
  warning-container: "#FDF4E7"
  on-warning-container: "#69410A"
  danger: "#B9382C"
  danger-container: "#FDF0EE"
  on-danger-container: "#842118"
```

## Typography

A crisp two-family pairing built for dense operational ledgers. **Inter** handles all headings, table cells, navigation, and labels with tight tracking and `tabular-nums`; **JetBrains Mono** renders case codes (`V-3R7K4`), tax IDs, and account suffixes with unmistakable clarity.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.6px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The desktop workspace uses an **App-Shell Sidebar + Unified Ledger** layout: a fixed `240px` left navigation rail (`Vendors`, `Needs you`, `Waiting`, `Done`, `Test lab`) paired with a fluid main workspace (`max-w-6xl`) over the `#FAFAFA` canvas. Spacing follows a tight 4px/8px grid.

- **Component internal padding:** `10px` to `16px` for table rows, segmented summary cells, and compact controls; `20px` to `24px` for modals.
- **Section & group gaps:** `16px` to `24px` between the page header, segmented summary strip, and unified case ledger.
- **Mobile adaptation (375px):** Sidebar collapses into a clean top bar; the segmented summary strip wraps to a 2x2 grid; table rows stack metadata cleanly.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
```

## Elevation & Depth

Depth is conveyed strictly through **1px Hairline Borders** (`#E4E7EC` `outline-variant`) and subtle tonal surface shifts (`#FAFAFA` canvas vs `#FFFFFF` containers) rather than drop shadows. Only modal dialogs use a soft ambient scrim and shadow to separate from the workspace beneath.

## Shapes

Corners are tight and architectural (`4px`–`8px`), avoiding overly soft or bubbly card radii.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  full: 9999px
```

## Motion & Micro-interaction

Motion is understated and immediate. Interactive state transitions (row hover, tab switches, focus rings) settle in 100ms; modal dialogs enter smoothly in 180ms with deceleration easing. Nothing loops or animates purely for decoration.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 140ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is **plain-spoken, direct, and factual**. It avoids legalistic jargon and never uses alarmist words like "fraud", "scam", or "suspicious" in vendor-facing or summary copy.

- **Capitalisation:** Sentence case everywhere—headings, navigation items, buttons, status tags, and table headers.
- **Terminology:** Always use *case*, *vendor*, *trusted contact*, *papers*, and *checks*. Use *Needs you*, *Waiting for the vendor*, *On hold*, and *Done* for dashboard groups.
- **Action labels:** Clear verb phrases (*Start a case*, *Review*, *Open*, *Copy link*).
- **Status clarity:** Every status badge pairs a semantic color with an explicit word (*Red flag*, *Waiting on vendor*, *Ready to approve*, *Approved*, *Rejected*, *On hold*).
- **Numbers & codes:** Case codes (`V-3R7K4`) use monospace; counts and dates use `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
