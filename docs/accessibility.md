# Accessibility and mobile

Checked on 6 Dec 2026 with axe-core 4 (WCAG 2.0/2.1 A and AA rules) in Chrome, signed in as each role, on every page, at 1280 px and 390 px wide.

Result: 0 violations on all 20 page/size combinations, no horizontal scrolling at 390 px.

What was done: skip link, one `h1` per page, labelled fields with errors tied to the field, status shown in text as well as colour, visible focus ring, contrast checked palette, tables turn into stacked cards on small screens, touch targets at least 40 px.

Not covered by axe: screen reader reading order was not tested with a real screen reader. Do a manual pass with NVDA before launch.
