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
        let scores: [String:HistoryMatchScore]
        let visitCount: Int
    }
    struct Entry: Codable {
        let url, title: String
        let date: Double
    }
    struct Replay: Decodable { let seed, events: [Entry] }
    struct ChoiceReplay: Decodable { let seed: [HistoryChoice]; let events: [Event] }

    static func replayChoiceRetention(file: String) throws {
        let decoder = JSONDecoder(); decoder.dateDecodingStrategy = .secondsSince1970
        let replay = try decoder.decode(ChoiceReplay.self, from: Data(contentsOf: URL(fileURLWithPath:file)))
        let visits = Set(replay.seed.map(\.url)).map { HistoryVisit(id:UUID(), url:$0, title:$0, date:Date(timeIntervalSince1970:0)) }
        var history = BrowsingHistory(visits:visits, choices:replay.seed)
        let states = replay.events.map { event in
            history.recordChoice(url:event.url,query:event.query!,at:Date(timeIntervalSince1970:event.date))
            return history.choices
        }
        let encoder = JSONEncoder(); encoder.dateEncodingStrategy = .secondsSince1970
        FileHandle.standardOutput.write(try encoder.encode(states))
    }

    static func replayVisitOrder() throws {
        let inputs = try JSONDecoder().decode([Replay].self, from: FileHandle.standardInput.readDataToEndOfFile())
        let states = inputs.map { input in
            var history = BrowsingHistory(visits:input.seed.map {
                HistoryVisit(id:UUID(),url:$0.url,title:$0.title,date:Date(timeIntervalSince1970:$0.date))
            }, choices:[])
            return input.events.map { event in
                history.record(url:event.url,title:event.title,at:Date(timeIntervalSince1970:event.date))
                return history.visits.map { Entry(url:$0.url,title:$0.title,date:$0.date.timeIntervalSince1970) }
            }
        }
        FileHandle.standardOutput.write(try JSONEncoder().encode(states))
    }
    static func main() throws {
        if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "choice-retention" {
            try replayChoiceRetention(file:CommandLine.arguments[2]); return
        }
        if CommandLine.arguments.dropFirst() == ["visit-order"] { try replayVisitOrder(); return }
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
                          }, scores:Dictionary(uniqueKeysWithValues:
                            fixed.rankedSuggestions(for:c.query,now:Date(timeIntervalSince1970:now)).map { ($0.suggestion.url,$0.score) }),
                          visitCount:fixed.visits.count)
        }
        FileHandle.standardOutput.write(try JSONEncoder().encode(results))
    }
}
