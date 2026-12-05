# Interactive Bend website

The [website](../../website/README.md) presents Bend through an editable React workspace. Each tour chapter seeds the same [[website/src/workspace.ts#reducer|state machine]], so subsequent interactions are independent of the tour script.

Tabs own split trees and conversations; panes own navigation stacks. Local publications provide deterministic content for address lookup, tab-scoped sample replies, and video playback.

## Glass rendering

The web window refracts its known wallpaper without capturing page content. [[website/src/WindowLens.tsx#attachRefractedEdges]] paints only perimeter strips on visible geometry changes; tab switches, video frames, and idle time require no optical redraw.

Pane headers use live backdrop blur. Small control rims use a highlight and optional SVG displacement. Opaque chrome and reduced transparency skip the wallpaper sampler. [Cross-engine tests](../../website/compat/glass.spec.mjs) check rendering, sizing and fallbacks.

## Native visual references

[WebsiteReferenceTests.swift](../../Tests/BrowseTests/WebsiteReferenceTests.swift) captures the real browser window and its popup children on a controlled backing, renders isolated controls, and exports pane geometry. The shipping app has no capture hooks or web-specific layout modes.

[parity.spec.mjs](../../website/tests/parity.spec.mjs) compares isolated instances of the production web widgets with the native PNGs at double resolution. It checks dimensions, RGB error and foreground coverage; nested pane frames are compared exactly. [website.yml](../../.github/workflows/website.yml) refreshes the native side before testing changes.

[window-parity.spec.mjs](../../website/tests/window-parity.spec.mjs) operates the public tour at the native window size. The tests compare full frames and measure regional RGB error and contrast-edge agreement, so blank workspace pixels cannot hide a missing control. [parity-gallery.mjs](../../website/scripts/parity-gallery.mjs) publishes paired captures and amplified differences.
