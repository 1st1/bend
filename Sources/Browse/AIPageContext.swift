import AppKit
import WebKit
import AI

// @lat: [[lat.md/architecture/ai#Selection and screenshots]]
extension PageController {
    func selectedPageText() async throws -> String {
        try await pageSelection(includeEditable: false).text
    }

    func pageSelection(includeEditable: Bool) async throws -> (text: String, needsApproval: Bool) {
        guard !isPrivate, !isStartPage, ["http", "https"].contains(webView.url?.scheme ?? "") else { return ("", false) }
        let result = try await webView.callAsyncJavaScript(#"""
            \#(PaneChatTools.sensitiveFieldScript)
            const empty = {text: '', editable: false};
            const withheld = {text: '', editable: true};
            function capture(text, editable) {
                text = text.trim();
                if (text.length > 24000) throw new Error('Select less text (maximum 24000 characters).');
                return text ? {text, editable} : empty;
            }
            const active = document.activeElement;
            if (active?.matches('input, textarea')) {
                const start = active.selectionStart, end = active.selectionEnd;
                if (start == null || end == null || start === end) return empty;
                if (!includeEditable) return withheld;
                if (isSensitiveField(active)) return empty;
                return capture(active.value.slice(start, end), true);
            }
            const selection = getSelection();
            if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return empty;
            const range = selection.getRangeAt(0);
            if (range.collapsed || range.startContainer.getRootNode() !== document ||
                range.endContainer.getRootNode() !== document) return empty;
            // Reject shadow selections retargeted to a host. Use rendered text,
            // rather than Range.toString(), which can include hidden descendants.
            const composed = selection.getComposedRanges?.()[0];
            if (composed && (composed.startContainer !== range.startContainer ||
                composed.endContainer !== range.endContainer || composed.startOffset !== range.startOffset ||
                composed.endOffset !== range.endOffset)) return empty;
            const root = range.commonAncestorContainer;
            const rootElement = root.nodeType === Node.ELEMENT_NODE ? root : root.parentElement;
            const field = rootElement?.closest('input, textarea');
            if (field && isSensitiveField(field)) return includeEditable ? empty : withheld;
            const controls = 'form, input, textarea, select, button, [role="textbox"]';
            let editable = document.designMode === 'on' || !!rootElement?.closest(controls);
            // Inspect only the intersecting subtree. Text inherits WebKit's effective
            // editing style, including CSS editors and explicit read-only islands.
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
                acceptNode: node => range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
            });
            for (let node = root; node; node = walker.nextNode()) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    if (node.matches('iframe')) return empty;
                    if (node.matches('input, textarea') && isSensitiveField(node)) return includeEditable ? empty : withheld;
                    if (node.matches(controls)) editable = true;
                } else if (!editable && node.nodeType === Node.TEXT_NODE && node.parentElement) {
                    const modify = getComputedStyle(node.parentElement).webkitUserModify;
                    editable = modify === 'read-write' || modify === 'read-write-plaintext-only';
                }
            }
            if (editable && !includeEditable) return withheld;
            return capture(selection.toString(), editable);
            """#,
            arguments: ["includeEditable": includeEditable], in: nil, contentWorld: .defaultClient)
        guard let fields = result as? [String: Any], let text = fields["text"] as? String,
              let editable = fields["editable"] as? Bool else { return ("", false) }
        return (text, editable)
    }

    func visiblePageScreenshot() async throws -> Data {
        guard !isPrivate, !isStartPage, let window = webView.window, window.isVisible,
              !window.isMiniaturized, !webView.isHiddenOrHasHiddenAncestor,
              !webView.visibleRect.isEmpty else { throw AIError.configuration("The webpage pane must be visible to share a screenshot.") }
        let config = WKSnapshotConfiguration()
        config.rect = webView.visibleRect
        config.snapshotWidth = NSNumber(value: min(1440, config.rect.width))
        let image = try await webView.takeSnapshot(configuration: config)
        guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
              let data = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.8]),
              data.count <= 4_000_000 else { throw AIError.configuration("The screenshot could not be captured within the size limit.") }
        return data
    }
}
