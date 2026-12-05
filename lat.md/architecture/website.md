# Interactive Bend website

The [website](../../website/README.md) presents Bend through an editable React workspace. Each tour chapter seeds the same [[website/src/workspace.ts#reducer|state machine]], so subsequent interactions are independent of the tour script.

Tabs own split trees and conversations; panes own navigation stacks. Local publications provide deterministic content for address lookup, tab-scoped sample replies, and video playback.

## Glass rendering

[[website/src/materials/windowGL.ts#createWindowGL]] refracts the known wallpaper at the window bevel and selected sidebar item. One GPU context shades bounded regions when their visible geometry changes.

The [optical shader](../../website/src/materials/window.frag) adds spectral dispersion and grazing-angle reflection inside the window's existing clip. Pane headers use live backdrop blur. Opaque chrome and reduced transparency skip GPU sampling. [Cross-engine tests](../../website/compat/glass.spec.mjs) exercise pixel output, context recovery and CSS fallback.

## Native visual references

[WebsiteReferenceTests.swift](../../Tests/BrowseTests/WebsiteReferenceTests.swift) captures the real browser window and its popup children on a controlled backing, renders isolated controls, and exports pane geometry. The shipping app has no capture hooks or web-specific layout modes.

Workspace captures require the native app to be frontmost and the window or its popup to be key before and after sampling. [[website/scripts/native-references.py]] stages the run separately so an interrupted capture cannot replace the reference set.

[parity.spec.mjs](../../website/tests/parity.spec.mjs) compares isolated instances of the production web widgets with the native PNGs at double resolution. It checks dimensions, RGB error and foreground coverage; nested pane frames are compared exactly. [website.yml](../../.github/workflows/website.yml) checks native geometry on Tahoe and compares the public demo against the recorded macOS 27 window captures.

[window-parity.spec.mjs](../../website/tests/window-parity.spec.mjs) operates the public tour at the native window size. The tests compare full frames and measure regional RGB error and contrast-edge agreement, so blank workspace pixels cannot hide a missing control. [parity-gallery.mjs](../../website/scripts/parity-gallery.mjs) publishes paired captures and amplified differences.
