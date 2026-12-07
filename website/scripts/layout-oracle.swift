// Test executable linked with the unmodified Sources/BrowseCore declarations.
import CoreGraphics
import Foundation

@main enum LayoutOracle {
    static func main() throws {
        var samples: [[String: Any]] = []
        func json<T: Encodable>(_ value: T) throws -> Any {
            try JSONSerialization.jsonObject(with: JSONEncoder().encode(value), options: .fragmentsAllowed)
        }
        for size in [CGSize.zero, CGSize(width: 971, height: 317), CGSize(width: 237, height: 839)] {
            for x in [-0.01, 0, 0.25, 0.5, 0.75, 0.999, 1] {
                for y in [-0.01, 0, 0.25, 0.5, 0.75, 0.999, 1] {
                    let p = CGPoint(x: size.width*x, y: size.height*y)
                    let edge = PaneDropEdge.at(p, in: size)
                    samples.append(["op":"edge", "size":try json(size), "point":try json(p),
                                    "edge":try json(edge?.rawValue), "frame":try json(edge?.preview(in: size))])
                }
            }
        }
        let sourceID = UUID(), rowA = UUID(), rowB = UUID()
        for offset: CGFloat in [0, -41, 41] {
            let clip = CGRect(x: 10, y: 22, width: 200, height: 80)
            let rows = [rowA, sourceID, rowB].enumerated().map { i, id in
                SidebarDragRow(id: id, frame: CGRect(x: 10,y: i*41,width: 200,height: 34),clip: clip,offset: id == rowA ? offset : 0)
            }
            let input = try rows.map { r -> [String:Any] in ["id":r.id.uuidString,"frame":try json(r.frame),"clip":try json(r.clip),"offset":r.offset] }
            for x:CGFloat in [9,10,205,210] {
                for y:CGFloat in [0,22,24,25,31,34,40,66,81,86,95,101,120] {
                    let point = CGPoint(x:x,y:y), hit = SidebarDragPolicy.tabPlacement(rows:rows,point:point,source:sourceID)
                    samples.append(["op":"tabPlacement","source":sourceID.uuidString,"point":try json(point),"rows":input,
                                    "kind":try json(hit?.kind.rawValue),"id":try json(hit?.id),"frame":try json(hit?.frame)])
                }
            }
        }
        // Carry the previous insertion across events. A release at the same
        // point must retain the gap; removal of its anchor must invalidate it.
        for removed in [false,true] {
            var held:SidebarDragHit?, events:[[String:Any]]=[]
            let clip=CGRect(x:10,y:12,width:200,height:101)
            for (i,p) in [CGPoint(x:80,y:42),CGPoint(x:80,y:58),CGPoint(x:80,y:58),CGPoint(x:225,y:58),CGPoint(x:80,y:58),CGPoint(x:80,y:115)].enumerated() {
                let rows=[rowA,sourceID,rowB].enumerated().compactMap { n,id -> SidebarDragRow? in
                    if removed && i>=2 && id==sourceID { return nil }
                    return SidebarDragRow(id:id,frame:CGRect(x:10,y:n*41,width:200,height:34),clip:clip,offset:0)
                }
                let hit=SidebarDragPolicy.panePlacement(rows:rows,point:p,spacing:7,stride:41,held:held)
                let input=try rows.map { r -> [String:Any] in ["id":r.id.uuidString,"frame":try json(r.frame),"clip":try json(r.clip),"offset":0] }
                events.append(["rows":input,"point":try json(p),"kind":try json(hit?.kind.rawValue),"id":try json(hit?.id),"frame":try json(hit?.frame)])
                held=hit?.kind == .join ? nil : hit
            }
            samples.append(["op":"paneSequence","events":events])
        }
        for mask in 0..<8 {
            let flags=(0..<3).map { mask & (1 << $0) != 0 }
            samples.append(["op":"tearOffRoute","flags":flags,"ok":SidebarDragPolicy.permitsTearOff(available:flags[0],onDesktop:flags[1],overWindow:flags[2])])
        }
        for mask in 0..<32 {
            let flags=(0..<5).map { mask & (1 << $0) != 0 }
            samples.append(["op":"paneCanvas","flags":flags,"ok":SidebarDragPolicy.acceptsPaneCanvas(
                source:sourceID,target:flags[0] ? sourceID : rowA,selectedHost:flags[1],zoomed:flags[2],sourceExists:flags[3],targetExists:flags[4])])
        }
        for mask in 0..<8 {
            let a=mask&1 != 0, b=mask&2 != 0, c=mask&4 != 0
            let delay=SidebarDragPolicy.paneHoverDelay(target:rowA, source:a ? rowA : sourceID, selected:b ? rowA : rowB, sameWindow:c)
            samples.append(["op":"paneHover","flags":[a,b,c],"delay":try json(delay),"accept":SidebarDragPolicy.acceptsPaneHover(stillTracking:a,sameTarget:b,targetExists:c)])
        }
        for from in -1..<4 { for target in -1..<4 { for after in [false,true] {
            let offsets=(0..<4).map { SidebarDragPolicy.slotOffset(index:$0,source:from,target:target,after:after) }
            samples.append(["op":"tabOffsets","sourceIndex":from,"targetIndex":target,"after":after,"offsets":offsets])
        } } }
        samples.append(["op":"tabPlacement","source":sourceID.uuidString,"point":[0,0],"rows":[],"kind":NSNull(),"id":NSNull(),"frame":NSNull()])
        for returning in [false,true] {
            let target = returning ? sourceID : rowA
            for mask in 0..<128 {
                let yes:(Int)->Bool = { mask & (1 << $0) != 0 }
                let pending: UUID? = yes(0) ? target : nil, selected = yes(4) ? rowA : rowB, join:UUID? = yes(5) ? rowA : nil
                let accept = SidebarDragPolicy.acceptsHover(target:target,pending:pending,source:sourceID,tracking:yes(1),sourceExists:yes(2),
                    sameWindow:yes(3),selected:selected,previewed:rowA,join:join,targetExists:yes(6))
                let args:[Any] = [target.uuidString,try json(pending),sourceID.uuidString,yes(1),yes(2),yes(3),selected.uuidString,rowA.uuidString,try json(join),yes(6)]
                samples.append(["op":"tabHover","args":args,"accept":accept,"armed":try json(SidebarDragPolicy.hoverTarget(join:join,source:sourceID,sameWindow:yes(3),selected:selected,previewed:rowA))])
            }
        }
        let a = Page(), b = Page(), c = Page(), d = Page(), e = Page()
        var dest = BrowserTab(pages: [a,b,c])
        dest.layout = .split(id: UUID(), axis: .horizontal, fraction: 0.61,
            first: .pane(a.id), second: .split(id: UUID(), axis: .vertical, fraction: 0.5,
                first: .pane(b.id), second: .pane(c.id)), isAutomatic: false)
        for single in [false,true] { for (active,last) in [(false,false),(true,false),(true,true)] {
            var donor = BrowserSession()
            let neighbor = BrowserTab(pages:[d]); var original = single ? neighbor : dest
            original.commandClickPaneID = single ? nil : b.id
            let spare=BrowserTab(pages:[e]); donor.workspaces=[Workspace(name:"Tabs",tabs:last ? [original] : [original,spare])]
            donor.selectedTab = active ? original.id : spare.id
            for pane in [nil,original.pages.first?.id,UUID()] as [UUID?] {
                var src=donor, dst=BrowserSession();let blank=BrowserTab();dst.workspaces=[Workspace(name:"Tabs",tabs:[blank])];dst.selectedTab=blank.id
                let incoming=original.windowPayload(paneID:pane)
                let ok=incoming.map { dst.acceptsWindowPayload($0) && dst.installInBlankWindow($0) && src.releaseWindowPayload(original.id,paneID:pane) && src.isValid && dst.isValid } ?? false
                samples.append(["op":"windowOwnership","initial":try json(donor),"tab":original.id.uuidString,"pane":try json(pane),"ok":ok,
                    "movesWindow":donor.transfersLastTab(original,paneID:pane),"source":try json(src),"destination":try json(dst)])
            }
        } }
        let source = BrowserTab(pages: [d,e])
        var selection = BrowserSession()
        selection.workspaces = [Workspace(name:"Selection",tabs:[source,dest])]
        selection.selectedTab = source.id
        var previous = [UUID(),source.id]
        let start = previous
        var selections: [[String:Any]] = []
        for target in [dest.id, UUID(), dest.id, source.id] {
            let accepted = selection.selectExistingTab(target)
            previous = selection.selectionHistory(previous)
            selections.append(["target":target.uuidString,"accepted":accepted,"selected":selection.selectedTab.uuidString,"order":try json(previous)])
        }
        samples.append(["op":"selectionSequence","tabs":try json([source.id,dest.id]),"initial":try json(start),"events":selections])
        for w in [0.0, 339.49, 339.5, 340, 346, 685, 686, 1200] {
            for h in [0.0, 239.49, 239.5, 240, 485, 486, 800] {
                let size = CGSize(width:w,height:h), g = PaneGeometry(layout:dest.layout,viewport:size)
                let regions = try g.overflowRegions(layout:dest.layout,in:size).map {
                    ["paneIDs":try json($0.paneIDs),"frame":try json($0.frame)]
                }
                samples.append(["op":"overflow","layout":try json(dest.layout),"size":try json(size),
                                "regions":regions,"clipped":try json(g.clippedPaneIDs(in:size))])
            }
        }
        for target in [a.id,c.id,UUID()] {
            func edit(_ op:String, _ result:PaneLayout?, edge:PaneDropEdge = .right, incoming:PaneLayout = source.layout) throws {
                samples.append(["op":op,"layout":try json(dest.layout),"source":try json(incoming),
                                "target":target.uuidString,"edge":edge.rawValue,"result":try json(result)])
            }
            try edit("remove",dest.layout.removing(target))
            try edit("split",dest.layout.splitting(target,with:d.id,axis:.vertical),incoming:.pane(d.id))
            for edge in PaneDropEdge.allCases {
                try edit("insert",dest.layout.inserting(source.layout,beside:target,edge:edge),edge:edge)
                try edit("insert",dest.layout.inserting(.pane(b.id),beside:target,edge:edge),edge:edge,incoming:.pane(b.id))
                try edit("move",dest.layout.moving(c.id,beside:target,edge:edge),edge:edge,incoming:.pane(c.id))
                var session = BrowserSession()
                session.workspaces = [Workspace(name:"fixture",tabs:[dest,source])]
                precondition(session.joinTabs(source.id,into:dest.id,edge:edge))
                try edit("join",session.workspaces[0].tabs[0].layout,edge:edge)
            }
        }
        // Compare transactions as a sequence: returning to the source tab must
        // preserve an unfocused sibling, even when it isn't the first leaf.
        dest.focusedPane = c.id
        let spare = BrowserTab()
        var session = BrowserSession()
        session.workspaces = [Workspace(name:"fixture",tabs:[dest,source,spare])]
        session.selectedTab = dest.id
        let initial = try json(session)
        let workspace = session.workspaces[0].id
        var steps: [[String:Any]] = []
        func record(_ action:[String:Any]) throws {
            steps.append(["action":action,"expected":try json(session)])
        }
        func move(_ page:Page, _ from:BrowserTab, _ target:Page, _ to:BrowserTab, _ edge:PaneDropEdge) throws {
            if session.selectedTab != to.id { session.selectedTab = to.id; try record(["type":"select","id":to.id.uuidString]) }
            precondition(session.transferPane(page.id,from:from.id,beside:target.id,in:to.id,edge:edge))
            try record(["type":"movePane","from":page.id.uuidString,"to":target.id.uuidString,"edge":edge.rawValue])
        }
        func detach(_ page:Page, from:UUID, anchor:UUID?, after:Bool) throws -> UUID? {
            let id = session.detachPane(page.id,from:from,into:workspace,title:"Detached",relativeTo:anchor,after:after)
            var action:[String:Any] = ["type":"detach","id":page.id.uuidString,"after":after]
            if let anchor { action["anchor"] = anchor.uuidString }
            try record(action)
            return id
        }
        try move(b,dest,d,source,.bottom)
        try move(c,dest,e,source,.left)
        _ = try detach(a,from:dest.id,anchor:nil,after:false) // already detached
        _ = try detach(b,from:source.id,anchor:UUID(),after:true) // invalid insertion anchor
        try move(a,dest,b,source,.right) // removes the emptied tab
        let after = try detach(e,from:source.id,anchor:spare.id,after:true)!
        let before = try detach(c,from:source.id,anchor:source.id,after:false)!
        precondition(session.joinTabs(after,into:before,beside:c.id,edge:.top))
        try record(["type":"joinTabs","from":after.uuidString,"to":before.uuidString,"pane":c.id.uuidString,"edge":"top"])
        precondition(session.joinTabs(before,into:source.id))
        try record(["type":"joinTabs","from":before.uuidString,"to":source.id.uuidString])
        _ = try detach(d,from:source.id,anchor:nil,after:false)
        samples.append(["op":"transactions","initial":initial,"steps":steps])
        FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:samples))
    }
}
