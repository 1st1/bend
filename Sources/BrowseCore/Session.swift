import Darwin
import Foundation
import Network

public enum SplitAxis: String, Codable, Sendable { case horizontal, vertical }
public enum CommandClickDestination: String, Codable, Sendable { case newPane, dedicatedPane, newTab }
public enum LinkOpenDestination: String, Codable, Sendable { case newTab, newPane, newWindow }
public enum PopupBehavior: String, Codable, Sendable { case newTab, newWindow, block }

// @lat: [[lat.md/architecture/pane-layout#Tiling model]]
public indirect enum PaneLayout: Codable, Equatable, Sendable {
    case pane(UUID)
    case split(id: UUID, axis: SplitAxis, fraction: Double, first: PaneLayout, second: PaneLayout, isAutomatic: Bool? = nil)

    public var paneIDs: [UUID] {
        switch self {
        case .pane(let id): [id]
        case .split(_, _, _, let first, let second, _): first.paneIDs + second.paneIDs
        }
    }

    public func remappingPanes(_ ids: [UUID: UUID]) -> Self? {
        switch self {
        case .pane(let id): return ids[id].map(Self.pane)
        case .split(_, let axis, let fraction, let first, let second, let automatic):
            guard let a = first.remappingPanes(ids), let b = second.remappingPanes(ids) else { return nil }
            return .split(id: UUID(), axis: axis, fraction: fraction, first: a, second: b, isAutomatic: automatic)
        }
    }

    public func splitting(_ target: UUID, with newID: UUID, axis: SplitAxis) -> Self {
        switch self {
        case .pane(let id):
            return id == target ? .split(id: UUID(), axis: axis, fraction: 0.5, first: self, second: .pane(newID)) : self
        case .split(let id, let direction, let fraction, let first, let second, let automatic):
            return .split(id: id, axis: direction, fraction: fraction,
                          first: first.splitting(target, with: newID, axis: axis),
                          second: second.splitting(target, with: newID, axis: axis), isAutomatic: automatic)
        }
    }

    public func removing(_ target: UUID) -> Self? {
        switch self {
        case .pane(let id): return id == target ? nil : self
        case .split(let id, let axis, let fraction, let first, let second, let automatic):
            let a = first.removing(target), b = second.removing(target)
            if let a, let b { return .split(id: id, axis: axis, fraction: fraction, first: a, second: b, isAutomatic: automatic) }
            return a ?? b
        }
    }

    // @lat: [[lat.md/architecture/pane-transfers#Pane drag and drop]]
    public func moving(_ source: UUID, beside target: UUID, edge: PaneDropEdge) -> Self? {
        guard source != target, paneIDs.contains(source), paneIDs.contains(target),
              let remaining = removing(source) else { return nil }
        return remaining.inserting(source, beside: target, edge: edge)
    }

    public func inserting(_ source: UUID, beside target: UUID, edge: PaneDropEdge) -> Self? {
        guard !paneIDs.contains(source), paneIDs.contains(target) else { return nil }
        return replacingNode(target) { current in
            .split(id: UUID(), axis: edge.axis, fraction: 0.5,
                   first: edge.isBefore ? .pane(source) : current,
                   second: edge.isBefore ? current : .pane(source))
        }
    }

    public func inserting(_ source: Self, beside target: UUID, edge: PaneDropEdge) -> Self? {
        guard paneIDs.contains(target), Set(paneIDs).isDisjoint(with: source.paneIDs) else { return nil }
        return replacingNode(target) { current in
            .split(id: UUID(), axis: edge.axis, fraction: 0.5,
                   first: edge.isBefore ? source : current,
                   second: edge.isBefore ? current : source)
        }
    }

    // @lat: [[lat.md/architecture/pane-layout#Automatic pane sizing]]
    public var usesAutomaticSizing: Bool {
        guard case .split(_, _, let fraction, _, _, let automatic) = self else { return false }
        // Older sessions did not record resize intent. Preserve unequal ratios.
        return automatic ?? (fraction == 0.5)
    }

    public func automaticUnits(along axis: SplitAxis) -> Int {
        guard case .split(_, let direction, _, let first, let second, _) = self,
              direction == axis, usesAutomaticSizing else { return 1 }
        return first.automaticUnits(along: axis) + second.automaticUnits(along: axis)
    }

    public func resizing(_ target: UUID, to value: Double, geometry: PaneGeometry? = nil) -> Self {
        guard value.isFinite, nodeIDs.contains(target), !paneIDs.contains(target) else { return self }
        let fractions = Dictionary(uniqueKeysWithValues: (geometry?.dividers ?? []).map {
            ($0.id, Double($0.firstLength / $0.available))
        })
        return fixingSizes(target, to: value, fractions: fractions)
    }

    private func fixingSizes(_ target: UUID, to value: Double, fractions: [UUID: Double]) -> Self {
        switch self {
        case .pane: return self
        case .split(let id, let axis, let fraction, let first, let second, _):
            let units = first.automaticUnits(along: axis)
            let automaticFraction = Double(units) / Double(units + second.automaticUnits(along: axis))
            let retained = usesAutomaticSizing ? (fractions[id] ?? automaticFraction) : fraction
            return .split(id: id, axis: axis, fraction: id == target ? min(0.85, max(0.15, value)) : retained,
                          first: first.fixingSizes(target, to: value, fractions: fractions),
                          second: second.fixingSizes(target, to: value, fractions: fractions), isAutomatic: false)
        }
    }

    // Restore beside the nearest surviving sibling, preserving subsequent edits
    // to the live layout instead of replacing the entire tree with a snapshot.
    public func restoring(_ target: UUID, from previous: Self) -> Self? {
        guard !paneIDs.contains(target) else { return nil }
        if previous.removing(target) == self { return previous }
        guard case .split(_, let axis, let fraction, let first, let second, let automatic) = previous else { return nil }
        let wasFirst = first.paneIDs.contains(target)
        guard wasFirst || second.paneIDs.contains(target) else { return nil }
        if let nested = restoring(target, from: wasFirst ? first : second) { return nested }
        let sibling = wasFirst ? second : first
        for anchor in sibling.nodeIDs {
            if let restored = replacingNode(anchor, transform: { current in
                .split(id: UUID(), axis: axis, fraction: fraction,
                    first: wasFirst ? .pane(target) : current,
                    second: wasFirst ? current : .pane(target), isAutomatic: automatic)
            }) { return restored }
        }
        return nil
    }

    private var nodeIDs: [UUID] {
        switch self {
        case .pane(let id): [id]
        case .split(let id, _, _, let first, let second, _): [id] + first.nodeIDs + second.nodeIDs
        }
    }

    private func replacingNode(_ target: UUID, transform: (Self) -> Self) -> Self? {
        switch self {
        case .pane(let id): return id == target ? transform(self) : nil
        case .split(let id, let axis, let fraction, let first, let second, let automatic):
            if id == target { return transform(self) }
            if let next = first.replacingNode(target, transform: transform) {
                return .split(id: id, axis: axis, fraction: fraction, first: next, second: second, isAutomatic: automatic)
            }
            if let next = second.replacingNode(target, transform: transform) {
                return .split(id: id, axis: axis, fraction: fraction, first: first, second: next, isAutomatic: automatic)
            }
            return nil
        }
    }
}

