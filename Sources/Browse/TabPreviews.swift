import AppKit
import BrowseCore
import SwiftUI
import WebKit

/// The session already persists the split tree. Keep its disposable page pixels
/// separate so opening a window never has to decode thumbnails.
struct PreviewShot: Codable, Sendable {
    let address: String
    let title: String
    let jpeg: Data
}

@MainActor
final class TabPreviewCache {
    private static let io = DispatchQueue(label: "Bend.tab-previews", qos: .utility)
    private let directory: URL?
    private var privateShots: [UUID: PreviewShot] = [:]
    private var requests: [UUID: UUID] = [:]
    private var members: Set<UUID> = []

    init(sessionFile: URL, isPrivate: Bool) {
        directory = isPrivate ? nil : sessionFile.deletingPathExtension().appendingPathExtension("previews")
    }

    func reconcile(_ pages: Set<UUID>, restoring: Bool = false) {
        let removed = members.subtracting(pages)
        members = pages
        for id in removed {
            requests[id] = nil
            privateShots[id] = nil
        }
        guard let directory, restoring || !removed.isEmpty else { return }
        Self.io.async {
            let fm = FileManager.default
            if restoring {
                for file in (try? fm.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? [] {
                    if let id = UUID(uuidString: file.lastPathComponent), !pages.contains(id) { try? fm.removeItem(at: file) }
                }
            } else {
                for id in removed { try? fm.removeItem(at: directory.appendingPathComponent(id.uuidString)) }
            }
        }
    }

    func clear() {
        requests.removeAll(); privateShots.removeAll()
        if let directory { Self.io.async { try? FileManager.default.removeItem(at: directory) } }
    }

    func save(_ shot: PreviewShot, for id: UUID) {
        requests[id] = nil
        guard members.contains(id) else { return }
        guard let directory else { privateShots[id] = shot; return }
        Self.io.async {
            let fm = FileManager.default
            do {
                try fm.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
                let encoder = PropertyListEncoder()
                encoder.outputFormat = .binary
                try encoder.encode(shot).write(to: directory.appendingPathComponent(id.uuidString), options: .atomic)
            } catch { /* Best-effort cache; never interrupt browsing. */ }
        }
    }

    func read(_ pages: [Page]) async -> [UUID: PreviewShot] {
        guard let directory else { return privateShots.filter { id, shot in pages.contains { $0.id == id && $0.address == shot.address } } }
        return await withCheckedContinuation { continuation in
            Self.io.async {
                var found: [UUID: PreviewShot] = [:]
                for page in pages {
                    if let data = try? Data(contentsOf: directory.appendingPathComponent(page.id.uuidString)),
                       let shot = try? PropertyListDecoder().decode(PreviewShot.self, from: data), shot.address == page.address {
                        found[page.id] = shot
                    }
                }
                continuation.resume(returning: found)
            }
        }
    }

    func capture(_ page: Page, controller: PageController) {
        let web = controller.webView
        guard !controller.isStartPage, controller.error == nil, web.window != nil,
              !web.isHiddenOrHasHiddenAncestor, let url = web.url, url.absoluteString == page.address else { return }
        let rect = (web.superview as? WebSurfaceHost)?.snapshotContentRect ?? web.bounds
        guard rect.width > 0, rect.height > 0 else { return }
        let token = UUID(), id = page.id
        requests[id] = token
        let config = WKSnapshotConfiguration()
        config.rect = rect
        config.afterScreenUpdates = false
        config.snapshotWidth = NSNumber(value: min(1, 512 / max(rect.width, rect.height)) * rect.width)
        let title = controller.title
        web.takeSnapshot(with: config) { [weak self, weak web] image, _ in
            guard let self, requests[id] == token else { return }
            requests[id] = nil
            guard web?.url == url, let data = image?.tiffRepresentation,
                  let jpeg = NSBitmapImageRep(data: data)?.representation(using: .jpeg, properties: [.compressionFactor: 0.72]) else { return }
            save(PreviewShot(address: page.address, title: title, jpeg: jpeg), for: id)
        }
    }
}

private struct TabPreviewCard: View {
    let store: BrowserStore
    let tab: BrowserTab
    let layout: PaneLayout
    let viewport: CGSize
    let shots: [UUID: PreviewShot]
    let size: CGSize

