---
version: alpha
name: Gams Gone Wild
description: A playful, sticker-like visual system for a small hiking group's Dolomites training app.
colors:
  primary: "#0B3C49"
  on-primary: "#FFFFFF"
  sunrise-pink: "#E4566D"
  sunrise-orange: "#E47A32"
  accent-pink: "#B92E4E"
  accent-orange: "#A94E17"
  trail-green: "#2F6B57"
  light:
    surface: "#FFF8F2"
    surface-container: "#FFFFFF"
    on-surface: "#17343B"
    on-surface-muted: "#3A5960"
    outline: "#5C6C70"
    focus: "#0B3C49"
  dark:
    surface: "#0C252D"
    surface-container: "#153A43"
    on-surface: "#F7EDE5"
    on-surface-muted: "#D1D8D6"
    outline: "#B8C6C5"
    focus: "#FFFFFF"
typography:
  display:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 40px
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: -0.02em
  headline:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 28px
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: -0.01em
  body:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: 13px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.02em
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
rounded:
  sm: 8px
  md: 16px
  lg: 24px
  full: 9999px
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 48px
    padding: 16px
  button-secondary:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.accent-pink}"
    rounded: "{rounded.full}"
    height: 48px
    padding: 16px
  button-tertiary:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.accent-orange}"
    rounded: "{rounded.full}"
    height: 44px
    padding: 12px
  card:
    backgroundColor: "{colors.light.surface-container}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.md}"
    padding: 24px
  input:
    backgroundColor: "{colors.light.surface-container}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.sm}"
    height: 48px
    padding: 12px
  sticker-badge:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    padding: 8px
---

# Gams Gone Wild design system

## Overview

The visual system should feel like a well-made trail sticker: optimistic, tactile, a little cheeky, and immediately useful. The emotional target is encouragement without pressure. Use bold outlines, friendly proportions, large controls, and small mountain or trail-marker details. Keep the visual system calm enough for health-related training data.

The app name is **Gams Gone Wild**. Astro is the mascot and message voice. The official Astro artwork is approved and delivered under DQ-1: twelve static transparent PNG poses in `public/astro/`, mapped to pose keys in DQ-1. The swappable Astro component (FR-12.7) renders them. Animated variants (GIF, WebP, APNG) are not used.

## Colors

The palette pairs a deep alpine blue-green with sunrise pink and orange. The deep color carries text, outlines, primary actions, and the logo's main silhouette. Pink and orange are expressive accents for stickers, progress highlights, and outlined illustrations; never rely on accent hue alone to convey status.

### Palette

| Token | Value | Use |
| --- | --- | --- |
| Primary alpine | `#0B3C49` | Main text, outlines, primary actions, logo silhouette |
| Dawn surface | `#FFF8F2` | Light-mode page background |
| Surface white | `#FFFFFF` | Light-mode cards and controls |
| Sunrise pink | `#E4566D` | Decorative sticker and illustration fill |
| Sunrise orange | `#E47A32` | Decorative trail and illustration fill |
| Accessible pink | `#B92E4E` | Accent text, secondary actions, graphic detail |
| Accessible orange | `#A94E17` | Accent text, tertiary actions, graphic detail |
| Trail green | `#2F6B57` | Supporting progress, trail, and mountain detail |
| Alpine dark surface | `#0C252D` | Dark-mode page background |
| Alpine dark container | `#153A43` | Dark-mode cards and controls |
| Dark-mode text | `#F7EDE5` | Primary dark-mode text |

Use the corresponding `light.*` and `dark.*` tokens for mode-specific text, muted text, outlines, and focus. Bright Sunrise pink and Sunrise orange are not normal text colors; use the Accessible pink, Accessible orange, and Trail green tokens whenever text or a high-salience UI control needs an accent.

Light mode uses the warm dawn surface. Dark mode uses the deep alpine surface and the same semantic roles with the light text values shown in the tokens. The accessibility targets below govern all new visual pairs.

Use a visible outline, label, icon, or pattern with every color-coded status. Focus is a 2 px solid ring using the mode's `focus` token with a 2 px gap; it must remain visible against the adjacent surface.

## Frontend targets

- **NFR-1.1** The system MUST use a phone-first layout that scales to desktop.
- **NFR-1.2** The system MUST keep main actions reachable with one thumb on a phone.
- **NFR-3.1** The system MUST provide good colour contrast in light and dark modes. Preserve WCAG 2.2 AA: at least 4.5:1 for normal text and 3:1 for large text, UI components, focus indicators, and essential graphical objects.
- **NFR-3.2** The system MUST provide touch targets of at least 44 pixels.
- **NFR-3.3** The system MUST support keyboard operation on desktop.
- **NFR-3.4** The system MUST provide text alternatives for Astro images.
- **NFR-3.5** The system MUST NOT convey information by colour alone.
- **NFR-3.6** The system MUST support light and dark modes.
- **NFR-3.7** The system MUST respect the system reduce-motion setting.

## Typography

Use the system sans stack so the interface remains fast, legible, and independent of external font assets. Display and headline styles are heavy and compact for the sticker-like voice; body text stays open and relaxed. Use sentence case everywhere. Keep to the defined weights and avoid decorative type that competes with Astro or the data.

## Layout

Use a phone-first fluid layout. Keep the Log action visually prominent in the bottom navigation. On larger screens, expand into generous columns without making cards dense. Use the spacing scale as the base rhythm; `md` is the default gap, `lg` separates related cards, and `xxl` is reserved for major page breaks.

