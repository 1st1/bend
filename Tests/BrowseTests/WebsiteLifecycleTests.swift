import AppKit
import Testing
import BrowseCore
import WebKit
@testable import Browse

@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_LEGACY_STACK_TRACE"] != nil))
@MainActor func websiteLegacyStackTrace() async throws {
    _ = NSApplication.shared
    let path = try #require(ProcessInfo.processInfo.environment["BEND_LEGACY_STACK_TRACE"])
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at:root) }
    let server = try await ExtensionHTTPFixture.start()
    defer { server.listener.cancel() }
    let origin = "http://127.0.0.1:\(server.port)", file = root.appendingPathComponent("session.json")
    let addresses = [origin+"/a","bend://history",origin+"/c"]
    let json = JSONEncoder(); json.dateEncodingStrategy = .secondsSince1970
    func visits(_ store:BrowserStore) throws -> Any {
        try JSONSerialization.jsonObject(with:json.encode(store.history.visits))
    }
    func wait(_ done:()->Bool) async throws {
        for _ in 0..<200 where !done() {try await Task.sleep(for:.milliseconds(50))}
        try #require(done())
    }
    let saved:Any
    do {
        let store=BrowserStore(sessionFile:file,persistentExtensions:false)
        defer {store.stopWindow()}
        await store.historyLoad?.value
        let tab=BrowserTab();store.session.workspaces=[Workspace(name:"Tabs",tabs:[tab])];store.select(tab.id)
        let live=store.controller(for:tab.pages[0])
        for address in addresses {
            live.navigate(address)
            if !address.hasPrefix("bend:"){try await wait {store.history.visits.first?.url == address && !live.webView.isLoading}}
        }
        store.save(includingNavigationHistory:true);store.saveHistory()
        saved=try visits(store)
    }
    let store=BrowserStore(sessionFile:file,persistentExtensions:false)
    defer {store.stopWindow()}
    await store.historyLoad?.value
    let disk=try visits(store), page=store.selectedTab.pages[0]
    let before=store.history.visits.first?.date
    let live=store.controller(for:page)
    // No adjacent entry to archive: WebKit actually reloads C. Observe that
    // completion separately from reading the saved session and history.
    try await wait {store.history.visits.first?.date != before && !live.webView.isLoading}
    var steps:[[String:Any]]=[]
    for event in ["mounted","back","forward"] {
        if event=="back"{store.goBack(from:page.id)}
        if event=="forward"{live.webView.goForward()}
        let list=live.webView.backForwardList
        steps.append(["event":event,"address":live.address,"canBack":store.canGoBack(from:page.id),"canForward":live.webView.canGoForward,
            "back":list.backItem?.url.absoluteString as Any? ?? NSNull(),"forward":list.forwardItem?.url.absoluteString as Any? ?? NSNull(),"visits":try visits(store)])
    }
    try JSONSerialization.data(withJSONObject:["addresses":addresses,"saved":saved,"disk":disk,"steps":steps]).write(to:URL(fileURLWithPath:path))
}

@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_SITE_CLEAR_TRACE"] != nil))
@MainActor func websiteSiteClearTrace() async throws {
    _ = NSApplication.shared
    let path = try #require(ProcessInfo.processInfo.environment["BEND_SITE_CLEAR_TRACE"])
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at:root) }
    var windows = BrowserWindows(root:root,persistentExtensions:false)
    windows.restore(show:false)
    let source = try #require(windows.active).store
    let secondary = windows.newWindow(show:false).store
    await source.historyLoad?.value
    let hosts = ["example.co.uk","docs.example.co.uk","shop.example.co.uk","notexample.co.uk","example.co.uk.invalid",
                 "a.github.io","b.github.io","a.test.ck","b.test.ck","www.ck","deep.www.ck"]
    let urls = hosts.map { "https://\($0)/visited" }
    for (i,url) in urls.enumerated() {
        source.recordVisit(url:url,title:hosts[i],at:Date(timeIntervalSince1970:Double(100+i)))
        secondary.recordHistoryChoice(url:url,query:"visited")
    }
    var steps:[[String:Any]] = []
    let encoder = JSONEncoder()
    encoder.dateEncodingStrategy = .secondsSince1970
    func record(_ event:String) throws {
        let views = try windows.windows.map { try JSONSerialization.jsonObject(with:encoder.encode($0.store.history)) }
        steps.append(["event":event,"views":views])
    }
    try record("seed")
    let dataStore = WKWebsiteDataStore.nonPersistent()
    var remaining = Set(hosts)
    for (target,removed) in [("bend://docs.example.co.uk",[]),("http://docs.example.co.uk:8080/page",Array(hosts[0...2])),
                             ("https://nested.a.github.io",["a.github.io"]),("https://a.test.ck",["a.test.ck"]),
                             ("https://deep.www.ck",["www.ck","deep.www.ck"])] {
        await secondary.clearWebsiteData(for:try #require(URL(string:target)),in:dataStore)
        remaining.subtract(removed)
        #expect(Set(source.history.visits.map(\.title)) == remaining)
        try record(target)
    }
    windows.prepareToQuit(); for w in windows.windows { w.window.close() }
    windows = BrowserWindows(root:root,persistentExtensions:false); windows.restore(show:false)
    defer { windows.prepareToQuit(); for w in windows.windows { w.window.close() } }
    try #require(windows.windows.count == 2)
    await windows.windows[0].store.historyOwner.historyLoad?.value
    try record("reload")
    try JSONSerialization.data(withJSONObject:steps).write(to:URL(fileURLWithPath:path))
}

