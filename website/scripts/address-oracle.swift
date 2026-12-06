import Foundation

// A website-only test driver linked with the unmodified BrowseCore sources.
@main enum AddressOracle {
    struct Visit: Codable { let title, url: String }
    struct Case: Codable { let query: String; let visits: [Visit]; let autofill: Bool }
    struct Result: Encodable {
        let intent, directURL, destination, completion: String?
        let selected: Int
        let rows: [[String?]]
    }
    static func main() throws {
        let cases = try JSONDecoder().decode([Case].self, from: FileHandle.standardInput.readDataToEndOfFile())
        let results = cases.map { c in
            var h = BrowsingHistory()
            for (i,visit) in c.visits.reversed().enumerated() {
                _ = h.record(url: visit.url, title: visit.title, at: Date(timeIntervalSince1970: 1_800_000_000 + Double(i)))
            }
            let model = AddressSuggestions(history:h,typedQuery:c.query,allowAutofill:c.autofill,searchEngine:.google,customSearchEngine:nil)
            let intent: String? = switch AddressResolver.classify(c.query) {
            case .visit: "visit"
            case .search(let direct): direct ? "direct-search" : "search"
            case nil: nil
            }
            let selected = model.rows.indices.contains(model.selected) ? model.rows[model.selected].address : c.query
            return Result(intent:intent,directURL:AddressResolver.resolve(c.query)?.absoluteString,
                          destination:AddressResolver.resolve(selected)?.absoluteString, completion:model.completion,
                          selected:model.selected,rows:model.rows.map {
                              [$0.title, $0.detail, AddressResolver.resolve($0.address)?.absoluteString]
                          })
        }
        FileHandle.standardOutput.write(try JSONEncoder().encode(results))
    }
}
