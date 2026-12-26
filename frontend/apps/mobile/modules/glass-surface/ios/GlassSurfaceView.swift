import ExpoModulesCore
import UIKit

final class GlassSurfaceView: ExpoView {
  static var isGlassAvailable: Bool {
    if #available(iOS 26.0, *) {
      return true
    }
    return false
  }

  private static let revealDistance: CGFloat = 14
  private static let maskAlphas: [CGFloat] = [1, 1, 0.82, 0.34, 0]
  private static let rampShape: [CGFloat] = [0, 0.45, 0.78, 1]
  private static let searchLimit = 400
  private static let ancestorLimit = 6
  private static let attachRetryLimit = 20
  private static let attachRetryDelay: TimeInterval = 0.05

  private let effectView = UIVisualEffectView(effect: nil)
  private let scrimView = UIView()
  private let fadeMask = CAGradientLayer()
  private var glassStyleName = "regular"
  private var isGlassInteractive = false
  private var glassCornerRadius: CGFloat = 0
  private var glassTint: UIColor?
  private var opaqueFill: UIColor?
  private var fadeEdgeName = "none"
  private var fadeStart: CGFloat = 0.56
  private var revealProgress: CGFloat = 0
  private var offsetObservation: NSKeyValueObservation?
  private weak var observedScrollView: UIScrollView?
  private var attachAttempts = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    effectView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    scrimView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    scrimView.isUserInteractionEnabled = false
    effectView.contentView.addSubview(scrimView)
    addSubview(effectView)
    fadeMask.locations = maskLocations()
    applyMaskColors()
    observeAccessibility()
    applyEffect()
  }

  private func observeAccessibility() {
    let center = NotificationCenter.default

    for name in [
      UIAccessibility.reduceTransparencyStatusDidChangeNotification,
      UIAccessibility.darkerSystemColorsStatusDidChangeNotification,
    ] {
      center.addObserver(
        self,
        selector: #selector(accessibilityPreferencesChanged),
        name: name,
        object: nil)
    }
  }

  @objc private func accessibilityPreferencesChanged() {
    applyEffect()
  }

  deinit {
    offsetObservation?.invalidate()
    NotificationCenter.default.removeObserver(self)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()

    if window == nil {
      offsetObservation?.invalidate()
      offsetObservation = nil
      observedScrollView = nil
      attachAttempts = 0
      return
    }

    observeScrollView()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    effectView.frame = bounds
    scrimView.frame = effectView.bounds
    layoutFadeMask()
    observeScrollView()
  }

  func setCornerRadius(_ radius: CGFloat) {
    glassCornerRadius = radius
    applyCornerShape()
  }

  func setOpaqueColor(_ color: UIColor?) {
    opaqueFill = color
    applyEffect()
  }

  func setTintColor(_ color: UIColor?) {
    glassTint = color
    applyEffect()
  }

  func setGlassStyle(_ name: String) {
    glassStyleName = name
    applyEffect()
  }

  func setInteractive(_ value: Bool) {
    isGlassInteractive = value
    applyEffect()
  }

  func setFadeStart(_ value: Double) {
    let next = max(0, min(0.95, CGFloat(value)))

    guard abs(next - fadeStart) > 0.001 else {
      return
    }

    fadeStart = next
    fadeMask.locations = maskLocations()
  }

  private func maskLocations() -> [NSNumber] {
    let span = 1 - fadeStart

    return [NSNumber(value: 0)]
      + GlassSurfaceView.rampShape.map { NSNumber(value: Double(fadeStart + span * $0)) }
  }

  func setFadeEdge(_ name: String) {
    guard name != fadeEdgeName else {
      return
    }

    fadeEdgeName = name
    revealProgress = isFading ? 0 : 1
    applyMaskColors()
    applyFadeMask()
    observeScrollView()
  }

  private var isFading: Bool {
    fadeEdgeName == "top" || fadeEdgeName == "bottom"
  }

  private func observeScrollView() {
    guard isFading, window != nil else {
      return
    }

    guard let scrollView = findScrollView() else {
      retryObserveScrollView()
      return
    }

    guard scrollView !== observedScrollView else {
      return
    }

    offsetObservation?.invalidate()
    observedScrollView = scrollView
    attachAttempts = 0
    offsetObservation = scrollView.observe(\.contentOffset, options: [.initial, .new]) {
      [weak self] observed, _ in
      self?.updateReveal(from: observed)
    }
  }

  private func retryObserveScrollView() {
    guard attachAttempts < GlassSurfaceView.attachRetryLimit else {
      return
    }

    attachAttempts += 1

    DispatchQueue.main.asyncAfter(deadline: .now() + GlassSurfaceView.attachRetryDelay) {
      [weak self] in
      self?.observeScrollView()
    }
  }

  private func findScrollView() -> UIScrollView? {
    var branch: UIView = self
    var parent = superview
    var hops = 0
    var fallback: UIScrollView?

    while let level = parent, hops < GlassSurfaceView.ancestorLimit {
      if let found = GlassSurfaceView.firstScrollView(under: level, skipping: branch) {
        if GlassSurfaceView.scrollsVertically(found) {
          return found
        }

        fallback = fallback ?? found
      }

      branch = level
      parent = level.superview
      hops += 1
    }

    return fallback
  }

  private static func firstScrollView(under parent: UIView, skipping branch: UIView)
    -> UIScrollView?
  {
    var queue: [UIView] = parent.subviews.filter { $0 !== branch }
    var index = 0
    var fallback: UIScrollView?

    while index < queue.count && index < searchLimit {
      let candidate = queue[index]
      index += 1

      if let scrollView = candidate as? UIScrollView {
        if scrollsVertically(scrollView) {
          return scrollView
        }

        fallback = fallback ?? scrollView
      }

      queue.append(contentsOf: candidate.subviews)
    }

    return fallback
  }

  private static func scrollsVertically(_ scrollView: UIScrollView) -> Bool {
    let inset = scrollView.adjustedContentInset
    let visible = scrollView.bounds.height - inset.top - inset.bottom

    return scrollView.contentSize.height > visible + 1
  }

  private func updateReveal(from scrollView: UIScrollView) {
    let travelled: CGFloat

    if fadeEdgeName == "bottom" {
      let visibleBottom = scrollView.contentOffset.y + scrollView.bounds.height
      let contentBottom = scrollView.contentSize.height + scrollView.adjustedContentInset.bottom
      travelled = contentBottom - visibleBottom
    } else {
      travelled = scrollView.contentOffset.y + scrollView.adjustedContentInset.top
    }

    let next = max(0, min(1, travelled / GlassSurfaceView.revealDistance))

    guard abs(next - revealProgress) > 0.002 else {
      return
    }

    revealProgress = next
    applyMaskColors()
  }

  private func applyMaskColors() {
    let scale = isFading ? revealProgress : 1

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    fadeMask.colors = GlassSurfaceView.maskAlphas.map {
      UIColor(white: 1, alpha: $0 * scale).cgColor
    }
    CATransaction.commit()
  }

  private func applyFadeMask() {
    guard isFading else {
      effectView.layer.mask = nil
      return
    }

    fadeMask.startPoint = fadeEdgeName == "top" ? CGPoint(x: 0.5, y: 0) : CGPoint(x: 0.5, y: 1)
    fadeMask.endPoint = fadeEdgeName == "top" ? CGPoint(x: 0.5, y: 1) : CGPoint(x: 0.5, y: 0)
    applyMaskColors()
    effectView.layer.mask = fadeMask
    layoutFadeMask()
  }

  private func layoutFadeMask() {
    guard effectView.layer.mask === fadeMask else {
      return
    }

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    fadeMask.frame = effectView.bounds
    CATransaction.commit()
  }

  private func applyCornerShape() {
    if #available(iOS 26.0, *), glassStyleName != "material" {
      effectView.cornerConfiguration = .uniformCorners(
        radius: .fixed(Double(glassCornerRadius)))
      effectView.clipsToBounds = false
      return
    }

    effectView.layer.cornerRadius = glassCornerRadius
    effectView.layer.masksToBounds = glassCornerRadius > 0
  }

  private var fallbackBlurStyle: UIBlurEffect.Style {
    UIAccessibility.isDarkerSystemColorsEnabled ? .systemMaterial : .systemThinMaterial
  }

  private func applyEffect() {
    if UIAccessibility.isReduceTransparencyEnabled {
      effectView.effect = nil
      scrimView.backgroundColor = opaqueFill ?? .systemBackground
      applyCornerShape()
      applyFadeMask()
      return
    }

    if glassStyleName == "material" {
      effectView.effect = UIBlurEffect(style: fallbackBlurStyle)
      scrimView.backgroundColor = glassTint
      applyCornerShape()
      applyFadeMask()
      return
    }

    scrimView.backgroundColor = nil

    if #available(iOS 26.0, *) {
      let effect = UIGlassEffect(style: glassStyleName == "clear" ? .clear : .regular)
      effect.isInteractive = isGlassInteractive
      effect.tintColor = glassTint
      effectView.effect = effect
      applyCornerShape()
      applyFadeMask()
      return
    }

    effectView.effect = UIBlurEffect(style: fallbackBlurStyle)
    applyCornerShape()
    applyFadeMask()
  }
}
