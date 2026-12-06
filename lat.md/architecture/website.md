# Interactive Bend website

The [website](../../website/README.md) presents Bend through an editable React workspace. Each tour chapter seeds the same [[website/src/workspace.ts#reducer|state machine]], so subsequent interactions are independent of the tour script.

Tabs own split trees and conversations; panes own navigation stacks. Local publications provide deterministic content for address lookup, tab-scoped sample replies, and video playback.

## Sidebar tab dragging

[[website/src/tabTracking.ts#useTabTracking]] tracks the grabbed row independently of the native HTML drag ghost. It previews [[lat.md/architecture/sidebar#Sidebar tab reordering|native reorder and join placements]] before committing changes to the workspace.

The lifted row retains the grab offset and neighboring rows slide into preview slots. Hovering a join target reveals its panes; leaving the demo window shows a miniature layout. Releasing outside cancels the move in the single-window demo.

[[website/src/paneTracking.ts#trackPane]] previews a pane as a centered sidebar row, inserts at row boundaries, and joins at row centers. [[website/src/PaneOverflow.tsx#PaneOverflow]] groups clipped panes and exposes the same separate-tabs recovery as [[lat.md/architecture/pane-layout#Layouts that do not fit]].

## Glass rendering

[[website/src/browser.css]] blurs the wallpaper behind the window and live content beneath web pane headers. Opaque chrome and reduced transparency use solid materials. [[website/compat/glass.spec.mjs]] exercises the CSS treatment across browsers.

[[website/src/ContextMenu.tsx#ContextMenu]] draws menu material separately from labels, keyboard shortcuts and permission submenus. [[website/tests/sidebar-chrome.spec.mjs]] compares backing transmission, the lifted favorite tile and the filled pin against Golden Gate captures.

## Workspace motion

[[website/src/Motion.tsx#SlidingPanel]] keeps closing panels mounted until their slide finishes. [[website/src/Motion.tsx#PaneMotion]] interpolates pane frames and masks inserted panes only for structural tree edits.

Tab switches and divider resizes do not animate pane layout. [[website/tests/motion.spec.mjs]] checks in-flight geometry, retained exits, and immediate layout with Reduce Motion.

## Native visual references

[WebsiteReferenceTests.swift](../../Tests/BrowseTests/WebsiteReferenceTests.swift) captures the real browser window and its popup children on a controlled backing, renders isolated controls, and exports pane geometry. The shipping app has no capture hooks or web-specific layout modes.

Workspace captures require the native app to be frontmost and the window or its popup to be key before and after sampling. [[website/scripts/native-references.py]] stages the run separately so an interrupted capture cannot replace the reference set.

[[website/tests/player-visual.spec.mjs]] compares the paused mini-player’s text and transport geometry against an active native window and checks the inline overlay’s sizing independently of the video frame.

[parity.spec.mjs](../../website/tests/parity.spec.mjs) compares production widgets with the native PNGs at double resolution. Both isolated widgets and full windows require identical RGBA pixels; nested pane frames are compared exactly. [[.github/workflows/website-swift-compat.yml]] runs the expensive comparisons only on explicit dispatch.

The native start page owns shortcut labels and key combinations. [[website/scripts/chrome-metrics.py]] exports them with the chrome dimensions so the web build can use both without requiring Swift.

[[website/swift-compat/timeline.json]] drives native and browser captures at matching pointer coordinates and hold times, including lifted rows, pane-edge joins, and a crowded sidebar at three scroll offsets. [[website/swift-compat/pixels.mjs]] compares RGBA pixels and attaches native, browser and difference images to the opt-in report. The ordinary browser suite does not load these references.