@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_LINK_BACK_TRACE"] != nil))
@MainActor func websiteLinkBackTrace() async throws {
    _ = NSApplication.shared
    let path = try #require(ProcessInfo.processInfo.environment["BEND_LINK_BACK_TRACE"])
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let store = BrowserStore(sessionFile:root.appendingPathComponent("session.json"), persistentExtensions:false)
    defer { store.stopWindow(); try? FileManager.default.removeItem(at:root) }
    let server = try await ExtensionHTTPFixture.start()
    defer { server.listener.cancel() }
    await store.historyLoad?.value
    let base = BrowserTab(), opener = base.focusedPane
    store.session.workspaces = [Workspace(name:"Tabs",tabs:[base])]; store.select(base.id)
    let first = "http://127.0.0.1:\(server.port)/first", next = "http://127.0.0.1:\(server.port)/next"
    store.openPane(address:first,toRightOf:opener)
    let child = try #require(store.selectedTab.pages.last), controller = store.controller(for:child)
    var steps:[[String:Any]] = []
    func settle(_ url:String, _ count:Int) async throws {
        for _ in 0..<200 where controller.webView.isLoading || store.history.visits.first?.url != url || store.history.visits.count != count {
            try await Task.sleep(for:.milliseconds(50))
        }
        try #require(store.history.visits.first?.url == url && store.history.visits.count == count)
    }
    func record(_ action:String) {
        let pageID = store.selectedTab.focusedPane
        let live = store.existingController(for:pageID)
        steps.append(["action":action,"address":live?.address ?? store.selectedTab.pages.first(where:{$0.id == pageID})!.address,
            "selected":store.selectedTab.id.uuidString,"focus":pageID.uuidString,
            "tabs":store.session.workspaces.flatMap(\.tabs).map { ["id":$0.id.uuidString,"panes":$0.layout.paneIDs.map(\.uuidString)] as [String:Any] },
            "marker":live?.backItemClosesPage ?? false,"canBack":store.canGoBack(from:pageID),
            "rawBack":live?.webView.canGoBack ?? false,
            "visits":store.history.visits.map { ["url":$0.url,"title":$0.title,"date":$0.date.timeIntervalSince1970] as [String:Any] }])
    }
    try await settle(first,1); try #require(controller.backItemClosesPage); record("linkPane")
    controller.navigate(next); try await settle(next,2); record("navigate")
    store.goBack(from:child.id); try await settle(first,3); try #require(controller.backItemClosesPage); record("back")
    store.setPanePinned(child.id,pinned:true); record("pinPane")
    store.goBack(from:child.id); try #require(store.selectedTab.pages.count == 2); record("back")
    store.setPanePinned(child.id,pinned:false); record("pinPane")
    store.goBack(from:child.id); try #require(store.selectedTab.focusedPane == opener && store.selectedTab.pages.count == 1); record("back")
    try JSONSerialization.data(withJSONObject:["base":base.id.uuidString,"opener":opener.uuidString,"child":child.id.uuidString,"steps":steps]).write(to:URL(fileURLWithPath:path))
}

