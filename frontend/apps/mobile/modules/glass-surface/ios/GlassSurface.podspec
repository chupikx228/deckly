Pod::Spec.new do |s|
  s.name           = 'GlassSurface'
  s.version        = '1.0.0'
  s.summary        = 'Native glass material surface'
  s.description    = 'Renders the iOS glass material behind its children'
  s.author         = 'Deckly'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end