Prefer clear containment: a small number of rounded cards, short sections, and one obvious next action. Charts, badges, and activity summaries should retain their labels and values when space narrows.

## Elevation & Depth

Depth comes primarily from warm/cool tonal layers and bold outlines, not soft floating shadows. Cards sit on the page surface with a deliberate 2 px outline in the mode's outline token. Use a short, low-opacity shadow only when a sheet, dialog, or primary action needs separation from adjacent content. Do not stack multiple shadow styles.

## Shapes

The shape language is rounded, sticker-like, and slightly chunky. Use `sm` for fields and compact controls, `md` for cards and sheets, and `full` for buttons, chips, badges, avatars, and the primary Log action. Outlines are confident and consistent; illustrated mountains and trail markers may use irregular vector contours, but interface geometry should stay orderly.

## Motion & Micro-interaction

Motion is light and playful: a saved activity may give a brief celebratory nudge, a badge may pop in once, and a sheet may enter with a short upward movement. Keep transitions on transform and opacity. Nothing loops for decoration, and no movement is required to understand progress, status, or errors. The reduced-motion target is NFR-3.7.

## Voice & Content Strategy

- **Tone of voice:** Warm, playful, and reassuring. Astro can be cheeky, but never shaming, medically authoritative, or alarmist.
- **Language:** Version-one language and future localization are specified by NFR-5.5 and NFR-5.6 in `_docs/REQUIREMENTS.md`.
- **Capitalization:** Sentence case for headings, buttons, form labels, navigation, and messages.
- **Terminology:** Use “member”, “Organizer”, “activity”, “cheer”, “goal”, “badge”, “motivation”, and “resource” consistently. Avoid “user”, “workout”, “streak”, and “leaderboard” unless the source requirements later adopt them.
- **Button and action labels:** Use concise verb phrases naming the outcome, such as “Log activity”, “Save activity”, “Send me a link”, “Give a cheer”, and “Export my data”. Avoid “Submit” and “OK”.
- **Empty, loading, and error states:** Explain what is missing or what failed, keep Astro friendly, and give one concrete next action. Product behavior is specified by the applicable requirements.
- **Numbers, dates, and units:** Use the source requirements' units: minutes, kilometres, metres, and 1–10 effort. Use `DD MMM YYYY` for human-facing dates unless the surrounding control needs a compact numeric date. Use one decimal place for kilometres and whole numbers for minutes, metres, and session counts.

## Components

Component patterns stay implementation-neutral:

- **Primary button:** Deep alpine fill, white label, full rounding, bold outline, minimum 48 px height. One primary action per view.
- **Secondary and tertiary buttons:** Warm surface with accent-pink or accent-orange label and matching outline. Use for alternate actions; do not make them compete with the primary action.
- **Cards:** Warm white or dark container, rounded medium corners, 2 px outline, generous internal padding. Use for goals, summaries, feed items, resources, and Astro moments.
- **Inputs and filters:** High-contrast label above the control, 48 px minimum height, visible focus ring, concise helper or error text below. Type chips are rounded and keep a text label alongside any icon.
- **Progress and charts:** Show value, unit, and a text label in addition to bars, color, or shape. Trend-hint behavior is specified by FR-4.11; the light, steady, and strong labels by FR-4.7.
- **Badges and stickers:** Use the deep base with a pink or orange accent detail and a short label. Keep the mark readable at small size; do not turn badges into tiny illustrations without text.
- **Astro moments:** Pair a pose with a short message and an accessible text alternative. Use the DQ-1 poses; the avatar picker offers emoji and Astro poses (FR-1.8).
- **Navigation:** Phone uses the source-defined bottom bar with Log as the emphasized centre action. Desktop uses the source-defined sidebar and prominent Log activity action.

## Do's and Don'ts

- Do make the next useful action obvious.
- Do use mountains, trail markers, and sticker outlines as small supporting details.
- Do keep one focal accent and preserve contrast in both modes.
- Do pair every chart color with a label, value, icon, or pattern.
- Do make encouragement specific and kind.
- Don't use gradients, neon effects, glass treatments, or dense dashboard decoration.
- Don't use accent colors for normal text unless the token pair meets the contrast rule.
- Don't make badges, progress, or comparison feel competitive or shaming.
- Don't imply that trend hints are medical advice.
- Don't invent Astro artwork, font assets, exact content, or workflow behavior that the source requirements do not provide.

## Open Questions

- **DQ-1 — Astro artwork: RESOLVED.** The project owner checked Salesforce's brand guidelines (Brand Central) and supplied twelve static transparent PNGs (1024 × 1024) in `public/astro/`. Pose key to file: `wave` → `astro-wave.png`, `cheer` → `astro-armsup.png`, `celebrate` → `astro-jumping.png`, `highfive` → `astro-high5.png`, `flex` → `astro-flexing.png`, `hike` → `astro-walking.png`, `think` → `astro-thinking.png`, `sleep` → `astro-napping.png`, `point` → `astro-pointing.png`, `oops` → `astro-tripped.png`, `summit` → `astro-flag.png`, `snack` → `astro-snack.png`. Pose keys are what message lines and the avatar setting store. The files are unoptimized (about 2 MB each); optimizing them before launch is recommended, not required.
- **DQ-3 — Content inputs:** see Requirements OQ-1 (**DEFERRED**). The quote set is resolved in FR-7.17.
- **DQ-4 — Badge and trend tuning:** launch values are FR-4.7 and FR-5.13. Post-launch tuning is **DEFERRED** under Requirements OQ-2.
- **DQ-5 — Group health privacy:** see FR-13.7. Status: **RESOLVED**.