public struct Page: Codable, Identifiable, Sendable {
    public var id: UUID
    public var address: String
    public var isPinned: Bool
    public var pinnedAddress: String?
    public var favoriteID: UUID?
    public var originPageID: UUID?
    public init(address: String = "bend://start", isPinned: Bool = false) {
        let address = AddressResolver.canonicalAddress(address)
        id = UUID(); self.address = address; self.isPinned = isPinned
        pinnedAddress = isPinned ? address : nil
    }

    private enum CodingKeys: String, CodingKey { case id, address, isPinned, pinnedAddress, favoriteID, originPageID }
    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        originPageID = try values.decodeIfPresent(UUID.self, forKey: .originPageID)
        id = try values.decode(UUID.self, forKey: .id)
        address = AddressResolver.canonicalAddress(try values.decode(String.self, forKey: .address))
        isPinned = try values.decodeIfPresent(Bool.self, forKey: .isPinned) ?? false
        favoriteID = try values.decodeIfPresent(UUID.self, forKey: .favoriteID)
        pinnedAddress = isPinned ? AddressResolver.canonicalAddress(try values.decodeIfPresent(String.self, forKey: .pinnedAddress) ?? address) : nil
    }
}

public struct BrowserTab: Codable, Identifiable, Sendable {
    public var id: UUID
    public var title: String
    public var layout: PaneLayout
    public var pages: [Page]
    public var focusedPane: UUID
    public var commandClickPaneID: UUID?
    public var originTabID: UUID?
    public func windowPayload(paneID: UUID? = nil, liveTitle: String? = nil) -> BrowserTab? {
        if let paneID {
            guard let page = pages.first(where: { $0.id == paneID }) else { return nil }
            return BrowserTab(title: liveTitle ?? self.title, pages: [page])
        }
        return self
    }

