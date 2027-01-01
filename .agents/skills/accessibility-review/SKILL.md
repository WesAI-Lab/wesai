---
name: accessibility-review
description: Review UI markup, styling, and interactive flows for practical accessibility issues using proven project patterns.
---

# Accessibility Review

Use this skill when building or reviewing user-facing interfaces, HTML, templates, or frontend components.

## Checklist & Best Practices

1. **Semantics & Landmarks:**
   - Use native landmarks (`<header>`, `<nav>`, `<main id="main" tabIndex={-1}>`, `<footer>`).
   - Provide a skip-navigation link (`<a href="#main" className="skip-link">Skip to main content</a>`).
   - Update `document.title` dynamically on view or route changes. Ensure generated documents or previews (HTML/SVG/print wrappers) declare `<html lang="en">` and a descriptive `<title>`.
   - Shift arbitrary Markdown or nested headings logically (avoid skipping levels; ensure page-level `<h1 className="sr-only">` exists if visual H1 is absent).

2. **Keyboard & Focus Management:**
   - Ensure interactive controls are reachable with `Tab`, operate with `Enter`/`Space`, maintain visible focus rings (`:focus-visible`), and avoid keyboard traps or global keydown handlers that override button focus.
   - Use dedicated focus-trap hooks for modals, dialogs, popovers, and mobile drawers (`useDialogFocus.ts` ensuring initial focus, `Tab`/`Shift+Tab` trapping, `Escape` to close, and focus restoration on close).
   - Implement roving `tabIndex`, arrow-key navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), and correct `role="tab"` / `role="tabpanel"` associations for tab lists and subviews.
   - Make custom interactive widgets (like resize separators or grid items) keyboard-operable with ARIA range attributes (`aria-valuenow`, `aria-valuemin`, `aria-valuemax`) or proper button semantics.

3. **Labels, Names & ARIA:**
   - Never rely on placeholders or generic wrapper divs for accessible names. Use `<label htmlFor="...">`, explicit `aria-label`, or `aria-describedby` linked to helper text/error counters.
   - Ensure icon-only buttons, clear-search buttons, and toggles have explicit `aria-label` attributes.
   - Use valid roles (`role="region"`, `role="group"`) on containers instead of placing `aria-label` on raw `<div>` or `<span>` elements. Use `.sr-only` utility classes for visual text supplements.
   - Ensure `aria-controls` IDs only reference elements currently mounted in the DOM.
   - Never nest interactive controls inside other interactive controls (e.g., clickable cards containing buttons). Use flat flex layouts with native `<button type="button">` elements.

4. **Images, Icons & SVGs:**
   - Give meaningful images descriptive `alt` text (e.g., descriptive AI generation previews or filenames).
   - Mark decorative icons, favicons, or helper SVGs as decorative with `alt=""`, `aria-hidden="true"`, and `focusable="false"`.
   - Ensure brand logos or standalone SVGs have proper `role="img"` and `aria-label`.

5. **Contrast, Motion & Zoom:**
   - Maintain readable text contrast, avoid relying on color alone for status, and respect `prefers-reduced-motion` for non-essential animations.
   - Confirm content remains usable at narrow viewports and enlarged text sizes without overlapping or clipping controls.

## Environment boundaries

- When a browser, screen reader, or automated accessibility runner is unavailable, perform a static code review against these patterns and clearly list what still needs manual verification (such as live screen-reader announcements or focus-trap runtime checks).
- Skip browser-based checks gracefully instead of inventing results.