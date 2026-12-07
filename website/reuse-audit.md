# Bend playground duplication audit

This is an audit of **product decisions maintained in both Swift and TypeScript**, not a count of similar-looking lines. A generated file is one source of truth, not a second implementation. The findings below distinguish observed differences from candidates found by reading code.

## Scope of a 50% reduction

At `d6e0cff`, `wc -l website/src/bend/*.tsx` counts 2,735 handwritten React lines; including sibling `.ts` files gives 4,465. These baselines exclude `generated/`, CSS and tooling. Halving React alone would require removing about 1,368 lines. `Chrome.tsx` and `Bend.tsx` together contain 1,499, including browser focus, pointer and window integration that a shared native declaration would still need to bind.

Candidate slices are palette row presentation, pane header composition, and sidebar/player control composition. Assess each against a native interaction or rendering test. Count changes in handwritten generator and host code as well as JSX: moving a component into a generator template is not a saving. Sample publications and material editors are website features, not duplicate implementations of Swift views.

The overflow/thumbnail/recent-row/bulk-close pass reduced handwritten React from 2,736 to 2,703 lines. Counting all handwritten `website/src` (including CSS) and the two changed Swift exporters together, the pass added 17 lines. Its benefit is shared behavior, not a net source-size reduction.

## Measured: address ranking

Visit insertion and eviction are emitted from `BrowsingHistory.visitInsertionIndex` and `visitEvictionRange`. `policy:check` compares ordered URL, title, and date after each insertion against compiled Swift, including equal timestamps, a backdated visit that evicts itself, and replacement at capacity. The web adapter applies the returned index and half-open range to its array.

Learned choices use `BrowsingHistory.retainChoices` for stable date ordering and overflow removal. An existing `(URL, query)` is updated in place before sorting; a new choice enters at the end of an equal-date group. The choice replay checks every surviving URL, query, timestamp and weight after each event at capacity, including ties at the eviction boundary.

Visit history is driven by navigation, not a list of React actions. The [lifecycle replay](scripts/check-lifecycle.mjs) compares the ordered URLs, titles, and timestamps after each event against `BrowserStore` observing actual WebKit loads on a loopback server. Both hosts call the Swift eligibility rule and use its allowed web schemes. Selection and an unavailable Forward destination do not refresh even the timestamp of the latest visit.

Completion delivery is platform-specific: WebKit observes finished loads, errors, and subsequent document URL/title changes. The demo treats installation of a new simulated page or movement of its navigation cursor as completion, including for background pages. For an external iframe this records the requested document; the demo does not claim to observe cross-origin redirects, failures, or title changes inside it.

`npm run policy:check` in `website/` compares history candidates, tiers, fuzzy and usage scores, ordered popup rows, completion and Enter with compiled BrowseCore. The competing `/jit` and `/jit-lat` fixture is required in both visit orders: an exact component beats a newer prefix. A seven-character commit prefix is excluded, and `10.23` only matches an IPv4 host.

[The exporter](scripts/swift-history-match.mjs) lowers the ordered-component scoring loop and match tiers from `History.swift`, and the opaque-token predicate from `OpaqueURLText.swift`. Browser URL decomposition and Unicode folding remain adapters. Parity checks cover the listed fixtures, not every difference between Foundation and browser URL parsing.

## Shared decisions

An accepted pane-title hover uses `BrowserStore.previewPaneDrag` on both platforms. It selects the hovered tab and clears that tab's zoom, including on immediate return to the source. Tab-row return instead preserves source zoom. Native pointer tests and the desktop browser tests read the same per-gesture fixtures for selection and both zoom values.

Escape dismisses tracking without undoing a delivered pane-title hover. The previewed destination stays selected and unzoomed; the source keeps its zoom. The subsequent mouse-up does not transfer ownership. Native, playground and desktop tests compare selection, zoom and the original pane IDs across that release.

Crossing between a web page and a built-in page replaces the navigation stack in both hosts, using `PageNavigationPolicy.replacesWebView`. A built-in page displays its address without appending a web entry. The compiled WebKit replay checks both adjacent URLs, Back/Forward availability and completed visits before and after crossing in an ordinary pane.

Older demo snapshots could put a built-in page between two external URLs. Restoration applies the same Swift boundary rule to both legacy formats: keep the contiguous web entries around the cursor, or no web entries at a built-in. Reading a snapshot leaves visit timestamps alone. When native WebKit has no adjacent entry to restore, it loads the saved URL again; that completion can update the latest visit, whereas mounting a saved demo document does not itself report a navigation.

