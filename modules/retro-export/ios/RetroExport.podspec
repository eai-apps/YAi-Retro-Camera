Pod::Spec.new do |s|
  s.name           = 'RetroExport'
  s.version        = '1.0.0'
  s.summary        = 'YAi film engine: files, sound and video export'
  s.author         = 'eai-apps'
  s.homepage       = 'https://github.com/eai-apps/YAi-Retro-Camera'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'CoreImage', 'Metal', 'Photos', 'ImageIO', 'AVKit', 'AudioToolbox', 'WatchConnectivity', 'Vision', 'CoreLocation'
  s.swift_version  = '5.4'
  s.source_files   = '**/*.swift'
end
