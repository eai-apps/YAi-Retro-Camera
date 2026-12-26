# Test project of its own: real fingers of the system on the finished app. usage: ruby make-project.rb <empty folder with Fingers.swift>
require 'xcodeproj'
project = Xcodeproj::Project.new(File.join(ARGV[0], 'Fingers.xcodeproj'))
test = project.new_target(:ui_test_bundle, 'Fingers', :ios, '17.0', nil, :swift)
test.frameworks_build_phase.clear
test.source_build_phase.add_file_reference(project.new_file('Fingers.swift'))
test.build_configurations.each { |c| c.build_settings.merge!('GENERATE_INFOPLIST_FILE' => 'YES', 'PRODUCT_BUNDLE_IDENTIFIER' => 'com.eai.retrocamera.fingers', 'PRODUCT_NAME' => 'Fingers', 'SWIFT_VERSION' => '5.0', 'SDKROOT' => 'iphoneos', 'TARGETED_DEVICE_FAMILY' => '1,2', 'CODE_SIGN_IDENTITY' => '-', 'CODE_SIGN_STYLE' => 'Manual') }
project.save
scheme = Xcodeproj::XCScheme.new
scheme.add_test_target(test)
scheme.save_as(project.path, 'Fingers')