    public var hasValidLayout: Bool {
        let paneIDs = layout.paneIDs
        let pageIDs = Set(pages.map(\.id))
        return !pages.isEmpty && pageIDs.count == pages.count && paneIDs.count == pages.count
            && Set(paneIDs) == pageIDs && pageIDs.contains(focusedPane)
    }

    public var isPinned: Bool { pages.contains { $0.isPinned } }

    public init(title: String = "New tab", pages: [Page] = [Page()]) {
        let pages = pages.isEmpty ? [Page()] : pages
        id = UUID(); self.title = title; self.pages = pages; focusedPane = pages[0].id
        layout = pages.dropFirst().reduce(.pane(pages[0].id)) {
            .split(id: UUID(), axis: .horizontal, fraction: 0.5, first: $0, second: .pane($1.id))
        }
    }

    public mutating func split(axis: SplitAxis, after source: UUID? = nil, address: String = "bend://start") {
        let source = source ?? focusedPane
        guard pages.contains(where: { $0.id == source }) else { return }
        let page = Page(address: address)
        layout = layout.splitting(source, with: page.id, axis: axis)
        pages.append(page); focusedPane = page.id
    }

    public mutating func closePane(_ id: UUID) {
        guard pages.first(where: { $0.id == id })?.isPinned == false else { return }
        removePaneForTransfer(id)
    }

    // Structural removal for moves: the destination retains the page and its pin.
    public mutating func removePaneForTransfer(_ id: UUID) {
        guard let next = layout.removing(id) else { return }
        layout = next; pages.removeAll { $0.id == id }
        if commandClickPaneID == id || pages.count == 1 { commandClickPaneID = nil }
        if focusedPane == id { focusedPane = next.paneIDs[0] }
    }
}

public struct Workspace: Codable, Identifiable, Sendable {
    public var id: UUID
    public var name: String
    public var tabs: [BrowserTab]
    public init(name: String, tabs: [BrowserTab] = [BrowserTab()]) {
        id = UUID(); self.name = name; self.tabs = tabs
    }
}

public enum SidebarSide: String, Codable, CaseIterable, Sendable {
    case left, right
}

// @lat: [[lat.md/architecture/session#Session restoration]]
public struct TabCycle: Equatable, Sendable {
    public let order: [UUID]
    public let index: Int
    public var target: UUID { order[index] }
}

