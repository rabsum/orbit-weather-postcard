# Anti-AI-Slop UI & Visual Craft Guide

This guide applies to every `github-pages-app` and `github-pages-game` project. Treat it as acceptance
criteria for visual quality, not optional decoration. The goal: a page that looks intentionally designed by a
skilled frontend designer, never like a generic template.

## 1. Rich visual media (required)

- **Custom SVG illustrations**: draw original inline SVGs (icons, spot illustrations, backgrounds, patterns,
  logos). No emoji-as-icons, no stock clip-art look, no generic "three rounded cards with an icon on top".
- **Canvas / WebGL scenes**: use 2D Canvas for games, generative backgrounds, data art and particles.
  For 3D, use WebGL directly or Three.js when it genuinely adds depth (hero scenes, product viewers, games).
- **Motion**: use purposeful animation and micro-interactions. GSAP (with ScrollTrigger where useful) is the
  preferred motion library for timelines, scroll-driven reveals, staggered entrances and hover/press feedback.
  Keep motion fast (150-400 ms for UI feedback), eased, and respect `prefers-reduced-motion`.
- **Demo / media assets (optional hooks)**: for promo videos, animated explainers or launch clips, projects may
  reference Remotion (programmatic React video) and the media toolkit at https://github.com/shinyobjectz/raea.
  Generated media belongs under `assets/` and must be optimised (compressed, lazy-loaded, poster frames).
- Every page should have at least one memorable visual element (illustration, canvas scene, animated diagram).

## 2. Typography

- Choose a distinctive, intentional type pairing (e.g. an expressive display face + a readable text face, or a
  characterful mono for a technical tool). Load via `@font-face` with self-hosted files, or use well-chosen
  non-default stacks.
- **Do not** default to Inter, Roboto, or plain `system-ui` boilerplate for everything.
- Build a clear type scale (e.g. 1.25 ratio), control line length (55-80 characters), line-height and tracking.
  Use fluid sizing with `clamp()` for headings.

## 3. Colour

- Create a cohesive, non-generic palette with a point of view: a dominant tone, a supporting neutral range and
  one or two deliberate accents. Define it as CSS custom properties.
- **Banned**: generic purple-to-blue "AI" gradients, rainbow gradients on text, default Tailwind indigo/violet
  combos, sterile grey-on-white SaaS palettes with no accent.
- Support dark or light deliberately (or both via `prefers-color-scheme`), not by accident.
- Accessible contrast: WCAG AA minimum (4.5:1 for body text, 3:1 for large text and UI components). Never rely
  on colour alone to convey state.

## 4. Layout and hierarchy

- Strong visual hierarchy: one clear focal point per screen, obvious primary action, deliberate whitespace.
- Prefer asymmetric, editorial, tactile or game-like layouts over centred "hero + three feature cards" grids.
- **Banned**: sterile SaaS card grids, identical cards repeated with icon + title + two lines, cookie-cutter
  landing pages.
- Use grids intentionally (CSS Grid), overlap, scale contrast and rhythm to create interest.
- Games: polished HUD, readable score/state, clear menus, satisfying feedback on input.

## 5. Responsive polish

- Mobile-first; test at 360px, 768px, 1280px widths. No horizontal scroll, tap targets >= 44px.
- Touch controls for games; keyboard support for utilities.
- Avoid layout shift; size media explicitly.

## 6. Interaction and accessibility

- Visible `:focus-visible` styles, semantic HTML, labels for inputs, ARIA only where needed.
- Hover, active, disabled, loading, empty and error states are all designed.
- Honour `prefers-reduced-motion` and `prefers-contrast` where practical.

## 7. Performance and delivery

- Static only: must work on GitHub Pages with no backend. Prefer zero or vendored dependencies; if a library
  (GSAP, Three.js) is used, vendor it under `assets/vendor/` or pin a CDN version with integrity.
- Keep first load light; lazy-load heavy scenes; pause canvas/WebGL loops when the tab is hidden.

## 8. Pre-ship checklist

- [ ] Distinctive typography (not default Inter/system boilerplate)
- [ ] Cohesive custom palette (no purple-blue AI gradients, no sterile card grids)
- [ ] At least one custom SVG illustration or Canvas/WebGL scene
- [ ] Purposeful motion/micro-interactions, reduced-motion respected
- [ ] Clear hierarchy, intentional non-generic layout
- [ ] Responsive at mobile/tablet/desktop, touch + keyboard where relevant
- [ ] AA contrast, visible focus, semantic markup
