---
name: accessibility-review
description: Review UI markup, styling, and interactive flows for practical accessibility issues.
---

# Accessibility Review

Use this skill when building or reviewing user-facing interfaces, HTML, templates, or frontend components.

## Checklist

1. **Semantics & headings:** Use native landmarks (`header`, `nav`, `main`, `footer`), proper button/link elements, and a logical heading hierarchy.
2. **Keyboard & focus:** Ensure interactive controls are reachable with `Tab`, operate with `Enter`/`Space`, keep visible `:focus-visible` outlines, and avoid keyboard traps.
3. **Labels & names:** Give every form control a label, icon-only controls an accessible name, and meaningful images useful `alt` text (empty `alt=""` for decorative images).
4. **Contrast & motion:** Maintain readable text contrast, avoid relying on color alone for status, and respect `prefers-reduced-motion` for non-essential animations.
5. **Responsive & zoom:** Confirm content remains usable at narrow viewports and enlarged text sizes without overlapping or clipping controls.

## Environment boundaries

- When a browser, screen reader, or automated accessibility runner is unavailable, perform a static code review only and clearly list what still needs manual verification.
- Skip browser-based checks gracefully instead of inventing results.
