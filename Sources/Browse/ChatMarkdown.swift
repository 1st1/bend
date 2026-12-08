import SwiftUI
import AppKit
import Markdown

// @lat: [[lat.md/architecture/ai#Markdown messages]]
struct ChatMarkdown: View {
    let source: String
    var streaming = false
    var baseFontSize: CGFloat = CGFloat(BrowserStore.defaultAIBubbleFontSize)

    var body: some View {
        ChatInlineText(text: AttributedString(), document: ChatMarkdownDocument.response(source, streaming: streaming, baseFontSize: baseFontSize))
    }
}

@MainActor enum ChatMarkdownDocument {
    static func response(_ source: String, streaming: Bool, baseFontSize: CGFloat = CGFloat(BrowserStore.defaultAIBubbleFontSize)) -> NSAttributedString {
        let math = ChatMath(source)
        let markdown = ChatStreamingMarkdown.visibleSource(math.markdown, streaming: streaming)
        let result = NSMutableAttributedString(attributedString: render(markdown))
        let scale = baseFontSize / CGFloat(BrowserStore.defaultAIBubbleFontSize)
        if scale != 1 {
            result.enumerateAttribute(.font, in: NSRange(location: 0, length: result.length)) { value, range, _ in
                guard let font = value as? NSFont else { return }
                result.addAttribute(.font, value: NSFontManager.shared.convert(font, toSize: font.pointSize * scale), range: range)
            }
        }
        math.typeset(in: result)
        return result
    }

    static func render(
        _ source: String,
        inlineCodeBackground: NSColor = NSColor.white.withAlphaComponent(0.08),
        codeBlockBackground: NSColor = NSColor.white.withAlphaComponent(0.06),
        allowedLinkSchemes: Set<String> = ["https", "http", "mailto", "bend-pane"],
        requireLinkHost: Bool = false
    ) -> NSAttributedString {
        let output = NSMutableAttributedString()
        func inline(_ node: any Markup) -> AttributedString {
            ChatMarkdownText.inline(node, allowedSchemes: allowedLinkSchemes, requireHost: requireLinkHost)
        }
        func paragraph(_ text: NSAttributedString, indent: CGFloat = 0, marker: String = "") {
            let value = NSMutableAttributedString()
            if !marker.isEmpty { value.append(NSAttributedString(string: marker + "\t", attributes: [.font: NSFont.systemFont(ofSize: 13), .foregroundColor: NSColor.secondaryLabelColor])) }
            value.append(text)
            value.append(NSAttributedString(string: "\n"))
            let style = NSMutableParagraphStyle()
            style.lineSpacing = 3; style.paragraphSpacing = 9
            style.firstLineHeadIndent = indent
            style.headIndent = indent + (marker.isEmpty ? 0 : 18)
            style.tabStops = [NSTextTab(textAlignment: .left, location: indent + 18)]
            style.defaultTabInterval = 110
            value.addAttribute(.paragraphStyle, value: style, range: NSRange(location: 0, length: value.length))
            output.append(value)
        }
        func block(_ node: any Markup, depth: Int = 0, marker: String = "") {
            let indent = CGFloat(depth) * 18
            switch node {
            case let heading as Heading:
                paragraph(ChatInlineText.render(inline(heading), size: heading.level == 1 ? 19 : heading.level == 2 ? 16 : 14, heading: true, inlineCodeBackground: inlineCodeBackground), indent: indent, marker: marker)
            case let list as OrderedList:
                for (index, item) in list.children.enumerated() {
                    for (offset, child) in item.children.enumerated() { block(child, depth: depth + 1, marker: offset == 0 ? "\(Int(list.startIndex) + index)." : "") }
                }
            case let list as UnorderedList:
                for item in list.children {
                    let label = (item as? ListItem)?.checkbox.map { $0 == .checked ? "☑" : "☐" } ?? "•"
                    for (offset, child) in item.children.enumerated() { block(child, depth: depth + 1, marker: offset == 0 ? label : "") }
                }
            case let quote as BlockQuote:
                for child in quote.children { block(child, depth: depth + 1, marker: "│") }
            case let code as CodeBlock:
                paragraph(NSAttributedString(string: code.code.trimmingCharacters(in: .newlines), attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12, weight: .regular), .foregroundColor: NSColor.labelColor, .backgroundColor: codeBlockBackground]), indent: indent, marker: marker)
            case let table as Markdown.Table:
                let rows = ([table.head as any Markup] + Array(table.body.children)).map { $0.children.map(inline) }
                let columns = table.maxColumnCount
                guard columns > 0 else { break }
                let grid = NSTextTable()
                grid.numberOfColumns = columns
                grid.layoutAlgorithm = .fixedLayoutAlgorithm
                grid.setValue(100, type: .percentageValueType, for: .width)
                grid.collapsesBorders = true
                // Give descriptive columns more room without letting one long cell dominate.
                let weights = (0..<columns).map { col -> CGFloat in
                    let length = rows.compactMap { col < $0.count ? $0[col].characters.prefix(80).count : nil }.max() ?? 0
                    return sqrt(CGFloat(min(80, max(12, length))))
                }
                let total = weights.reduce(0, +)
                for (r, row) in rows.enumerated() {
                    for col in 0..<columns {
                        let cell = NSTextTableBlock(table: grid, startingRow: r, rowSpan: 1, startingColumn: col, columnSpan: 1)
                        cell.setValue(100 * weights[col] / total, type: .percentageValueType, for: .width)
                        cell.setWidth(5, type: .absoluteValueType, for: .padding)
                        cell.setWidth(0.5, type: .absoluteValueType, for: .border)
                        cell.setBorderColor(.separatorColor)
                        if r == 0 { cell.backgroundColor = .quaternaryLabelColor }
                        let style = NSMutableParagraphStyle()
                        style.textBlocks = [cell]
                        style.lineSpacing = 2
                        switch table.columnAlignments[col] {
                        case .right: style.alignment = .right
                        case .center: style.alignment = .center
                        default: style.alignment = .left
                        }
                        let content = col < row.count ? row[col] : AttributedString()
                        let value = NSMutableAttributedString(attributedString: ChatInlineText.render(content, size: 12, heading: r == 0, inlineCodeBackground: inlineCodeBackground))
                        value.append(NSAttributedString(string: "\n"))
                        value.addAttribute(.paragraphStyle, value: style, range: NSRange(location: 0, length: value.length))
                        output.append(value)
                    }
                }
            case is ThematicBreak: paragraph(NSAttributedString(string: "────────", attributes: [.foregroundColor: NSColor.separatorColor]))
            case let html as HTMLBlock: paragraph(NSAttributedString(string: html.rawHTML, attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12, weight: .regular), .foregroundColor: NSColor.labelColor]))
            default: paragraph(ChatInlineText.render(inline(node), size: 13, heading: false, inlineCodeBackground: inlineCodeBackground), indent: indent, marker: marker)
            }
        }
        for child in Document(parsing: source).children { block(child) }
        if output.length > 0 {
            let last = output.length - 1
            // The final paragraph terminator can be the only character in an empty table cell.
            let style = output.attribute(.paragraphStyle, at: last, effectiveRange: nil) as? NSParagraphStyle
            if style?.textBlocks.isEmpty != false { output.deleteCharacters(in: NSRange(location: last, length: 1)) }
        }
        return output
    }
}

