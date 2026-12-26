import ExpoModulesCore
import WidgetKit

private let appGroup = "group.com.deckly.mobile"
private let snapshotKey = "deckly.widget.snapshot"

public class WidgetBridgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WidgetBridge")

    Constant("isSupported") {
      UserDefaults(suiteName: appGroup) != nil
    }

    Function("writeSnapshot") { (json: String) in
      guard let defaults = UserDefaults(suiteName: appGroup) else {
        return false
      }

      defaults.set(json, forKey: snapshotKey)

      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }

      return true
    }
  }
}