@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_SHARED_VISITS"] != nil))
@MainActor func websiteSharedVisitsTrace() async throws {
    _ = NSApplication.shared
    let path = try #require(ProcessInfo.processInfo.environment["BEND_SHARED_VISITS"])
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    let fixture = try await ExtensionHTTPFixture.start()
    defer { fixture.listener.cancel() }
    var windows = BrowserWindows(root: root, persistentExtensions: false)
    windows.restore(show: false)
    let source = try #require(windows.active)
    await source.store.historyLoad?.value
    var steps: [[String:Any]] = []
    func record(_ event: String, _ url: String = "") {
        let views = windows.windows.map { context in context.store.history.visits.map {
            ["url":$0.url,"title":$0.title,"date":$0.date.timeIntervalSince1970] as [String:Any]
        } }
        steps.append(["event":event,"url":url,"views":views])
    }
    func navigate(_ store: BrowserStore, _ route: String) async throws {
        let page = try #require(store.selectedTab.pages.first { $0.id == store.selectedTab.focusedPane })
        let url = "http://127.0.0.1:\(fixture.port)/\(route)"
        store.controller(for:page).navigate(url)
        for _ in 0..<200 where store.history.visits.first?.url != url { try await Task.sleep(for:.milliseconds(50)) }
        try #require(store.history.visits.first?.url == url)
        record(route,url)
    }
    try await navigate(source.store,"before")
    source.store.split(.horizontal)
    let dest = try #require(windows.detach(tab:source.store.selectedTab.id,pane:source.store.selectedTab.focusedPane,
        from:source.store,at:.zero))
    record("detach")
    try await navigate(source.store,"source")
    try await navigate(dest.store,"destination")
    // Display history on restore rather than issuing fresh WebKit network loads.
    for w in windows.windows { w.store.controller(for:w.store.selectedTab.pages[0]).navigate("bend://history") }
    windows.prepareToQuit(); for w in windows.windows { w.window.close() }
    windows = BrowserWindows(root:root,persistentExtensions:false)
    windows.restore(show:false)
    defer { windows.prepareToQuit(); for w in windows.windows { w.window.close() } }
    try #require(windows.windows.count == 2)
    await windows.windows[0].store.historyOwner.historyLoad?.value
    record("reload")
    try JSONSerialization.data(withJSONObject:steps).write(to:URL(fileURLWithPath:path))
}

// Wait on the store's actual WebKit completion, not the requested address.
@Test(.enabled(if: ProcessInfo.processInfo.environment["BEND_VISITS_TRACE"] != nil))
@MainActor func websiteVisitsTrace() async throws {
    _ = NSApplication.shared
    let path = try #require(ProcessInfo.processInfo.environment["BEND_VISITS_TRACE"])
    let fixture = try await ExtensionHTTPFixture.start()
    defer { fixture.listener.cancel() }
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let store = BrowserStore(sessionFile: root.appendingPathComponent("session.json"), persistentExtensions: false)
    defer { store.stopWindow(); try? FileManager.default.removeItem(at: root) }
    await store.historyLoad?.value
    let base = BrowserTab()
    store.session.workspaces = [Workspace(name:"Tabs",tabs:[base])]; store.select(base.id)
    let controller = store.controller(for:base.pages[0])
    let origin = "http://127.0.0.1:\(fixture.port)"
    var steps: [[String:Any]] = []
    func record(_ action: String, _ arg: String = "", expecting count: Int) async throws {
        for _ in 0..<200 where store.history.visits.count < count { try await Task.sleep(for: .milliseconds(50)) }
        try #require(store.history.visits.count == count)
        let visits = store.history.visits.map { ["url":$0.url,"title":$0.title,"date":$0.date.timeIntervalSince1970] as [String:Any] }
        let id = store.selectedTab.focusedPane
        let live = try #require(store.existingController(for:id)), list = live.webView.backForwardList
        steps.append(["action":action,"arg":arg,"visits":visits,"baseSelected":store.session.selectedTab == base.id,
            "address":live.address,"canBack":store.canGoBack(from:id),"canForward":live.webView.canGoForward,
            "backURL":list.backItem?.url.absoluteString as Any? ?? NSNull(),"forwardURL":list.forwardItem?.url.absoluteString as Any? ?? NSNull()])
    }
    controller.navigate(origin+"/a"); try await record("navigate",origin+"/a",expecting:1)
    controller.navigate(origin+"/b"); try await record("navigate",origin+"/b",expecting:2)
    store.newTab(address:origin+"/background",inBackground:true)
    try await record("background",origin+"/background",expecting:3)
    let background = try #require(store.session.workspaces[0].tabs.first { $0.id != base.id })
    store.select(background.id); try await record("selectBackground",expecting:3)
    store.select(base.id); try await record("selectBase",expecting:3)
    store.goBack(from:base.focusedPane); try await record("back",expecting:4)
    controller.webView.goForward(); try await record("forward",expecting:5)
    #expect(!controller.webView.canGoForward)
    controller.webView.goForward(); try await record("forward",expecting:5)
    store.returnToPinnedURL(base.focusedPane); try await record("returnPinned",expecting:5)
    controller.navigate("bend://history"); try await record("navigate","bend://history",expecting:5)
    store.goBack(from:base.focusedPane); try await record("back",expecting:5)
    controller.webView.goForward(); try await record("forward",expecting:5)
    controller.navigate(origin+"/c"); try await record("navigate",origin+"/c",expecting:6)
    store.goBack(from:base.focusedPane); try await record("back",expecting:6)
    controller.webView.goForward(); try await record("forward",expecting:6)
    controller.navigate("bend://guide"); try await record("navigate","bend://guide",expecting:6)
    controller.navigate("bend://history"); try await record("navigate","bend://history",expecting:6)
    try JSONSerialization.data(withJSONObject:steps).write(to:URL(fileURLWithPath:path))
}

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
