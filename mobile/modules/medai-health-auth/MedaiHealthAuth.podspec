require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'MedaiHealthAuth'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license'] || 'UNLICENSED'
  s.author         = 'MedAI'
  s.homepage       = 'https://github.com/cobbcristian/MedAI'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'HealthKit'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
  s.source_files = 'ios/**/*.{h,m,mm,swift}'
  # Public so the generated umbrella imports it into this pod's own module.
  # Same-target Swift then calls the catcher with no separate Clang module.
  # A module map passed only via OTHER_SWIFT_FLAGS is invisible to the app
  # target's explicit-module scan (Xcode: Unable to resolve module dependency).
  s.public_header_files = 'ios/MedaiHealthAuthExceptionCatcher.h'
end
