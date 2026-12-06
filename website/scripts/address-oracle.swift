import Foundation

// A website-only test driver linked with the unmodified BrowseCore sources.
@main enum AddressOracle {
    struct Visit: Codable { let title, url: String }
    struct Event: Codable { let kind, url: String; let title, query: String?; let date: Double }
    struct Case: Codable {
        let query: String; let visits: [Visit]; let autofill: Bool
        let now: Double?; let events: [Event]?
    }
    struct Result: Encodable {
        let intent, directURL, destination, completion: String?
        let selected: Int
        let rows: [[String?]]
        let usage: [String:Double]?
        let visitCount: Int
    }
    static func main() throws {
        let cases = try JSONDecoder().decode([Case].self, from: FileHandle.standardInput.readDataToEndOfFile())
        let results = cases.map { c in
            var h = BrowsingHistory(), fixed = BrowsingHistory()
            let now = c.now ?? Date().timeIntervalSince1970
            // AddressSuggestions uses the live clock internally. Give its history
            // the same ages, and compare exact scores separately at the fixed clock.
            let shift = Date().timeIntervalSince1970 - now
            for (i,visit) in c.visits.reversed().enumerated() {
                let date = now - Double(c.visits.count-i)
                _ = h.record(url:visit.url,title:visit.title,at:Date(timeIntervalSince1970:date+shift))
                _ = fixed.record(url:visit.url,title:visit.title,at:Date(timeIntervalSince1970:date))
            }
            func apply(_ event:Event, to history:inout BrowsingHistory, shift:Double) {
                let date = Date(timeIntervalSince1970:event.date+shift)
                if event.kind == "choice" { history.recordChoice(url:event.url,query:event.query!,at:date) }
                else { _ = history.record(url:event.url,title:event.title!,at:date) }
            }
            for event in c.events ?? [] {
                apply(event,to:&fixed,shift:0)
                apply(event,to:&h,shift:shift)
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
                          }, usage:c.events.map { _ in Dictionary(uniqueKeysWithValues:
                            fixed.rankedSuggestions(for:c.query,now:Date(timeIntervalSince1970:now)).map { ($0.suggestion.url,$0.score.usage) })
                          },visitCount:fixed.visits.count)
        }
        FileHandle.standardOutput.write(try JSONEncoder().encode(results))
    }
}
