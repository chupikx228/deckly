import SwiftUI

extension Color {
  init(light: UInt32, dark: UInt32) {
    self.init(UIColor { traits in
      UIColor(rgb: traits.userInterfaceStyle == .dark ? dark : light)
    })
  }
}

extension UIColor {
  convenience init(rgb: UInt32) {
    self.init(
      red: CGFloat((rgb >> 16) & 0xFF) / 255,
      green: CGFloat((rgb >> 8) & 0xFF) / 255,
      blue: CGFloat(rgb & 0xFF) / 255,
      alpha: 1
    )
  }
}

enum Palette {
  static let background = Color(light: 0xFFFFFF, dark: 0x1C1D24)
  static let text = Color(light: 0x0B0D12, dark: 0xF0F1F5)
  static let secondary = Color(light: 0x686A6E, dark: 0x9CA2B0)
  static let accent = Color(light: 0x5B4BF7, dark: 0x8A84FF)
  static let soft = Color(light: 0xEFEDFE, dark: 0x2B2950)
  static let success = Color(light: 0x16A34A, dark: 0x4ADE80)
  static let primary = Color(rgb: 0x5B4BF7)
  static let building = Color(rgb: 0xFF8A4C)

  static let border = Color(light: 0xECEDEF, dark: 0x2A2B33)
  static let track = Color(light: 0xEDEDEF, dark: 0x2A2B31)
}

extension Color {
  init(rgb: UInt32) {
    self.init(UIColor(rgb: rgb))
  }
}

enum Typography {
  static let metric = Font.custom("BricolageGrotesque-ExtraBold", size: 44)
}

enum Link {
  static let decks = URL(string: "deckly:///decks")
  static let home = URL(string: "deckly:///")

  static func study(_ deckId: String) -> URL? {
    URL(string: "deckly:///study/\(deckId)")
  }
}
