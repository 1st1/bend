# Interactive Bend website

The [website](../../website/README.md) presents Bend through an editable React workspace. Each tour chapter seeds the same [[website/src/workspace.ts#reducer|state machine]], so subsequent interactions are independent of the tour script.

Tabs own split trees and conversations; panes own navigation stacks. Local publications provide deterministic content for address lookup, tab-scoped sample replies, and video playback.

## Sidebar tab dragging

[[website/src/tabTracking.ts#useTabTracking]] tracks the grabbed row independently of the native HTML drag ghost. It previews [[lat.md/architecture/sidebar#Sidebar tab reordering|native reorder and join placements]] before committing changes to the workspace.

The lifted row retains the grab offset and neighboring rows slide into preview slots. Hovering a join target reveals its panes; leaving the demo window shows a miniature layout. Releasing outside cancels the move in the single-window demo.

## Glass rendering

[[website/src/materials/windowGL.ts#createWindowGL]] refracts the known wallpaper at the window bevel and selected sidebar item. One GPU context shades bounded regions when their visible geometry changes.

The [optical shader](../../website/src/materials/window.frag) adds spectral dispersion and grazing-angle reflection inside the window's existing clip. Pane headers use live backdrop blur. Opaque chrome and reduced transparency skip GPU sampling. [Cross-engine tests](../../website/compat/glass.spec.mjs) exercise pixel output, context recovery and CSS fallback.

The active web-pane header blends a vertically displaced copy of the blurred page into its lower lip. [[website/tests/pane-lens.spec.mjs]] measures a scrolled diagonal rule against the same WKWebView source; engines without SVG backdrop displacement retain CSS glass.

## Workspace motion

[[website/src/Motion.tsx#SlidingPanel]] keeps closing panels mounted until their slide finishes. [[website/src/Motion.tsx#PaneMotion]] interpolates pane frames and masks inserted panes only for structural tree edits.

Tab switches and divider resizes do not animate pane layout. [[website/tests/motion.spec.mjs]] checks in-flight geometry, retained exits, and immediate layout with Reduce Motion.

## Native visual references

[WebsiteReferenceTests.swift](../../Tests/BrowseTests/WebsiteReferenceTests.swift) captures the real browser window and its popup children on a controlled backing, renders isolated controls, and exports pane geometry. The shipping app has no capture hooks or web-specific layout modes.

Workspace captures require the native app to be frontmost and the window or its popup to be key before and after sampling. [[website/scripts/native-references.py]] stages the run separately so an interrupted capture cannot replace the reference set.

[parity.spec.mjs](../../website/tests/parity.spec.mjs) compares production widgets with the native PNGs at double resolution. Both isolated widgets and full windows require identical RGBA pixels; nested pane frames are compared exactly. [[.github/workflows/website-swift-compat.yml]] runs the expensive comparisons only on explicit dispatch.

The native start page owns shortcut labels and key combinations. [[website/scripts/chrome-metrics.py]] exports them with the chrome dimensions so the web build can use both without requiring Swift.

[[website/swift-compat/timeline.json]] drives native and browser captures at matching pointer coordinates and hold times, including lifted rows, pane-edge joins, and a crowded sidebar at three scroll offsets. [[website/swift-compat/pixels.mjs]] compares RGBA pixels and attaches native, browser and difference images to the opt-in report. The ordinary browser suite does not load these references.