enum ChatMarkdownText {
    static func inline(
        _ node: any Markup,
        allowedSchemes: Set<String> = ["https", "http", "mailto", "bend-pane"],
        requireHost: Bool = false
    ) -> AttributedString {
        if let text = node as? Markdown.Text { return AttributedString(text.string) }
        if node is SoftBreak { return AttributedString(" ") }
        if node is LineBreak { return AttributedString("\n") }
        if let html = node as? InlineHTML { return AttributedString(html.rawHTML) }
        if let code = node as? InlineCode {
            var result = AttributedString(code.code)
            result.font = .system(size: 12, design: .monospaced)
            result.backgroundColor = .white.opacity(0.08)
            return result
        }
        var result = node.children.reduce(into: AttributedString()) {
            $0 += inline($1, allowedSchemes: allowedSchemes, requireHost: requireHost)
        }
        if node is Strong || node is Emphasis {
            for run in result.runs {
                var intent = run.inlinePresentationIntent ?? []
                intent.insert(node is Strong ? .stronglyEmphasized : .emphasized)
                result[run.range].inlinePresentationIntent = intent
            }
        }
        if node is Strikethrough { result.strikethroughStyle = .single }
        if let link = node as? Markdown.Link, let destination = link.destination,
           let url = URL(string: destination),
           allowedSchemes.contains(url.scheme?.lowercased() ?? ""),
           !requireHost || url.host != nil {
            result.link = url
        }
        // Images remain descriptive text; rendering a response never fetches remote content.
        if node is Markdown.Image, result.characters.isEmpty { result = AttributedString("Image") }
        return result
    }
}

/// Keep incomplete Markdown destinations out of the visible streaming text.
/// Code spans and fences are literal; completed links keep their routing URL.
enum ChatStreamingMarkdown {
    static func visibleSource(_ source: String, streaming: Bool = true) -> String {
        let chars = Array(source)
        var output = ""; var index = 0; var codeTicks = 0
        while index < chars.count {
            let char = chars[index]
            if char == "\\", index + 1 < chars.count {
                output.append(char); output.append(chars[index + 1]); index += 2; continue
            }
            if char == "`" {
                var end = index
                while end < chars.count && chars[end] == "`" { end += 1 }
                let count = end - index
                if codeTicks == 0 { codeTicks = count } else if codeTicks == count { codeTicks = 0 }
                output += String(chars[index..<end]); index = end; continue
            }
            guard codeTicks == 0, char == "[" else { output.append(char); index += 1; continue }
            var end = index + 1; var brackets = 1
            while end < chars.count {
                if chars[end] == "\\" { end += 2; continue }
                if chars[end] == "[" { brackets += 1 }
                if chars[end] == "]" { brackets -= 1; if brackets == 0 { break } }
                end += 1
            }
            if end >= chars.count {
                output += String(chars[(streaming ? index + 1 : index)...]); break
            }
            let label = String(chars[(index + 1)..<end])
            if end + 1 == chars.count { output += streaming ? label : String(chars[index...end]); break }
            if chars[end + 1] == "(" {
                var destinationEnd = end + 2; var parentheses = 1
                while destinationEnd < chars.count {
                    if chars[destinationEnd] == "\\" { destinationEnd += 2; continue }
                    if chars[destinationEnd] == "(" { parentheses += 1 }
                    if chars[destinationEnd] == ")" { parentheses -= 1; if parentheses == 0 { break } }
                    destinationEnd += 1
                }
                if destinationEnd >= chars.count { output += label; break }
                output += String(chars[index...destinationEnd]); index = destinationEnd + 1
            } else {
                output += String(chars[index...end]); index = end + 1
            }
        }
        return output
    }
}
