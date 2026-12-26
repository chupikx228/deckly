import ExpoModulesCore

public class GlassSurfaceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GlassSurface")

    Constant("isSupported") {
      GlassSurfaceView.isGlassAvailable
    }

    View(GlassSurfaceView.self) {
      Prop("glassStyle") { (view: GlassSurfaceView, value: String) in
        view.setGlassStyle(value)
      }

      Prop("tintColor") { (view: GlassSurfaceView, value: UIColor?) in
        view.setTintColor(value)
      }

      Prop("opaqueColor") { (view: GlassSurfaceView, value: UIColor?) in
        view.setOpaqueColor(value)
      }

      Prop("interactive") { (view: GlassSurfaceView, value: Bool) in
        view.setInteractive(value)
      }

      Prop("cornerRadius") { (view: GlassSurfaceView, value: Double) in
        view.setCornerRadius(CGFloat(value))
      }

      Prop("fadeEdge") { (view: GlassSurfaceView, value: String) in
        view.setFadeEdge(value)
      }

      Prop("fadeStart") { (view: GlassSurfaceView, value: Double) in
        view.setFadeStart(value)
      }
    }
  }
}