public struct BrowserSession: Codable, Sendable {
    public var workspaces: [Workspace]
    public var selectedTab: UUID
    public var sidebarWidth: Double?
    public var chatWidth: Double?
    public var sidebarSide: SidebarSide?
    public var searchEngine: SearchEngine?
    public var customSearchEngine: CustomSearchEngine?
    public var commandClickOpensNewTab: Bool?
    public var commandClickDestination: CommandClickDestination?
    public var commandShiftClickDestination: LinkOpenDestination?
    public var popupBehavior: PopupBehavior?
    public var optionClickDestination: LinkOpenDestination?
    public var closeLinkTabOnBack: Bool?
    public var closeLinkPaneOnBack: Bool?
    public var inactivePaneDimAmount: Double?
    public var windowGlass: GlassAppearance?
    public var paneHeaderGlass: GlassAppearance?
    public var floatingPanelGlass: GlassAppearance?
    public var aiBubbleTransparency: Double?
    public var aiBubbleFontSize: Int?
    // Legacy separate panel settings are read when the shared preference is absent.
    public var mediaPlayerGlass: GlassAppearance?
    public var chatComposerGlass: GlassAppearance?
    public var paneHighlight: PaneHighlight?
    public var downloadDirectory: String?
    public var favorites: [SidebarFavorite]?
    public var zoomedPanes: [UUID: UUID]?
    public var openChatTabs: [UUID]?
    public var activeChatIDs: [UUID: UUID]?

    public init() {
        let initial = BrowserTab(title: "Start here", pages: [Page(), Page(address: "bend://guide")])
        workspaces = [Workspace(name: "Tabs", tabs: [initial])]
        selectedTab = initial.id
    }

    // Moving a pane is atomic: its identity and address survive, and no closed
    // item is created. Keep an empty source workspace usable with a blank tab.
    public mutating func transferPane(_ source: UUID, from sourceTabID: UUID,
                                     beside target: UUID, in targetTabID: UUID, edge: PaneDropEdge) -> Bool {
        guard sourceTabID != targetTabID,
              let sourceTab = workspaces.flatMap(\.tabs).first(where: { $0.id == sourceTabID }),
              let page = sourceTab.pages.first(where: { $0.id == source }),
              let wi = workspaces.firstIndex(where: { $0.tabs.contains { $0.id == targetTabID } }),
              let ti = workspaces[wi].tabs.firstIndex(where: { $0.id == targetTabID }),
              let layout = workspaces[wi].tabs[ti].layout.inserting(source, beside: target, edge: edge) else { return false }
        workspaces[wi].tabs[ti].layout = layout
        workspaces[wi].tabs[ti].pages.append(page)
        workspaces[wi].tabs[ti].focusedPane = source
        removeTransferredPane(source, from: sourceTabID)
        selectedTab = targetTabID
        return true
    }

    public mutating func detachPane(_ source: UUID, from sourceTabID: UUID, into workspaceID: UUID, title: String,
                                    relativeTo anchor: UUID? = nil, after: Bool = false) -> UUID? {
        guard let sourceTab = workspaces.flatMap(\.tabs).first(where: { $0.id == sourceTabID }),
              let page = sourceTab.pages.first(where: { $0.id == source }),
              let wi = workspaces.firstIndex(where: { $0.id == workspaceID }) else { return nil }
        // A single-pane tab dropped into its existing workspace is already detached.
        guard sourceTab.pages.count > 1 || !workspaces[wi].tabs.contains(where: { $0.id == sourceTabID }) else { return nil }
        let tab = BrowserTab(title: title, pages: [page])
        if let anchor {
            guard let index = workspaces[wi].tabs.firstIndex(where: { $0.id == anchor }) else { return nil }
            workspaces[wi].tabs.insert(tab, at: index + (after ? 1 : 0))
        } else {
            workspaces[wi].tabs.append(tab)
        }
        removeTransferredPane(source, from: sourceTabID)
        selectedTab = tab.id
        return tab.id
    }

