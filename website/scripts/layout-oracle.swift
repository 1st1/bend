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
        let a = Page(), b = Page(), c = Page(), d = Page(), e = Page()
        var dest = BrowserTab(pages: [a,b,c])
        dest.layout = .split(id: UUID(), axis: .horizontal, fraction: 0.61,
            first: .pane(a.id), second: .split(id: UUID(), axis: .vertical, fraction: 0.5,
                first: .pane(b.id), second: .pane(c.id)), isAutomatic: false)
        let source = BrowserTab(pages: [d,e])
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
