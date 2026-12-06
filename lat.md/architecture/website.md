# Interactive Bend website

The [website](../../website/README.md) presents Bend through an editable React workspace. Each tour chapter seeds the same [[website/src/bend/workspace.ts#reducer|state machine]], so subsequent interactions are independent of the tour script.

Tabs own split trees and conversations; panes own navigation stacks. Local publications provide deterministic content for address lookup, tab-scoped sample replies, and video playback.

[[website/src/bend/Pages.tsx#PageContent]] loads live HTTP(S) sites in sandboxed iframes and offers a direct link when a site refuses framing. The demonstrations act on sample tabs inside the current window without moving it or taking over browser shortcuts.

## Ownership boundaries

[[website/src/playground/Playground.tsx#Playground]] composes the editable workspace with the desktop and its demonstrations. [layers.mjs](../../website/scripts/layers.mjs) checks dependency direction at build time and inventories source size by owner.

[[website/src/macos/MacWindow.tsx#MacWindow]] handles focus and movement; the app defines which regions are draggable. [[website/src/macos/ContextMenu.tsx#ContextMenu]] renders menu entries; [[website/src/bend/Menus.tsx#TabMenu]] defines tab actions. Neither primitive depends on the workspace model.

[[website/src/showcase/playback.ts#usePlayback]] owns timing and interruption. The playground scripts drive [[website/src/showcase/Cursor.tsx#animateCursor]] and [[website/src/showcase/Keycast.tsx#Keycast]] while invoking the same Bend actions and drop placement code used by direct interaction. The app never imports a demo.

## Sidebar tab dragging

[[website/src/bend/tabTracking.ts#useTabTracking]] tracks the grabbed row independently of the native HTML drag ghost. It previews [[lat.md/architecture/sidebar#Sidebar tab reordering|native reorder and join placements]] before committing changes to the workspace.

The lifted row retains the grab offset and neighboring rows slide into preview slots. Hovering a join target reveals its panes; leaving the demo window shows a miniature layout. Releasing outside cancels the move in the single-window demo.

Tabs, panes, favorites, dividers and window nudges share [[website/src/macos/drag.ts#followPointer|one pointer tracker]]. It coalesces moves per frame, delivers the release position before committing, and cancels on Escape or lost capture. Each gesture owns its preview and drop rules.

[[website/src/bend/paneTracking.ts#trackPane]] previews a pane as a centered sidebar row, inserts at row boundaries, and joins at row centers. [[website/src/bend/PaneOverflow.tsx#PaneOverflow]] groups clipped panes and exposes the same separate-tabs recovery as [[lat.md/architecture/pane-layout#Layouts that do not fit]].

## Glass rendering

[chrome.css](../../website/src/macos/chrome.css) defines the window glass; [browser.css](../../website/src/bend/browser.css) treats the live content beneath pane headers. Opaque chrome and reduced transparency use solid materials. [glass.spec.mjs](../../website/compat/glass.spec.mjs) exercises the treatment across browsers.

[[website/src/macos/ContextMenu.tsx#ContextMenu]] draws menu material separately from labels, keyboard shortcuts and permission submenus. [sidebar-chrome.spec.mjs](../../website/tests/sidebar-chrome.spec.mjs) compares backing transmission, the lifted favorite tile and the filled pin against Golden Gate captures.

## Workspace motion

[[website/src/bend/Motion.tsx#SlidingPanel]] keeps closing panels mounted until their slide finishes. [[website/src/bend/Motion.tsx#PaneMotion]] interpolates pane frames and masks inserted panes only for structural tree edits.

Tab switches and divider resizes do not animate pane layout. [motion.spec.mjs](../../website/tests/motion.spec.mjs) checks in-flight geometry, retained exits, and immediate layout with Reduce Motion.

## Shared pane geometry

[[website/src/bend/SplitTree.tsx#SplitTree]] measures its viewport and renders the frames from [[website/src/bend/generated/pane-layout.ts#paneGeometry]]. Automatic splits share space equally along their axis; dragging freezes the measured fractions, and Escape discards the preview.

[swift-layout.mjs](../../website/scripts/swift-layout.mjs) translates selected placement and resize declarations from BrowseCore, mapping split payloads onto web tree fields. [check-pane-size.mjs](../../website/scripts/check-pane-size.mjs) compares generated geometry and edits with [compiled Swift samples](../../Tests/BrowseCoreTests/WebsiteMinimumSizeTests.swift); the web build consumes the checked-in output.

## Native visual references

[WebsiteReferenceTests.swift](../../Tests/BrowseTests/WebsiteReferenceTests.swift) captures the real browser window and its popup children on a controlled backing, renders isolated controls, and exports pane geometry. The shipping app has no capture hooks or web-specific layout modes.

Workspace captures require the native app to be frontmost and the window or its popup to be key before and after sampling. [[website/scripts/native-references.py]] stages the run separately so an interrupted capture cannot replace the reference set.

[player-visual.spec.mjs](../../website/tests/player-visual.spec.mjs) compares the paused mini-player’s text and transport geometry against an active native window and checks the inline overlay’s sizing independently of the video frame.

[parity.spec.mjs](../../website/tests/parity.spec.mjs) compares production widgets with the native PNGs at double resolution. Both isolated widgets and full windows require identical RGBA pixels; nested pane frames are compared exactly. [website-swift-compat.yml](../../.github/workflows/website-swift-compat.yml) runs the expensive comparisons only on explicit dispatch.

The native start page owns shortcut labels and key combinations. [[website/scripts/chrome-metrics.py]] exports them with the chrome dimensions so the web build can use both without requiring Swift.

[timeline.json](../../website/swift-compat/timeline.json) drives native and browser captures at matching pointer coordinates and hold times, including lifted rows, pane-edge joins, and a crowded sidebar at three scroll offsets. [pixels.mjs](../../website/swift-compat/pixels.mjs) compares RGBA pixels and attaches native, browser and difference images to the opt-in report. The ordinary browser suite does not load these references.