Clearing website history groups records by the native registrable-domain label, not the visible page's hostname. The [site-history exporter](scripts/swift-site-history.mjs) lowers the Swift suffix walk, its pinned public suffix rules, and the visit and choice removals. A secondary-window replay compares both complete histories with compiled `BrowserStore`, including private suffixes, wildcard exceptions, lookalikes, and reload. WebKit website data removal itself belongs to the native host.

Back in a link-created pane uses a close marker behind its first web document. Swift decides when to seed and identify that marker; the host supplies the previous navigation entry. The WebKit lifecycle replay compares pane ownership, focus, selected tab, Back availability, and visits after traversal, a pinned rejection, and closure back to the opener. The marker never becomes a recorded visit.

**Existing-window drops:** Both hosts use Swift's `permitsTearOff` rule: a point inside any visible Bend window is never empty desktop. AppKit can transfer a live controller to a pane edge or sidebar target in another window. The demo intentionally keeps each iframe's drop targets local: a release over another iframe leaves both sessions untouched, including at a valid native target. Only an empty-desktop release creates a tear-off. The desktop gesture test compares pane ownership at a second window's edge, row, interior, and after tear-off and reload.

Explicit selection and recent-tab membership use `BrowserSession.selectExistingTab` and `selectionHistory` in both hosts. A compiled session replay selects a tab, requests an unknown tab, reselects the current tab, and returns to its neighbor; it compares selection and ordered IDs after each event.

The recent-tab switcher also uses Swift's cycle transitions. The lifecycle trace compares the frozen row order, highlighted tab and selected tab after each step, including removal of the highlighted tab, cancellation and commit. The browser owns focus, rendering and keyboard delivery: where Control-Tab is reserved by browser chrome, the Recent tabs button exposes the same transitions with arrow keys, Escape and Enter. An in-progress cycle is never saved on reload.

Sidebar tab placement, slot offsets, and delayed hover selection are emitted from [the same BrowseCore policy](../Sources/BrowseCore/SidebarDragPolicy.swift) used by AppKit. The layout oracle compares clipped and displaced rows and stale timer inputs against compiled Swift. Each platform owns coordinate conversion, pointer capture, timer delivery and drawing.

Tear-off uses [generated session operations](src/bend/generated/application.ts) to create the payload, release it, select the surviving tab, and validate both windows. The payload's page IDs determine which browser-owned navigation handles move. The source's zoom and pending address-entry cleanup is emitted from `BrowserStore.finishWindowRelease`. The desktop demo repositions its existing iframe on a last-tab drag to keep the document live; native Bend reparents its WebView into a new window and retires the empty one.

Command availability is generated from `AppDelegate.popupCommands()`; the browser supplies page/navigation facts and requires an executable host action. The [native store projection](src/bend/generated/application.ts) owns recent-tab ordering and URL deduplication, validation and navigation for pinned returns, and focusing an existing changelog/history/chat-history page or opening a new tab. The lifecycle comparison includes the ordered MRU result after every action.

Tab duplication and fresh pane IDs, close/reopen selection, and favorite routing run the [generated native declarations](src/bend/generated/application.ts). The [lifecycle trace](scripts/check-lifecycle.mjs) compares the reducer with compiled BrowserStore after each action, including returning to an opener or neighbor, restoring a pane after a later split and opening a different origin from a favorite.

Pane drop handlers supply page IDs and a measured edge. `BrowserStore.movePane`, `movePaneToTab`, `detachPane` and `separatePanes` own eligibility, destination selection, focus and zoom cleanup. The application mutation probe removes the zoom veto in scratch Swift and checks that the web reducer then accepts that move.

The visit decay, choice decay/weight update, capped usage boost, comparison order, bounded counts and consecutive-visit merge window now come from [History.swift](../Sources/BrowseCore/History.swift) via [the generator](scripts/swift-policy.mjs). [history.ts](src/bend/history.ts) stores session events, not another set of ranking weights. The command palette and sidebar also now use one web `sidebarTabs` selector instead of separate filters.

Website permission-menu labels and confirmation actions use the same Swift label catalog on both platforms. Browser storage and certificate availability remain host bindings.

The site’s DOM input/caret handling, iframe navigation, CSS painting, sample content and lack of a persistent database are platform or product differences. Counting those files as “duplicated Swift” would overstate the opportunity.