    // Keep the source split tree intact, either beside a destination pane or
    // alongside the entire destination layout for a direct sidebar drop.
    public mutating func joinTabs(_ sourceID: UUID, into destinationID: UUID,
                                  beside target: UUID? = nil, edge: PaneDropEdge = .right) -> Bool {
        guard sourceID != destinationID,
              let source = workspaces.flatMap(\.tabs).first(where: { $0.id == sourceID }),
              let sourceWorkspace = workspaces.firstIndex(where: { $0.tabs.contains { $0.id == sourceID } }),
              let wi = workspaces.firstIndex(where: { $0.tabs.contains { $0.id == destinationID } }),
              let ti = workspaces[wi].tabs.firstIndex(where: { $0.id == destinationID }) else { return false }
        let destination = workspaces[wi].tabs[ti]
        let layout: PaneLayout
        if let target {
            guard let inserted = destination.layout.inserting(source.layout, beside: target, edge: edge) else { return false }
            layout = inserted
        } else {
            layout = .split(id: UUID(), axis: edge.axis, fraction: 0.5,
                            first: edge.isBefore ? source.layout : destination.layout,
                            second: edge.isBefore ? destination.layout : source.layout)
        }
        workspaces[wi].tabs[ti].layout = layout
        workspaces[wi].tabs[ti].pages.append(contentsOf: source.pages)
        if workspaces[wi].tabs[ti].commandClickPaneID == nil {
            workspaces[wi].tabs[ti].commandClickPaneID = source.commandClickPaneID
        }
        workspaces[wi].tabs[ti].focusedPane = source.focusedPane
        workspaces[sourceWorkspace].tabs.removeAll { $0.id == sourceID }
        if workspaces[sourceWorkspace].tabs.isEmpty { workspaces[sourceWorkspace].tabs.append(BrowserTab()) }
        selectedTab = destinationID
        return true
    }

    private mutating func removeTransferredPane(_ source: UUID, from tabID: UUID) {
        guard let wi = workspaces.firstIndex(where: { $0.tabs.contains { $0.id == tabID } }),
              let ti = workspaces[wi].tabs.firstIndex(where: { $0.id == tabID }) else { return }
        if workspaces[wi].tabs[ti].pages.count > 1 {
            workspaces[wi].tabs[ti].removePaneForTransfer(source)
        } else {
            workspaces[wi].tabs.remove(at: ti)
            if workspaces[wi].tabs.isEmpty { workspaces[wi].tabs.append(BrowserTab()) }
        }
    }

    public mutating func selectExistingTab(_ id: UUID) -> Bool {
        guard workspaces.contains(where: { $0.tabs.contains { $0.id == id } }) else { return false }
        selectedTab = id
        return true
    }

    public func cycleStep(_ cycle: TabCycle?, order: [UUID], step: Int) -> TabCycle? {
        let frozen = cycle?.order ?? order
        guard frozen.count > 1 else { return nil }
        let index = ((cycle?.index ?? 0) + step + frozen.count) % frozen.count
        return TabCycle(order: frozen, index: index)
    }

    public func highlightCycle(_ cycle: TabCycle?, index: Int) -> TabCycle? {
        guard let cycle, index >= 0, index < cycle.order.count else { return cycle }
        return TabCycle(order: cycle.order, index: index)
    }

    public func reconcileCycle(_ cycle: TabCycle?) -> TabCycle? {
        guard let cycle else { return nil }
        let available = Set(workspaces.flatMap(\.tabs).map(\.id))
        let order = cycle.order.filter { available.contains($0) }
        if order.count == cycle.order.count { return cycle }
        guard order.count > 1 else { return nil }
        let target = cycle.order[cycle.index]
        let index = order.firstIndex(where: { $0 == target }) ?? min(cycle.index, order.count - 1)
        return TabCycle(order: order, index: index)
    }

    public func finishCycle(_ cycle: TabCycle?, commit: Bool) -> UUID? {
        guard commit, let cycle else { return nil }
        let target = cycle.order[cycle.index]
        guard workspaces.contains(where: { $0.tabs.contains { $0.id == target } }) else { return nil }
        return target
    }

    public func selectionHistory(_ previous: [UUID]) -> [UUID] {
        let available = Set(workspaces.flatMap(\.tabs).map(\.id))
        var ordered = previous.filter { available.contains($0) && $0 != selectedTab }
        ordered.insert(selectedTab, at: 0)
        return ordered
    }

    public func transfersLastTab(_ original: BrowserTab, paneID: UUID? = nil) -> Bool {
        return workspaces.flatMap(\.tabs).count == 1 && (paneID == nil || original.pages.count == 1)
    }

