import SwiftUI
import WidgetKit

struct LockRingView: View {
  let snapshot: Snapshot

  var body: some View {
    Gauge(value: snapshot.progress) {
      Image(systemName: "sparkles")
    } currentValueLabel: {
      Text("\(snapshot.due)")
        .font(.system(size: 18, weight: .bold))
        .minimumScaleFactor(0.6)
    }
    .gaugeStyle(.accessoryCircular)
  }
}

struct LockRingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DecklyLockRing", provider: SnapshotProvider()) { entry in
      LockRingView(snapshot: entry.snapshot)
        .widgetURL(Link.home)
        .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName("Deckly")
    .description("How much of today is left")
    .supportedFamilies([.accessoryCircular])
  }
}

struct LockStudyView: View {
  let snapshot: Snapshot

  var body: some View {
    VStack(spacing: 2) {
      Image(systemName: "sparkles")
        .font(.system(size: 18, weight: .semibold))

      Text(snapshot.labels.study)
        .font(.system(size: 12, weight: .semibold))
        .minimumScaleFactor(0.7)
        .lineLimit(1)
    }
  }
}

struct LockStudyWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DecklyLockStudy", provider: SnapshotProvider()) { entry in
      LockStudyView(snapshot: entry.snapshot)
        .widgetURL(entry.snapshot.featured.flatMap { Link.study($0.id) } ?? Link.decks)
        .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName("Deckly")
    .description("Jump straight into a session")
    .supportedFamilies([.accessoryCircular])
  }
}

struct LockDeckView: View {
  let snapshot: Snapshot

  private var extraDecks: Int {
    max(0, snapshot.decks.count - 1)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(snapshot.featured?.title ?? snapshot.labels.allDone)
        .font(.system(size: 15, weight: .bold))
        .lineLimit(1)

      Text(snapshot.labels.featuredDue)
        .font(.system(size: 14))
        .lineLimit(1)

      if extraDecks > 0 {
        Text(snapshot.labels.dueList)
          .font(.system(size: 14))
          .lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct LockDeckWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DecklyLockDeck", provider: SnapshotProvider()) { entry in
      LockDeckView(snapshot: entry.snapshot)
        .widgetURL(entry.snapshot.featured.flatMap { Link.study($0.id) } ?? Link.decks)
        .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName("Deckly")
    .description("The deck that is waiting")
    .supportedFamilies([.accessoryRectangular])
  }
}
