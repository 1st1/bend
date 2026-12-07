import AppKit
import Testing
import BrowseCore
@testable import Browse

// Export an action trace from a real store. Normalize UUIDs by first appearance;
// closing/reopening must restore the same identity, not just a similar layout.
@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_LIFECYCLE_TRACE"] != nil))
@MainActor func websiteLifecycleTrace() throws {
    _ = NSApplication.shared
    let url = try #require(ProcessInfo.processInfo.environment["BEND_LIFECYCLE_TRACE"])
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let store = BrowserStore(sessionFile: file.appendingPathComponent("session.json"), persistentExtensions: false)
    defer { store.stopWindow(); try? FileManager.default.removeItem(at: file) }
    let base = BrowserTab(pages: [Page(address: "bend://start")])
    store.session.workspaces = [Workspace(name: "Tabs", tabs: [base])]; store.select(base.id)
    let favorite = SidebarFavorite(address: "https://example.test/home", title: "Home")
    store.session.favorites = [favorite]
    var ids: [UUID: Int] = [:], steps: [[String: Any]] = []
    func key(_ id: UUID) -> Int { if ids[id] == nil { ids[id] = ids.count }; return ids[id]! }
    func shape(_ layout: PaneLayout) -> String {
        switch layout {
        case .pane(let id): return "p\(key(id))"
        case .split(_,let axis,let f,let a,let b,_): return "\(axis.rawValue):\(f)(\(shape(a)),\(shape(b)))"
        }
    }
    func record(_ action: String, _ arg: Any = "") {
        let tabs = store.session.workspaces[0].tabs.map { tab -> [String: Any] in
            let id = key(tab.id), layout = shape(tab.layout)
            return ["id":id,"layout":layout,"focus":key(tab.focusedPane),"urls":tab.layout.paneIDs.map { id in tab.pages.first { $0.id == id }!.address },"pinned":tab.isPinned,"zoom":store.zoomedPanes[tab.id].map(key) ?? -1]
        }
        steps.append(["action":action,"arg":arg,"tabs":tabs,"active":key(store.selectedTab.id),"reopen":store.canReopenClosed,"recent":store.recentTabOrder().map(key),"highlight":store.tabCycle.map { key($0.target) } ?? -1,"frozen":store.tabCycle?.order.map(key) ?? []])
    }
    record("initial")
    store.newTab(); record("new","bend://start")
    #expect(store.cancelInitialAddressEntry(for:store.selectedTab.focusedPane)); record("cancelEntry")
    store.split(.vertical); record("split","vertical")
    #expect(store.cancelInitialAddressEntry(for:store.selectedTab.focusedPane)); record("cancelEntry")
    store.newTab(address:"bend://guide"); let guide=store.selectedTab.id; record("new","bend://guide")
    store.newTab(address:"bend://history"); record("new","bend://history")
    store.select(base.id); record("select",key(base.id)); store.select(guide); record("select",key(guide))
    store.closeTab(guide); record("closeTab",key(guide)) // right neighbor, not MRU
    store.reopenClosed(); record("reopenClosed")
    store.select(base.id); record("select",key(base.id))
    store.newTab(address:"bend://log",originPageID:base.focusedPane,afterCurrent:true); record("child","bend://log")
    let child=store.selectedTab.id; store.closeTab(child); record("closeTab",key(child)); store.reopenClosed(); record("reopenClosed")
    _ = store.controller(for:store.selectedTab.pages[0])
    store.goBack(from:store.selectedTab.focusedPane); record("back")
    store.reopenClosed(); record("reopenClosed")
    store.split(.horizontal); record("split","horizontal"); let removed=store.selectedTab.focusedPane
    store.closePane(removed); record("closePane",key(removed)); store.split(.vertical); record("split","vertical")
    store.reopenClosed(); record("reopenClosed") // preserve the intervening split
    store.duplicateTab(store.selectedTab.id); record("duplicate",key(child))
    store.openFavorite(favorite.id); record("openFavorite",favorite.address)
    #expect(store.openLocation("https://other.test/",for:store.selectedTab.focusedPane)); record("openLocation","https://other.test/")
    store.openFavorite(favorite.id); record("openFavorite",favorite.address)
    for tab in store.session.workspaces[0].tabs { store.closeTab(tab.id); record("closeTab",key(tab.id)) }
    store.reopenClosed(); record("reopenClosed") // remove the untouched blank replacement
    store.showChangelog(); record("showChangelog")
    store.split(.horizontal); record("split","horizontal")
    store.showHistory(); record("showHistory")
    store.showChatHistory(); record("showChatHistory")
    store.showChangelog(); record("showChangelog") // focus the existing page inside its split
    let anchor = store.selectedTab.id
    store.newTab(address:"bend://guide"); record("new","bend://guide")
    store.setTabPinned(store.selectedTab.id,pinned:true); record("pin",key(store.selectedTab.id))
    store.newTab(address:"bend://history"); record("new","bend://history")
    store.closeTabs(.below,relativeTo:anchor); record("closeGroup",[key(anchor),"below"] as [Any])
    store.reopenClosed(); record("reopenClosed")
    store.newTab(); record("new","bend://start")
    let sourceTab = store.selectedTab.id, a = store.selectedTab.focusedPane
    store.split(.horizontal); record("split","horizontal"); let b = store.selectedTab.focusedPane
    func move(_ pane:UUID,_ target:UUID,_ destination:UUID,_ expected:Bool) {
        let moved = store.movePane(pane,beside:target,edge:.top,in:destination,from:sourceTab)
        #expect(moved == expected); record("movePane",[key(pane),key(target)])
    }
    store.toggleZoom(b); record("toggleZoom",key(b)); move(a,b,sourceTab,false)
    store.toggleZoom(b); record("toggleZoom",key(b)); move(a,b,sourceTab,true)
    store.newTab(); record("new","bend://start")
    let dest = store.selectedTab.id, c = store.selectedTab.focusedPane
    store.select(sourceTab); record("select",key(sourceTab)); move(a,c,dest,false)
    store.select(dest); record("select",key(dest)); move(a,c,dest,true)
    store.split(.vertical); record("split","vertical"); let d = store.selectedTab.focusedPane
    store.toggleZoom(d); record("toggleZoom",key(d))
    store.separatePanes([a,d],from:dest); record("separate",[key(a),key(d)])
    let firstDetached = store.selectedTab.id, workspace = store.session.workspaces[0].id
    #expect(store.detachPane(a,from:firstDetached,into:workspace,relativeTo:dest,after:false))
    record("detachAt",[key(a),key(dest)]) // a single-pane detach onto an insertion slot is a tab reorder
    #expect(store.movePaneToTab(a,from:firstDetached,into:dest)); record("movePaneToTab",[key(a),key(dest)])
    #expect(store.detachPane(a,from:dest,into:workspace)); record("detach",key(a))
    for n in 1...4 {
        let url="https://cycle-\(n).example/"
        store.newTab(address:url); record("new",url)
    }
    func step(_ backward:Bool) { store.cycleRecentTabs(backward:backward); record("cycleStep",backward ? -1 : 1) }
    step(false); step(false); step(true)
    let highlighted = try #require(store.tabCycle?.target)
    store.closeTab(highlighted); record("closeTab",key(highlighted))
    store.cancelTabCycle(); record("cycleFinish",false)
    step(true); step(false); step(false)
    store.endTabCycle(); record("cycleFinish",true)
    try JSONSerialization.data(withJSONObject:steps).write(to:URL(fileURLWithPath:url))
}
