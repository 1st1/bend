# Bend playground duplication audit

This is an audit of **product decisions maintained in both Swift and TypeScript**, not a count of similar-looking lines. A generated file is one source of truth, not a second implementation. The findings below distinguish observed differences from candidates found by reading code.

## Measured: history matching, upstream of the shared score

From `website/`, run `node scripts/check-address.mjs --audit`. It compiles the real BrowseCore oracle, checks the passing address fixtures, then prints both implementations’ rows for three diagnostic probes based on [HistoryTests.swift](../Tests/BrowseCoreTests/HistoryTests.swift). The diagnostic probes intentionally report differences rather than counting them as parity passes.

| Query and fixture | Native result | Playground result | Consequence |
|---|---|---|---|
| `github/jit`; older `/1st1/jit` and newer `/1st1/jit-lat` | `/jit` first | `/jit-lat` first | **Enter opens a different page.** |
| `84a19ce`; Git commit URL containing the hash | Search action only | Also offers the commit URL | Partial identifiers create suggestion noise. |
| `10.23`; router `10.23.4.1` and `example.com/10.23` | Offers only the router as a history hit | Also offers the unrelated path | Numeric input matches outside the hostname. |

[History.swift](../Sources/BrowseCore/History.swift) prepares masked URL text, groups decoded path components, scores anchored paths and handles partial IP addresses. [address.ts](src/bend/address.ts) still assembles candidates, checks host labels and uses a simpler ordered-substring path test. Sharing the fuzzy alignment loop and the final usage comparator does not share the decisions **about which candidates enter the comparator, and at what tier**.

**Recommendation:** tackle the `/jit` fixture first. Reflect path tier and component scoring together; extracting just the numeric tiers would preserve the wrong winner. Promote a diagnostic fixture to the required parity suite once both the candidate order and Enter agree.

## Source audit: other rules still maintained twice

| Priority | Native / web source | What is still separate | Smallest useful comparison |
|---|---|---|---|
| Medium: duplicating a tab | [`duplicateTab`](../Sources/Browse/BrowserStore.swift) and [`PaneLayout.remappingPanes`](../Sources/BrowseCore/Session.swift) / [`duplicate`](src/bend/workspace.ts) | Web recursively clones the tree, remaps focus and inserts after the source. Generated tree edits already cover many operations, but not this remap. | Duplicate a manually resized three-pane tab with non-first focus. Verify fresh IDs, fractions, focus and original history isolation. |
| Medium: recent tabs | [`cycleRecentTabs`, `reorderTab`](../Sources/Browse/BrowserStore.swift), [`moveFavorite`](../Sources/Browse/BrowserFavorites.swift) / [`recent`, `reorder`](src/bend/workspace.ts) | Both build an MRU list and deduplicate by focused URL. Tab and favorite reorders now use reflected mutations. | Same URL in two tabs; reorder in both directions with and without an explicit “after” anchor. Keep actual keyboard and pointer handling local. |
| Low cost: site-menu copy | [WebsitePermissionMenu.swift](../Sources/Browse/WebsitePermissionMenu.swift) / [`SiteMenu`](src/bend/Menus.tsx) | Permission choices are exported, but clear-data labels, confirmation text and some connection labels are still literals on both sides. | Export the supported labels alongside the permission choices. Certificate state and browser storage actions still require platform bindings. |

## Shared decisions

Tab creation, close/reopen selection, and favorite routing run the [generated native declarations](src/bend/generated/application.ts). The [lifecycle trace](scripts/check-lifecycle.mjs) compares the reducer with compiled BrowserStore after each action, including returning to an opener or neighbor, restoring a pane after a later split and opening a different origin from a favorite.

The visit decay, choice decay/weight update, capped usage boost, comparison order, bounded counts and consecutive-visit merge window now come from [History.swift](../Sources/BrowseCore/History.swift) via [the generator](scripts/swift-policy.mjs). [history.ts](src/bend/history.ts) stores session events, not another set of ranking weights. The command palette and sidebar also now use one web `sidebarTabs` selector instead of separate filters.

The site’s DOM input/caret handling, iframe navigation, CSS painting, sample content and lack of a persistent database are platform or product differences. Counting those files as “duplicated Swift” would overstate the opportunity.
