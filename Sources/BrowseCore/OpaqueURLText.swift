import Foundation

/// Separate opaque identifiers from the text an abbreviation may search.
struct OpaqueURLText: Sendable {
    private static let tokens = try? NSRegularExpression(pattern: "[A-Za-z0-9_-]{8,}")
    let original: String
    let masked: String
    let spans: [NSRange]

    static func address(_ text: String) -> Self {
        let start = ["https://", "http://"].first(where: text.hasPrefix).map {
            text.index(text.startIndex, offsetBy: $0.count)
        } ?? text.startIndex
        let path = text[start...].firstIndex(where: { "/?#".contains($0) }) ?? text.endIndex
        return Self(text, in: NSRange(path..<text.endIndex, in: text))
    }

    init(_ text: String, in scope: NSRange? = nil) {
        original = text
        let source = text as NSString
        let range = scope ?? NSRange(location: 0, length: source.length)
        spans = (Self.tokens?.matches(in: text, range: range) ?? []).map(\.range).filter {
            Self.isOpaque(source.substring(with: $0))
        }
        if spans.isEmpty { masked = text; return }
        let copy = NSMutableString(string: text)
        for span in spans.reversed() { copy.replaceCharacters(in: span, with: "\u{fffc}") }
        masked = copy as String
    }

    private static func isOpaque(_ token: String) -> Bool {
        let bytes = token.utf8
        let hex = bytes.filter { $0 != 45 }
        if hex.count >= 8, hex.allSatisfy({ (48...57).contains($0) || (97...102).contains($0 | 32) }),
           hex.count >= 16 || hex.contains(where: { (48...57).contains($0) }) && hex.contains(where: { $0 >= 65 }) {
            return true
        }
        guard bytes.count >= 16 else { return false }
        let counts = Dictionary(bytes.map { ($0, 1) }, uniquingKeysWith: +)
        // Entropy alone mistakes long prose slugs for identifiers. Require
        // mixed character classes or a long unbroken, unusually diverse run.
        let mixed = bytes.contains { (65...90).contains($0) } && bytes.contains { (97...122).contains($0) }
        let digit = bytes.contains { (48...57).contains($0) }
        let wordSlug = token.split(whereSeparator: { $0 == "-" || $0 == "_" })
        let longRun = wordSlug.contains(where: { $0.count >= 16 })
        guard (mixed || digit) && longRun || mixed && digit || wordSlug.contains(where: { $0.count >= 28 }) else { return false }
        let length = Double(bytes.count)
        let entropy = counts.values.reduce(0.0) { sum, n in
            let p = Double(n) / length
            return sum - p * log2(p)
        }
        return entropy >= 3.6
    }

    /// A literal may cross delimiters, but must cover eight consecutive
    /// characters of every opaque span that it touches.
    func direct(_ word: String) -> NSRange? {
        guard !spans.isEmpty, word.utf16.count >= 8 else { return nil }
        let source = original as NSString
        var start = 0
        while start < source.length {
            let hit = source.range(of: word, options: [.caseInsensitive, .diacriticInsensitive],
                                   range: NSRange(location: start, length: source.length - start))
            if hit.location == NSNotFound { return nil }
            let overlaps = spans.map { NSIntersectionRange($0, hit).length }.filter { $0 > 0 }
            if !overlaps.isEmpty && overlaps.allSatisfy({ $0 >= 8 }) { return hit }
            start = hit.location + 1
        }
        return nil
    }

    func highlights(_ query: String) -> [NSRange] {
        guard !spans.isEmpty else { return FuzzyMatch.ranges(query, in: original) }
        return query.split(whereSeparator: \.isWhitespace).flatMap { word -> [NSRange] in
            if let literal = direct(String(word)) { return [literal] }
            return FuzzyMatch.ranges(String(word), in: masked).map { range in
                var offset = range.location
                for span in spans where span.location < offset { offset += span.length - 1 }
                return NSRange(location: offset, length: range.length)
            }
        }
    }
}
