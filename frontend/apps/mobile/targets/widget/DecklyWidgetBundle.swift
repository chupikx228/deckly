import SwiftUI
import WidgetKit

@main
struct DecklyWidgetBundle: WidgetBundle {
  var body: some Widget {
    TodayWidget()
    DeckWidget()
    DueListWidget()
    LockRingWidget()
    LockStudyWidget()
    LockDeckWidget()
  }
}
