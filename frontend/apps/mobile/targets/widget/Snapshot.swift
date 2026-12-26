import Foundation

private let appGroup = "group.com.deckly.mobile"
private let snapshotKey = "deckly.widget.snapshot"

struct DeckEntry: Codable, Identifiable, Hashable {
  let id: String
  let title: String
  let due: Int
}

struct BuildingEntry: Codable, Identifiable, Hashable {
  let id: String
  let title: String
}

struct SnapshotLabels: Codable, Hashable {
  let today: String
  let toReview: String
  let already: String
  let study: String
  let dueList: String
  let total: String
  let allDone: String
  let tomorrow: String
  let building: String
  let featuredDue: String
}

struct Snapshot: Codable, Hashable {
  let due: Int
  let reviewedToday: Int
  let decks: [DeckEntry]
  let building: [BuildingEntry]
  let labels: SnapshotLabels

  var featured: DeckEntry? {
    decks.first
  }

  var progress: Double {
    let seen = due + reviewedToday
    guard seen > 0 else {
      return 0
    }
    return Double(reviewedToday) / Double(seen)
  }

  static let placeholder = Snapshot(
    due: 38,
    reviewedToday: 42,
    decks: [
      DeckEntry(id: "1", title: "Road signs", due: 18),
      DeckEntry(id: "2", title: "Quantum physics formulas", due: 12),
      DeckEntry(id: "3", title: "Bones of the skull", due: 5),
    ],
    building: [BuildingEntry(id: "4", title: "Spanish for a trip")],
    labels: SnapshotLabels(
      today: "Today",
      toReview: "to review",
      already: "42 done",
      study: "Study",
      dueList: "To review",
      total: "38 in all",
      allDone: "Nothing left today",
      tomorrow: "24 cards wait tomorrow",
      building: "building",
      featuredDue: "18 to review"
    )
  )

  static func load() -> Snapshot {
    guard
      let defaults = UserDefaults(suiteName: appGroup),
      let json = defaults.string(forKey: snapshotKey),
      let data = json.data(using: .utf8),
      let decoded = try? JSONDecoder().decode(Snapshot.self, from: data)
    else {
      return .placeholder
    }

    return decoded
  }
}
