import SwiftUI
import WidgetKit

struct SnapshotEntry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot
}

struct SnapshotProvider: TimelineProvider {
  func placeholder(in context: Context) -> SnapshotEntry {
    SnapshotEntry(date: Date(), snapshot: .placeholder)
  }

  func getSnapshot(in context: Context, completion: @escaping (SnapshotEntry) -> Void) {
    completion(SnapshotEntry(date: Date(), snapshot: Snapshot.load()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<SnapshotEntry>) -> Void) {
    let entry = SnapshotEntry(date: Date(), snapshot: Snapshot.load())
    completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(1800))))
  }
}

struct TodayView: View {
  let snapshot: Snapshot

  var body: some View {
    if snapshot.due == 0 {
      doneState
    } else {
      dueState
    }
  }

  private var dueState: some View {
    VStack(alignment: .leading, spacing: 0) {
      Label {
        Text(snapshot.labels.today)
      } icon: {
        Image(systemName: "sparkles")
      }
      .font(.system(size: 13, weight: .semibold))
      .foregroundStyle(Palette.accent)

      Text("\(snapshot.due)")
        .font(Typography.metric)
        .foregroundStyle(Palette.text)
        .padding(.top, 12)

      Text(snapshot.labels.toReview)
        .font(.system(size: 13))
        .foregroundStyle(Palette.secondary)
        .padding(.top, 2)

      Spacer(minLength: 8)

      VStack(alignment: .leading, spacing: 6) {
        ProgressView(value: snapshot.progress)
          .progressViewStyle(.linear)
          .tint(Palette.success)

        Text(snapshot.labels.already)
          .font(.system(size: 12))
          .foregroundStyle(Palette.secondary)
      }
    }
  }

  private var doneState: some View {
    VStack(alignment: .leading, spacing: 0) {
      Image(systemName: "checkmark")
        .font(.system(size: 18, weight: .bold))
        .foregroundStyle(Palette.success)
        .frame(width: 36, height: 36)
        .background(Palette.success.opacity(0.16), in: Circle())

      Spacer(minLength: 8)

      Text(snapshot.labels.allDone)
        .font(.system(size: 17, weight: .semibold))
        .foregroundStyle(Palette.text)

      Text(snapshot.labels.tomorrow)
        .font(.system(size: 13))
        .foregroundStyle(Palette.secondary)
        .padding(.top, 2)
    }
  }
}

struct TodayWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DecklyToday", provider: SnapshotProvider()) { entry in
      TodayView(snapshot: entry.snapshot)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(Link.home)
        .containerBackground(Palette.background, for: .widget)
    }
    .configurationDisplayName("Deckly")
    .description("Cards due today")
    .supportedFamilies([.systemSmall])
  }
}

struct DeckView: View {
  let snapshot: Snapshot

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Image(systemName: "sparkles")
        .font(.system(size: 15, weight: .semibold))
        .foregroundStyle(Palette.accent)
        .frame(width: 32, height: 32)
        .background(Palette.soft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))

      Text(snapshot.featured?.title ?? snapshot.labels.allDone)
        .font(.system(size: 16, weight: .semibold))
        .foregroundStyle(Palette.text)
        .lineLimit(1)
        .padding(.top, 10)

      Text(snapshot.labels.featuredDue)
        .font(.system(size: 13))
        .foregroundStyle(Palette.secondary)
        .padding(.top, 2)

      Spacer(minLength: 8)

      HStack(spacing: 6) {
        Image(systemName: "play.fill")
          .font(.system(size: 11))
        Text(snapshot.labels.study)
          .font(.system(size: 15, weight: .semibold))
      }
      .foregroundStyle(.white)
      .frame(maxWidth: .infinity)
      .frame(height: 36)
      .background(Palette.primary, in: Capsule())
    }
  }
}

struct DeckWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DecklyDeck", provider: SnapshotProvider()) { entry in
      DeckView(snapshot: entry.snapshot)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(entry.snapshot.featured.flatMap { Link.study($0.id) } ?? Link.decks)
        .containerBackground(Palette.background, for: .widget)
    }
    .configurationDisplayName("Deckly")
    .description("Study the deck that is waiting")
    .supportedFamilies([.systemSmall])
  }
}

struct DueListView: View {
  let snapshot: Snapshot

  private var rows: [DeckEntry] {
    Array(snapshot.decks.prefix(snapshot.building.isEmpty ? 4 : 3))
  }

  private var divider: some View {
    Rectangle()
      .fill(Palette.border)
      .frame(height: 1)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline) {
        Text(snapshot.labels.dueList)
          .font(.system(size: 13, weight: .semibold))
          .foregroundStyle(Palette.accent)

        Spacer(minLength: 8)

        Text(snapshot.labels.total)
          .font(.system(size: 13))
          .foregroundStyle(Palette.secondary)
      }

      VStack(spacing: 0) {
        ForEach(Array(rows.enumerated()), id: \.element.id) { index, deck in
          if index > 0 {
            divider
          }

          HStack(spacing: 10) {
            Text(deck.title)
              .font(.system(size: 15, weight: .medium))
              .foregroundStyle(Palette.text)
              .lineLimit(1)

            Spacer(minLength: 8)

            Text("\(deck.due)")
              .font(.system(size: 15, weight: .semibold))
              .monospacedDigit()
              .foregroundStyle(Palette.text)
          }
          .frame(height: 32)
        }

        ForEach(snapshot.building.prefix(1)) { item in
          if !rows.isEmpty {
            divider
          }

          HStack(spacing: 8) {
            Circle()
              .fill(Palette.building)
              .frame(width: 8, height: 8)

            Text(item.title)
              .font(.system(size: 15, weight: .medium))
              .foregroundStyle(Palette.secondary)
              .lineLimit(1)

            Spacer(minLength: 8)

            Text(snapshot.labels.building)
              .font(.system(size: 13))
              .foregroundStyle(Palette.secondary)
          }
          .frame(height: 32)
        }
      }
      .padding(.top, 2)
    }
  }
}

struct DueListWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DecklyDueList", provider: SnapshotProvider()) { entry in
      DueListView(snapshot: entry.snapshot)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(Link.decks)
        .containerBackground(Palette.background, for: .widget)
    }
    .configurationDisplayName("Deckly")
    .description("What is due, deck by deck")
    .supportedFamilies([.systemMedium])
  }
}