    var body: some View {
        let scale = size.width / viewport.width
        ZStack(alignment: .topLeading) {
                ForEach(PaneGeometry(layout: layout, viewport: viewport).panes) { pane in
                    if let page = tab.pages.first(where: { $0.id == pane.id }) {
                        let rect = pane.frame.intersection(CGRect(origin: .zero, size: viewport))
                        if !rect.isEmpty {
                            GeometryReader { geo in
                                    if let jpeg = shots[page.id]?.jpeg, let image = NSImage(data: jpeg) {
                                        Image(nsImage: image).resizable().scaledToFill()
                                            .frame(width: geo.size.width, height: geo.size.height, alignment: .top).clipped()
                                    } else if AddressResolver.nativePageTitle(page.address) != nil {
                                        NativePageBody(store: store, address: page.address, navigate: { _ in }, focus: {})
                                            .frame(width: geo.size.width / scale, height: geo.size.height / scale)
                                            .scaleEffect(scale, anchor: .topLeading)
                                            .allowsHitTesting(false)
                                    } else {
                                        Image(systemName: "rectangle").foregroundStyle(.secondary)
                                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                                    }
                            }
                            .frame(width: rect.width * scale, height: rect.height * scale)
                            .overlay(alignment: .topLeading) {
                                Text(shots[page.id]?.title ?? AddressResolver.nativePageTitle(page.address) ?? page.address)
                                    .font(.system(size: 9)).lineLimit(1)
                                    .foregroundStyle(.white).padding(.horizontal, 3).padding(.vertical, 1)
                                    .background(.black.opacity(0.65), in: RoundedRectangle(cornerRadius: 3))
                            }
                            .background(.white.opacity(0.08)).clipShape(RoundedRectangle(cornerRadius: 3))
                            .offset(x: rect.minX * scale, y: rect.minY * scale)
                        }
                    }
                }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .padding(9)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
        .preferredColorScheme(.dark)
    }
}

struct TabPreviewAnchor: View {
    static let sidebarSpace = "TabPreviewSidebar"
    let store: BrowserStore
    let tab: BrowserTab
    let hovered: Bool
    var body: some View {
        GeometryReader { geometry in
            TabPreviewRowAnchor(store: store, id: tab.id, hovered: hovered,
                leftInset: geometry.frame(in: .named(Self.sidebarSpace)).minX)
        }
    }
}

private struct TabPreviewRowAnchor: NSViewRepresentable {
    let store: BrowserStore
    let id: UUID
    let hovered: Bool
    let leftInset: CGFloat
    func makeNSView(context: Context) -> TabPreviewAnchorView { TabPreviewAnchorView() }
    func updateNSView(_ view: TabPreviewAnchorView, context: Context) {
        view.leftInset = leftInset
        view.update(store: store, id: id, hovered: hovered)
    }
    static func dismantleNSView(_ view: TabPreviewAnchorView, coordinator: ()) { view.cancel() }
}

@MainActor
final class TabPreviewHoverSession {
    private weak var owner: TabPreviewAnchorView?
    private var showing = false
    private var warmUntil: ContinuousClock.Instant?

    func enter(_ anchor: TabPreviewAnchorView) -> Bool {
        let warm = showing || warmUntil.map { $0 > .now } == true
        owner?.cancel()
        owner = anchor
        showing = warm
        warmUntil = nil
        return warm
    }

    func presented(_ anchor: TabPreviewAnchorView) {
        if owner === anchor { showing = true }
    }

    func leave(_ anchor: TabPreviewAnchorView, crossingGap: Bool) {
        guard owner === anchor else { return }
        // Adjacent rows have a gutter; their exit and entry need not arrive in the same event.
        warmUntil = crossingGap && showing ? .now.advanced(by: .milliseconds(1500)) : nil
        owner = nil
        showing = false
    }
}

@MainActor
final class TabPreviewAnchorView: NSView {
    var leftInset: CGFloat = 0
    private weak var session: TabPreviewHoverSession?
    private var hoverID: UUID?
    private var task: Task<Void, Never>?
    private(set) var panel: NSPanel?
    private var monitor: Any?
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        if window == nil { cancel() }
    }

