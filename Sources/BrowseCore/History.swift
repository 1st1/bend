import Foundation

public struct HistoryVisit: Codable, Identifiable, Equatable, Sendable {
    public let id: UUID
    public let url: String
    public var title: String
    public var date: Date
}

public struct HistoryMatchScore: Encodable, Sendable {
    public let tier: Int
    public let fuzzy: Int
    public let usage: Double
}

public struct HistorySuggestion: Identifiable, Equatable, Sendable {
    public var id: String { url }
    public let url: String
    public let title: String
    public let lastVisited: Date
    public let visitCount: Int
    public var isFuzzyMatch = false
    public var isPathMatch = false

    public var displayURL: String {
        Self.display(url)
    }

    fileprivate static func display(_ url: String) -> String {
        url.replacingOccurrences(of: "^https?://", with: "", options: .regularExpression)
    }

    public func matchRanges(_ query: String, titleField: Bool) -> [NSRange] {
        if titleField && title != url && title != displayURL { return FuzzyMatch.ranges(query, in: title) }
        return OpaqueURLText.address(titleField ? title : displayURL).highlights(query)
    }

    /// A search spelling only; never use it as the history key or navigation destination.
    fileprivate var wwwAlias: String? {
        guard let start = url.range(of: "://")?.upperBound,
              url[start...].hasPrefix("www.") else { return nil }
        return String(url[..<start]) + url[start...].dropFirst(4)
    }

    public func completion(for query: String) -> String? {
        guard query.count >= 2, !query.contains(where: \.isWhitespace) else { return nil }
        func complete(_ candidate: String) -> String? {
            guard candidate.count > query.count, candidate.lowercased().hasPrefix(query.lowercased()) else { return nil }
            return query + candidate.dropFirst(query.count)
        }
        if query.contains("://") { return complete(url) }
        return complete(displayURL) ?? wwwAlias.flatMap { complete(Self.display($0)) }
    }
}

struct HistoryChoice: Codable, Equatable, Sendable {
    let query: String
    let url: String
    var weight: Double
    var date: Date
}

// @lat: [[lat.md/architecture/history#Browsing history]]
public struct BrowsingHistory: Codable, Equatable, Sendable {
    public static let maximumVisits = 10_000
    public static let maximumChoices = 1_000
    public private(set) var visits: [HistoryVisit] = []
    var choices: [HistoryChoice] = []

    // Derived data belongs to this snapshot and never enters SQLite or legacy JSON.
    private struct SearchText: Sendable {
        let title: FuzzyMatch.Candidate
        let fullURL: FuzzyMatch.Candidate
        let indexedURL: OpaqueURLText
        let displayURL: FuzzyMatch.Candidate
        let literal: String
        let asciiLiteral: Data?
        let foldedURL: String
        let host: String
        let display: String
        let pathGroups: [String]
        let opaqueGroups: [Int: OpaqueURLText]
        let ipv4: Bool
        let homePage: Bool

        init(_ suggestion: HistorySuggestion, url: String) {
            let components = URLComponents(string: url)
            let displayURL = HistorySuggestion.display(url)
            let decodedURL = url.removingPercentEncoding ?? url
            indexedURL = OpaqueURLText.address(decodedURL)
            let titleText = suggestion.title == suggestion.url || suggestion.title == suggestion.displayURL
                ? OpaqueURLText.address(suggestion.title).masked : suggestion.title
            title = FuzzyMatch.Candidate(titleText)
            self.displayURL = FuzzyMatch.Candidate(HistorySuggestion.display(indexedURL.masked))
            fullURL = FuzzyMatch.Candidate(indexedURL.masked)
            literal = fold(titleText + " " + indexedURL.masked)
            asciiLiteral = literal.utf8.allSatisfy { $0 < 128 } ? Data(literal.utf8) : nil
            foldedURL = fold(indexedURL.spans.isEmpty ? url : indexedURL.masked)
            host = fold(components?.host ?? "")
            display = fold(indexedURL.spans.isEmpty ? displayURL : HistorySuggestion.display(indexedURL.masked))
            // Split before decoding so an escaped slash stays inside its path component.
            let path = components?.percentEncodedPath.prefix(2048) ?? ""
            var groups = [host], opaque: [Int: OpaqueURLText] = [:]
            for part in path.split(separator: "/") {
                let decoded = part.removingPercentEncoding ?? String(part)
                if indexedURL.spans.isEmpty { groups.append(fold(decoded)); continue }
                let component = OpaqueURLText(decoded)
                if !component.spans.isEmpty { opaque[groups.count] = component }
                groups.append(fold(component.masked))
            }
            pathGroups = groups
            opaqueGroups = opaque
            ipv4 = isIPv4(components?.host ?? "", partial: false)
            homePage = (components?.path.isEmpty == true || components?.path == "/")
                && components?.query == nil && components?.fragment == nil
        }
    }