    public func acceptsWindowPayload(_ incoming: BrowserTab) -> Bool {
        let movedIDs = Set(incoming.pages.map(\.id))
        return !workspaces.flatMap(\.tabs).contains { tab in
            tab.id == incoming.id || tab.pages.contains { movedIDs.contains($0.id) }
        }
    }

    public mutating func installInBlankWindow(_ incoming: BrowserTab, liveAddress: String? = nil) -> Bool {
        guard workspaces.count == 1, workspaces[0].tabs.count == 1, let blank = workspaces[0].tabs.first,
              !blank.isPinned, blank.pages.count == 1, blank.pages[0].address == "bend://start",
              (liveAddress ?? "bend://start") == "bend://start" else { return false }
        workspaces[0].tabs = [incoming]; selectedTab = incoming.id
        return true
    }

    public mutating func releaseWindowPayload(_ tabID: UUID, paneID: UUID? = nil) -> Bool {
        guard let wi = workspaces.firstIndex(where: { $0.tabs.contains { $0.id == tabID } }),
              let ti = workspaces[wi].tabs.firstIndex(where: { $0.id == tabID }) else { return false }
        let original = workspaces[wi].tabs[ti]
        if let paneID {
            guard original.pages.contains(where: { $0.id == paneID }) else { return false }
            if original.pages.count > 1 {
                workspaces[wi].tabs[ti].removePaneForTransfer(paneID)
                return true
            }
        }
        workspaces[wi].tabs.remove(at: ti)
        if workspaces[wi].tabs.isEmpty { workspaces[wi].tabs.append(BrowserTab()) }
        if selectedTab == tabID { selectedTab = workspaces[wi].tabs[min(ti, workspaces[wi].tabs.count - 1)].id }
        return true
    }

    public var isValid: Bool {
        let tabs = workspaces.flatMap(\.tabs)
        let pages = tabs.flatMap(\.pages)
        return !workspaces.isEmpty && workspaces.allSatisfy { !$0.tabs.isEmpty }
            && Set(workspaces.map(\.id)).count == workspaces.count
            && Set(tabs.map(\.id)).count == tabs.count
            && Set(pages.map(\.id)).count == pages.count
            && tabs.contains { $0.id == selectedTab }
            && tabs.allSatisfy(\.hasValidLayout)
    }
}

// @lat: [[lat.md/architecture/address-entry#Address handling]]
public enum PageNavigationPolicy {
    public static func isBuiltIn(scheme: String?) -> Bool {
        return scheme == "bend"
    }

    public static func replacesWebView(fromExtension: Bool, wasBuiltIn: Bool, builtIn: Bool, extensionsAttached: Bool) -> Bool {
        return fromExtension || builtIn != wasBuiltIn || (builtIn && extensionsAttached)
    }
}

public enum CloseHistoryPolicy {
    public static func seedsController(linkTab: Bool, linkPane: Bool) -> Bool {
        return linkTab || linkPane
    }

    public static func installsMarker(seeded: Bool, internalPage: Bool, hasMarker: Bool, hasCurrent: Bool) -> Bool {
        return seeded && !internalPage && !hasMarker && !hasCurrent
    }

    public static func backClosesPage(marker: String?, previous: String?) -> Bool {
        return marker != nil && marker == previous
    }
}

public enum AddressResolver {
    /// Migrate recognized native pages without rewriting web URLs or unknown schemes.
    public static func canonicalAddress(_ address: String) -> String {
        switch address {
        case "browse://start": return "bend://start"
        case "browse://guide": return "bend://guide"
        case "browse://history": return "bend://history"
        default: return address
        }
    }

    static let nativePages = [
        (address: "bend://start", title: "Start page"),
        (address: "bend://guide", title: "Tiling guide"),
        (address: "bend://history", title: "History"),
        (address: "bend://chats", title: "AI Chat History"),
        (address: "bend://log", title: "What’s New")
    ]

