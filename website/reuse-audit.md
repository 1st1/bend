# Bend playground duplication audit

This is an audit of **product decisions maintained in both Swift and TypeScript**, not a count of similar-looking lines. A generated file is one source of truth, not a second implementation. The findings below distinguish observed differences from candidates found by reading code.

## Scope of a 50% reduction

At `d6e0cff`, `wc -l website/src/bend/*.tsx` counts 2,735 handwritten React lines; including sibling `.ts` files gives 4,465. These baselines exclude `generated/`, CSS and tooling. Halving React alone would require removing about 1,368 lines. `Chrome.tsx` and `Bend.tsx` together contain 1,499, including browser focus, pointer and window integration that a shared native declaration would still need to bind.

Candidate slices are palette row presentation and command availability, pane header composition, and sidebar/player control composition. Assess each against a native interaction or rendering test. Count changes in handwritten generator and host code as well as JSX: moving a component into a generator template is not a saving. Sample publications and material editors are website features, not duplicate implementations of Swift views.

## Measured: address ranking

`npm run policy:check` in `website/` compares history candidates, tiers, fuzzy and usage scores, ordered popup rows, completion and Enter with compiled BrowseCore. The competing `/jit` and `/jit-lat` fixture is required in both visit orders: an exact component beats a newer prefix. A seven-character commit prefix is excluded, and `10.23` only matches an IPv4 host.

[The exporter](scripts/swift-history-match.mjs) lowers the ordered-component scoring loop and match tiers from `History.swift`, and the opaque-token predicate from `OpaqueURLText.swift`. Browser URL decomposition and Unicode folding remain adapters. Parity checks cover the listed fixtures, not every difference between Foundation and browser URL parsing.

## Source audit: other rules still maintained twice

| Priority | Native / web source | What is still separate | Smallest useful comparison |
|---|---|---|---|
| Medium: recent tabs | [`cycleRecentTabs`, `reorderTab`](../Sources/Browse/BrowserStore.swift), [`moveFavorite`](../Sources/Browse/BrowserFavorites.swift) / [`recent`, `reorder`](src/bend/workspace.ts) | Both build an MRU list and deduplicate by focused URL. Tab and favorite reorders now use reflected mutations. | Same URL in two tabs; reorder in both directions with and without an explicit “after” anchor. Keep actual keyboard and pointer handling local. |

## Shared decisions

Tab duplication and fresh pane IDs, close/reopen selection, and favorite routing run the [generated native declarations](src/bend/generated/application.ts). The [lifecycle trace](scripts/check-lifecycle.mjs) compares the reducer with compiled BrowserStore after each action, including returning to an opener or neighbor, restoring a pane after a later split and opening a different origin from a favorite.

The visit decay, choice decay/weight update, capped usage boost, comparison order, bounded counts and consecutive-visit merge window now come from [History.swift](../Sources/BrowseCore/History.swift) via [the generator](scripts/swift-policy.mjs). [history.ts](src/bend/history.ts) stores session events, not another set of ranking weights. The command palette and sidebar also now use one web `sidebarTabs` selector instead of separate filters.

Website permission-menu labels and confirmation actions use the same Swift label catalog on both platforms. Browser storage and certificate availability remain host bindings.

The site’s DOM input/caret handling, iframe navigation, CSS painting, sample content and lack of a persistent database are platform or product differences. Counting those files as “duplicated Swift” would overstate the opportunity.
