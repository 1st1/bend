import Foundation

/// The rows and default selection for a location edit, before UI-specific selection restoration.
public struct AddressSuggestions {
    public struct Row {
        public let title: String
        public let detail: String
        public let address: String
        public let history: HistorySuggestion?
        public let score: HistoryMatchScore?
        public var isNativePage: Bool { history == nil && detail == address && AddressResolver.nativePageTitle(address) != nil }
    }

    public let rows: [Row]
    public let selected: Int
    public let completion: String?

    public init(history: BrowsingHistory, typedQuery: String, showingFrequent: Bool = false,
                allowAutofill: Bool, searchEngine: SearchEngine, customSearchEngine: CustomSearchEngine?) {
        let query = showingFrequent ? "" : typedQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        let suggestions = history.rankedSuggestions(for: query)
        var rows = suggestions.map { hit in
            let item = hit.suggestion
            return Row(title: item.title, detail: item.displayURL, address: item.url, history: item, score: hit.score)
        }
        var selected = -1
        var completion: String?
        if let intent = AddressResolver.classify(query),
           intent.destination(searchEngine: searchEngine, customSearchEngine: customSearchEngine, query: query) != nil {
            let action: Row
            var promote = false
            switch intent {
            case .visit:
                action = Row(title: "Visit \(query)", detail: "Open address", address: query, history: nil, score: nil)
            case .search(let prefersDirectAction):
                let name = searchEngine.displayName(custom: customSearchEngine)
                action = Row(title: "Search for “\(query)”", detail: "Search with \(name)", address: query, history: nil, score: nil)
                if allowAutofill, !prefersDirectAction, let first = suggestions.first?.suggestion {
                    completion = first.completion(for: typedQuery)
                    promote = first.isFuzzyMatch || first.isPathMatch || completion != nil
                }
            }
            rows.insert(action, at: promote ? 1 : 0)
            selected = 0
        }
        // Native pages are destinations, not visits. Keep them out of frequent
        // history and accept keyboard apostrophes for titles like “What’s New”.
        func lookupKey(_ text: String) -> String {
            text.lowercased().replacingOccurrences(of: "’", with: "").replacingOccurrences(of: "'", with: "")
        }
        let key = lookupKey(query)
        if key.count >= 2 {
            var preferred: [Row] = []
            for page in AddressResolver.nativePages {
                let title = lookupKey(page.title)
                let explicit = key.hasPrefix("bend:") && page.address.hasPrefix(key)
                guard explicit || title.contains(key) || page.address.dropFirst("bend://".count).hasPrefix(key) else { continue }
                let row = Row(title: page.title, detail: page.address, address: page.address, history: nil, score: nil)
                if explicit || title == key {
                    rows.removeAll { $0.history == nil && $0.address == page.address }
                    preferred.append(row)
                } else { rows.append(row) }
            }
            if !preferred.isEmpty {
                rows.insert(contentsOf: preferred, at: 0)
                selected = 0
                completion = nil
            }
        }
        self.rows = rows
        self.selected = selected
        self.completion = completion
    }
}