    public static func nativePageTitle(_ address: String) -> String? {
        let canonical = canonicalAddress(address)
        return nativePages.first { $0.address == canonical }?.title
    }

    public enum Input {
        case visit(URL)
        case search(prefersDirectAction: Bool)

        public func destination(searchEngine: SearchEngine, customSearchEngine: CustomSearchEngine?, query: String) -> URL? {
            switch self {
            case .visit(let url): return url
            case .search: return searchEngine.searchURL(for: query, custom: customSearchEngine)
            }
        }
    }

    /// Classify a bare authority separately from ordinary text and fuzzy path abbreviations.
    private static func hostInput(_ text: String) -> Input? {
        guard !text.contains(where: \.isWhitespace) else { return nil }
        let authority = text.prefix { !"/?#".contains($0) }
        let bareIPv6 = authority.contains(":") && IPv6Address(String(authority)) != nil
        let name = authority.prefix { $0 != ":" }.lowercased()
        // A first dot starts the next label; it does not yet supply a suffix.
        if name == text.lowercased(), name.hasSuffix("."), !name.dropLast().contains("."),
           name != "localhost." { return nil }
        guard bareIPv6 || authority.hasPrefix("[") || name.contains(".") || name == "localhost" else { return nil }
        let address = bareIPv6 ? "[" + authority + "]" + text.dropFirst(authority.count) : text
        guard !authority.contains("@"), let url = URL(string: "https://" + address),
              var host = url.host(percentEncoded: false)?.lowercased(), !host.isEmpty else { return .search(prefersDirectAction: true) }
        if !bareIPv6, let colon = authority.lastIndex(of: ":"), !authority[colon...].contains("]"),
           UInt16(authority[authority.index(after: colon)...]) == nil { return .search(prefersDirectAction: true) }
        if host.hasSuffix(".") { host.removeLast() }
        var ipv4 = in_addr()
        let isIPv4 = inet_pton(AF_INET, host, &ipv4) == 1
        let ipv6 = host.contains(":") ? IPv6Address(host) : nil
        if !isIPv4 && ipv6 == nil {
            let labels = host.split(separator: ".", omittingEmptySubsequences: false)
            guard host.utf8.count <= 253, labels.allSatisfy({ label in
                (1...63).contains(label.utf8.count) && label.first != "-" && label.last != "-" &&
                    label.utf8.allSatisfy { (97...122).contains($0) || (48...57).contains($0) || $0 == 45 }
            }), let suffix = labels.last,
                suffix == "localhost" || (labels.count >= 2 && TopLevelDomains.delegated.contains(suffix))
            else { return .search(prefersDirectAction: true) }
        }
        if host == "localhost" || host.hasSuffix(".localhost") || (isIPv4 && host.hasPrefix("127.")) ||
            ipv6?.isLoopback == true {
            guard let localURL = URL(string: "http://" + address) else { return .search(prefersDirectAction: true) }
            return .visit(localURL)
        }
        return .visit(url)
    }

    public static func classify(_ input: String) -> Input? {
        let text = canonicalAddress(input.trimmingCharacters(in: .whitespacesAndNewlines))
        guard !text.isEmpty else { return nil }
        if let separator = text.range(of: "://"), !text[..<separator.lowerBound].contains(where: { "/?#".contains($0) }) {
            guard let url = URL(string: text) else { return nil }
            if nativePageTitle(text) != nil { return .visit(url) }
            guard ["https", "http"].contains(url.scheme?.lowercased() ?? ""),
                  let host = url.host, !host.isEmpty else { return nil }
            return .visit(url)
        }
        return hostInput(text) ?? .search(prefersDirectAction: false)
    }

    public static func resolve(_ input: String, searchEngine: SearchEngine = .google, customSearchEngine: CustomSearchEngine? = nil) -> URL? {
        let query = input.trimmingCharacters(in: .whitespacesAndNewlines)
        return classify(query)?.destination(searchEngine: searchEngine, customSearchEngine: customSearchEngine, query: query)
    }
}