    func update(store: BrowserStore, id: UUID, hovered: Bool) {
        guard hovered else {
            if hoverID != nil { session?.leave(self, crossingGap: true); cancel() }
            return
        }
        guard hoverID != id else { return }
        cancel()
        hoverID = id
        guard let window, window.isVisible, NSEvent.pressedMouseButtons == 0 else { return }
        session = store.previewHover
        let warm = store.previewHover.enter(self)
        NotificationCenter.default.addObserver(self, selector: #selector(stopShowing), name: NSWindow.didResignKeyNotification, object: window)
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .keyDown, .scrollWheel]) { [weak self] event in
            self?.stopShowing()
            return event
        }
        task = Task { @MainActor [weak self, weak store] in
            if !warm {
                do { try await Task.sleep(for: .seconds(1)) } catch { return }
            }
            guard let self, let store, let tab = store.session.workspaces.flatMap(\.tabs).first(where: { $0.id == id }) else { return }
            let shots = await store.tabPreviews.read(tab.pages)
            guard !Task.isCancelled, hoverID == id, self.window === window, window.isVisible,
                  !isHiddenOrHasHiddenAncestor, !visibleRect.isEmpty, let screen = window.screen ?? NSScreen.main else { return }
            let viewport = store.previewHost?.bounds.size ?? window.contentLayoutRect.size
            guard viewport.width > 0, viewport.height > 0 else { return }
            let scale = min(310 / viewport.width, 225 / viewport.height)
            let size = CGSize(width: viewport.width * scale, height: viewport.height * scale)
            let card = NSHostingView(rootView: TabPreviewCard(store: store, tab: tab,
                layout: store.zoomedPanes[id].map(PaneLayout.pane) ?? tab.layout, viewport: viewport, shots: shots, size: size))
            let popup = DetachedDragPanel(contentRect: NSRect(origin: .zero, size: card.fittingSize),
                styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            popup.contentView = card
            popup.backgroundColor = .clear; popup.isOpaque = false; popup.hasShadow = true
            popup.isReleasedWhenClosed = false; popup.ignoresMouseEvents = true
            let row = window.convertToScreen(convert(bounds, to: nil)), area = screen.visibleFrame
            let sidebarLeft = row.minX - leftInset
            // On the canvas side of a docked sidebar, the visible pane border
            // starts one pane inset beyond the sidebar's layout bounds.
            let rightMargin = Chrome.sidebarHorizontalInset + (store.sidebarVisible && store.sidebarSide == .left ? Chrome.paneInset : 0)
            let leftMargin = Chrome.sidebarHorizontalInset + (store.sidebarVisible && store.sidebarSide == .right ? Chrome.paneInset : 0)
            let right = sidebarLeft + store.sidebarWidth + rightMargin
            let left = sidebarLeft - popup.frame.width - leftMargin
            let x = right + popup.frame.width <= area.maxX || left < area.minX ? right : left
            popup.setFrameOrigin(NSPoint(x: max(area.minX, min(x, area.maxX - popup.frame.width)),
                                         y: max(area.minY, min(row.maxY - popup.frame.height, area.maxY - popup.frame.height))))
            panel = popup
            window.addChildWindow(popup, ordered: .above)
            popup.orderFront(nil)
            session?.presented(self)
        }
    }

    @objc private func stopShowing() {
        session?.leave(self, crossingGap: false)
        session = nil
        task?.cancel(); task = nil
        if let monitor { NSEvent.removeMonitor(monitor); self.monitor = nil }
        NotificationCenter.default.removeObserver(self, name: NSWindow.didResignKeyNotification, object: nil)
        if let panel { panel.parent?.removeChildWindow(panel); panel.close(); self.panel = nil }
    }
    func cancel() { stopShowing(); hoverID = nil }
}