    private struct SearchRecord: Sendable {
        let suggestion: HistorySuggestion
        let text: SearchText
        let alias: SearchText?
        let dates: [Date]

        init(visits: [HistoryVisit], latest: HistoryVisit, reusing previous: SearchRecord? = nil) {
            suggestion = HistorySuggestion(url: latest.url, title: latest.title, lastVisited: latest.date, visitCount: visits.count)
            if let previous, previous.suggestion.title.utf8.elementsEqual(latest.title.utf8) {
                text = previous.text
                alias = previous.alias
            } else {
                let item = suggestion
                text = SearchText(item, url: item.url)
                alias = item.wwwAlias.map { SearchText(item, url: $0) }
            }
            dates = visits.map(\.date)
        }
    }

    private var records: [String: SearchRecord] = [:]
    private enum CodingKeys: String, CodingKey { case visits, choices }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try self.init(visits: container.decode([HistoryVisit].self, forKey: .visits),
                      choices: container.decode([HistoryChoice].self, forKey: .choices))
    }

    public static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.visits == rhs.visits && lhs.choices == rhs.choices
    }

    public init() {}

    init(visits: [HistoryVisit], choices: [HistoryChoice]) {
        self.visits = visits
        self.choices = choices
        rebuildRecords()
    }

    private mutating func rebuildRecords() {
        records = Dictionary(grouping: visits, by: \.url).compactMapValues { group in
            guard let latest = group.max(by: { $0.date < $1.date }) else { return nil }
            return SearchRecord(visits: group, latest: latest, reusing: records[latest.url])
        }
    }

    private mutating func refreshRecord(for url: String) {
        let group = visits.filter { $0.url == url }
        if let latest = group.max(by: { $0.date < $1.date }) {
            records[url] = SearchRecord(visits: group, latest: latest, reusing: records[url])
        } else {
            records.removeValue(forKey: url)
        }
    }

    public var isValid: Bool {
        visits.count <= Self.maximumVisits && Set(visits.map(\.id)).count == visits.count
            && visits.allSatisfy { Self.webAddress($0.url) == $0.url && $0.date.timeIntervalSince1970.isFinite }
            && choices.count <= Self.maximumChoices
            && Set(choices.map { [$0.query, $0.url] }).count == choices.count
            && choices.allSatisfy { Self.webAddress($0.url) == $0.url && $0.weight.isFinite && $0.weight > 0
                && $0.date.timeIntervalSince1970.isFinite }
    }

    public static func inheritsHistory(isPrivate: Bool, hasParent: Bool) -> Bool {
        return !isPrivate && hasParent
    }

    public static func acceptsCompletedVisit(internalPage: Bool, failed: Bool, webAddress: Bool) -> Bool {
        return !internalPage && !failed && webAddress
    }

    public static func webAddress(_ address: String) -> String? {
        guard var url = URLComponents(string: address),
              ["http", "https"].contains(url.scheme?.lowercased() ?? ""),
              let host = url.host, !host.isEmpty else { return nil }
        url.scheme = url.scheme?.lowercased()
        url.host = host.lowercased()
        url.user = nil
        url.password = nil
        return url.url?.absoluteString
    }

    private static func visitInsertionIndex(_ visits: [HistoryVisit], date: Date) -> Int {
        return visits.firstIndex(where: { $0.date < date }) ?? visits.endIndex
    }

    private static func visitEvictionRange(count: Int) -> Range<Int> {
        return min(count, maximumVisits)..<count
    }

    @discardableResult
    public mutating func record(url: String, title: String, at date: Date = Date()) -> Bool {
        guard let url = Self.webAddress(url) else { return false }
        let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        // Reloads and duplicate callbacks within a short interval form one visit.
        if let first = visits.first, first.url == url,
           date.timeIntervalSince(first.date) >= 0, date.timeIntervalSince(first.date) < 30 {
            visits[0].date = date
            if !title.isEmpty { visits[0].title = title }
        } else {
            let index = Self.visitInsertionIndex(visits, date: date)
            visits.insert(HistoryVisit(id: UUID(), url: url, title: title.isEmpty ? url : title, date: date), at: index)
            let overflow = Self.visitEvictionRange(count: visits.count)
            if overflow.isEmpty, records[url] == nil {
                let visit = visits[index]
                records[url] = SearchRecord(visits: [visit], latest: visit)
                return true
            }
            if !overflow.isEmpty {
                let evicted = visits[overflow].map(\.url)
                visits.removeSubrange(overflow)
                for removed in Set(evicted) where removed != url { refreshRecord(for: removed) }
            }
        }
        refreshRecord(for: url)
        return true
    }

    public mutating func updateTitle(_ title: String, for address: String) {
        guard !title.isEmpty, let url = Self.webAddress(address),
              let index = visits.firstIndex(where: { $0.url == url }) else { return }
        visits[index].title = title
        refreshRecord(for: url)
    }

    public mutating func remove(url: String) {
        visits.removeAll { $0.url == url }
        choices.removeAll { $0.url == url }
        records.removeValue(forKey: url)
    }

    public mutating func clear(since cutoff: Date) {
        visits.removeAll { $0.date >= cutoff }
        rebuildRecords()
        let retained = records.keys
        choices.removeAll { $0.date >= cutoff || !retained.contains($0.url) }
    }

    public mutating func clear(site: String) {
        func matches(_ address: String) -> Bool {
            URL(string: address).flatMap(SiteDisplayDomain.label) == site
        }
        visits.removeAll { matches($0.url) }
        choices.removeAll { matches($0.url) }
        rebuildRecords()
    }

    public mutating func clear() { visits.removeAll(); choices.removeAll(); records.removeAll() }

    public func matching(_ query: String) -> [HistoryVisit] {
        visits.filter { Self.matches(query, title: $0.title, url: $0.url) }
    }

    public mutating func recordChoice(url: String, query: String, at date: Date = Date()) {
        let query = Self.fold(query).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty, visits.contains(where: { $0.url == url }) else { return }
        if let index = choices.firstIndex(where: { $0.url == url && $0.query == query }) {
            choices[index].weight = choices[index].weight * 0.9 + 1
            choices[index].date = date
        } else {
            choices.append(HistoryChoice(query: query, url: url, weight: 1, date: date))
        }
        Self.retainChoices(&choices)
    }

    private static func retainChoices(_ choices: inout [HistoryChoice]) {
        choices.sort { $0.date > $1.date }
        choices.removeSubrange(min(choices.count, maximumChoices)..<choices.count)
    }

    /// Host-only input can be a partial domain. Numeric dotted searches have separate IPv4 rules.
    private static func isDomainQuery(_ query: String) -> Bool {
        var host = query[...]
        for scheme in ["https://", "http://"] where host.lowercased().hasPrefix(scheme) {
            host = host.dropFirst(scheme.count)
            break
        }
        let labels = host.split(separator: ".", omittingEmptySubsequences: false)
        guard labels.count >= 2, labels.last?.first?.isLetter == true else { return false }
        return labels.allSatisfy { label in
            !label.isEmpty && label.first != "-" && label.last != "-" &&
                label.allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" }
        }
    }

    /// A dot advances to the next hostname label even when the previous label is incomplete.
    private static func matchesHostLabels(_ prefixes: [Substring], host: String) -> Bool {
        guard let first = prefixes.first else { return false }
        let labels = host.split(separator: ".")
        guard prefixes.count <= labels.count else { return false }
        for start in 0...(labels.count - prefixes.count) where labels[start].hasPrefix(first) {
            if zip(labels.dropFirst(start), prefixes).allSatisfy({ $0.hasPrefix($1) }) { return true }
        }
        return false
    }

    private struct PathQuery {
        let groups: [FuzzyMatch.Word]
        let scheme: String?
        let hostPrefixes: [Substring]

        init?(_ word: String) {
            let scheme = ["https://", "http://"].first(where: { word.hasPrefix($0) })
            let path = word.dropFirst(scheme?.count ?? 0)
            guard path.count <= 128, !path.contains("?"), !path.contains("#") else { return nil }
            let groups = path.split(separator: "/")
            guard groups.count >= 2 else { return nil }
            self.groups = groups.map { FuzzyMatch.Word(String($0)) }
            hostPrefixes = groups.first.map { isDomainQuery(String($0)) ? $0.split(separator: ".") : [] } ?? []
            self.scheme = scheme
        }

        /// Every slash advances exactly one component, starting at the hostname.
        func matchesLeadingComponents(_ components: [String]) -> Bool {
            guard groups.count <= components.count, let first = groups.first, let host = components.first,
                  host.hasPrefix(first.text) || matchesHostLabels(hostPrefixes, host: host) else { return false }
            return zip(groups.dropFirst(), components.dropFirst()).allSatisfy { $1.hasPrefix($0.text) }
        }

        /// Best ordered assignment of query groups to distinct host or path components.
        func score(in components: [String], opaque: [Int: OpaqueURLText], anchored: Bool) -> Int? {
            guard groups.count <= components.count else { return nil }
            if anchored {
                // Score the components actually typed, so /1 cannot jump forward to /photo/1.
                var score = 8
                for (group, component) in zip(groups, components) {
                    score += component == group.text ? 100 : 70
                }
                return score + (groups.count == components.count ? 6 : 0)
            }
            var previous = [Int?](repeating: nil, count: components.count)
            for (row, group) in groups.enumerated() {
                var current = [Int?](repeating: nil, count: components.count)
                var preceding: Int?
                for (index, component) in components.enumerated() {
                    if index > 0 {
                        // Moving one component farther costs four points per skipped component.
                        preceding = preceding.map { $0 - 4 }
                        if let adjacent = previous[index - 1], adjacent > (preceding ?? Int.min) {
                            preceding = adjacent
                        }
                    }
                    guard let start = row == 0 ? 0 : preceding else { continue }
                    let quality: Int
                    if component == group.text { quality = 100 }
                    else if component.hasPrefix(group.text) { quality = 70 }
                    else if row == 0, index == 0, matchesHostLabels(hostPrefixes, host: component) { quality = 65 }
                    else if component.contains(group.text) || opaque[index]?.direct(group.text) != nil { quality = 45 }
                    else if let first = group.pattern.first, component.contains(first),
                            group.qualifiedScore(in: FuzzyMatch.Candidate(component)) != nil { quality = 25 }
                    else { continue }
                    let hostBonus = index == 0 ? 8 : 0
                    let finalBonus = row == groups.count - 1 && index == components.count - 1 ? 6 : 0
                    current[index] = start + quality + hostBonus + finalBonus
                }
                guard current.contains(where: { $0 != nil }) else { return nil }
                previous = current
            }
            return previous.compactMap { $0 }.max()
        }
    }

    // @lat: [[lat.md/architecture/history#History suggestions]]
    public func suggestions(for query: String, limit: Int = 6, now: Date = Date()) -> [HistorySuggestion] {
        rankedSuggestions(for: query, limit: limit, now: now).map(\.suggestion)
    }

    func rankedSuggestions(for query: String, limit: Int = 6, now: Date = Date())
        -> [(suggestion: HistorySuggestion, score: HistoryMatchScore)] {
        let query = Self.fold(query).trimmingCharacters(in: .whitespacesAndNewlines)
        let words = query.split(whereSeparator: \.isWhitespace).map(String.init)
        let addressQuery = query.replacingOccurrences(of: "^https?://", with: "", options: .regularExpression)
        let queryHost = String(addressQuery.prefix { !"/:?#".contains($0) })
        let ipv4Prefix = Self.isIPv4(queryHost, partial: true) && !query.contains(where: \.isWhitespace)
        let domainQuery = Self.isDomainQuery(query)
        let hostPrefixes = queryHost.split(separator: ".")
        let onlyHost = addressQuery == queryHost || addressQuery == queryHost + "/"
        let hasScheme = query.contains("://")
        let preparedWords = words.map(FuzzyMatch.Word.init)
        let pathQuery = words.first.flatMap(PathQuery.init)
        let fuzzyWords = words.joined().count <= 128 ? preparedWords : []
        var adaptiveScores: [String: Double] = [:]
        if !query.isEmpty {
            for choice in choices where choice.query.hasPrefix(query) {
                let score = choice.weight * (choice.query == query ? 2 : 1)
                    * pow(0.975, max(0, now.timeIntervalSince(choice.date)) / 86400)
                adaptiveScores[choice.url] = max(adaptiveScores[choice.url] ?? 0, score)
            }
        }
        func match(_ item: HistorySuggestion, _ text: SearchText) -> (item: HistorySuggestion, tier: Int, fuzzy: Int)? {
            var suggestion = item
            if ipv4Prefix {
                guard text.ipv4, (hasScheme ? text.foldedURL : text.display).hasPrefix(query) else { return nil }
            } else if domainQuery {
                let prefixMatches = hasScheme ? text.foldedURL.hasPrefix(query)
                    : text.host.hasPrefix(query)
                if !prefixMatches {
                    guard (!hasScheme || text.foldedURL.hasPrefix(query.prefix { $0 != ":" } + "://")),
                          Self.matchesHostLabels(hostPrefixes, host: text.host) else { return nil }
                    suggestion.isFuzzyMatch = true
                }
            }
            let literal = ipv4Prefix || domainQuery || preparedWords.allSatisfy { word in
                if text.indexedURL.direct(word.text) != nil { return true }
                if let haystack = text.asciiLiteral, let needle = word.asciiData {
                    return haystack.range(of: needle) != nil
                }
                return text.literal.contains(word.text)
            }
            var fuzzy = 0
            var pathTier = 0
            func wordScore(_ words: [FuzzyMatch.Word], in url: FuzzyMatch.Candidate) -> Int? {
                if text.indexedURL.spans.isEmpty { return FuzzyMatch.score(words: words, title: text.title, url: url) }
                let remaining = words.filter { text.indexedURL.direct($0.text) == nil }
                if !words.isEmpty && remaining.isEmpty { return 0 }
                return FuzzyMatch.score(words: remaining, title: text.title, url: url)
            }
            if let pathQuery {
                if let scheme = pathQuery.scheme, !text.foldedURL.hasPrefix(scheme) { return nil }
                let addressPrefix = text.display.hasPrefix(query) || text.foldedURL.hasPrefix(query)
                let anchored = addressPrefix || pathQuery.matchesLeadingComponents(text.pathGroups)
                if let groupScore = pathQuery.score(in: text.pathGroups, opaque: text.opaqueGroups, anchored: anchored) {
                    pathTier = addressPrefix ? 7 : (anchored ? 6 : 5)
                    let extraWords = Array(preparedWords.dropFirst())
                    if extraWords.isEmpty {
                        fuzzy = groupScore
                    } else {
                        guard !fuzzyWords.isEmpty, let score = wordScore(extraWords, in: text.displayURL)
                        else { return nil }
                        fuzzy = groupScore + score
                    }
                    suggestion.isPathMatch = true
                    suggestion.isFuzzyMatch = !literal
                } else if !literal { return nil }
            } else if !literal {
                let url = hasScheme ? text.fullURL : text.displayURL
                guard let score = wordScore(fuzzyWords, in: url) else { return nil }
                fuzzy = score
                suggestion.isFuzzyMatch = true
            }
            if domainQuery && suggestion.isFuzzyMatch && text.homePage { fuzzy = 1 }
            var match = 0
            if literal && !suggestion.isFuzzyMatch && !query.isEmpty {
                if text.host == query || text.foldedURL == query {
                    match = 3
                } else if text.host.hasPrefix(query) || text.display.hasPrefix(query)
                    || text.foldedURL.hasPrefix(query) {
                    match = 2
                } else {
                    match = 1
                }
                if match == 1, onlyHost, !hasScheme, Self.matchesHostLabels(hostPrefixes, host: text.host) {
                    match = 2
                }
                if text.homePage, match >= 2 { match += 1 }
            }
            if suggestion.isPathMatch { match = pathTier }
            return (suggestion, match, fuzzy)
        }
        let ranked = records.values.compactMap { record -> (suggestion: HistorySuggestion, score: HistoryMatchScore)? in
            var best = match(record.suggestion, record.text)
            if !query.isEmpty, !hasScheme, let alias = record.alias, let alternate = match(record.suggestion, alias),
               best.map({ (alternate.tier, alternate.fuzzy) > ($0.tier, $0.fuzzy) }) ?? true {
                best = alternate
            }
            guard let best else { return nil }
            let frecency = record.dates.reduce(0.0) { $0 + pow(0.5, max(0, now.timeIntervalSince($1)) / (30 * 86400)) }
            let adaptive = adaptiveScores[record.suggestion.url] ?? 0
            return (best.item, HistoryMatchScore(tier: best.tier, fuzzy: best.fuzzy, usage: frecency + min(6, adaptive * 3)))
        }
        return Array(ranked.sorted {
            if $0.score.tier != $1.score.tier { return $0.score.tier > $1.score.tier }
            if $0.score.fuzzy != $1.score.fuzzy { return $0.score.fuzzy > $1.score.fuzzy }
            if $0.score.usage != $1.score.usage { return $0.score.usage > $1.score.usage }
            if $0.suggestion.lastVisited != $1.suggestion.lastVisited { return $0.suggestion.lastVisited > $1.suggestion.lastVisited }
            return $0.suggestion.url < $1.suggestion.url
        }.prefix(max(0, limit)))
    }

    private static func isIPv4(_ host: String, partial: Bool) -> Bool {
        let octets = host.split(separator: ".", omittingEmptySubsequences: false)
        guard partial ? (2...4).contains(octets.count) : octets.count == 4 else { return false }
        return octets.enumerated().allSatisfy { index, octet in
            if partial && index == octets.count - 1 && octet.isEmpty { return true }
            return (1...3).contains(octet.count)
                && octet.utf8.allSatisfy { (48...57).contains($0) }
                && Int(octet).map { $0 <= 255 } == true
        }
    }

    private static func fold(_ value: String) -> String {
        value.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "en_US_POSIX"))
    }

    private static func matches(_ query: String, title: String, url: String) -> Bool {
        let haystack = fold(title + " " + (url.removingPercentEncoding ?? url))
        return fold(query).split(whereSeparator: \.isWhitespace).allSatisfy { haystack.contains($0) }
    }
}
