# A tiny Xcode project that signs the app finished on GitHub. The MacBook then needs only Xcode: no Node, no CocoaPods, no half an hour of compiling.
# usage: ruby make-project.rb <folder with app/YAiRetroCamera.app, Stub.swift, watch/> <version>
require 'xcodeproj'
folder, version = ARGV
id = 'com.eai.retrocamera'
project = Xcodeproj::Project.new(File.join(folder, 'YAi.xcodeproj'))
phone = project.new_target(:application, 'YAiRetroCamera', :ios, '15.1', nil, :swift)
phone.frameworks_build_phase.clear
phone.source_build_phase.add_file_reference(project.new_file('Stub.swift'))
common = { 'GENERATE_INFOPLIST_FILE' => 'YES', 'MARKETING_VERSION' => version, 'CURRENT_PROJECT_VERSION' => '1', 'CODE_SIGN_STYLE' => 'Automatic', 'SWIFT_VERSION' => '5.0', 'ENABLE_USER_SCRIPT_SANDBOXING' => 'NO', 'ENABLE_DEBUG_DYLIB' => 'NO', 'PRODUCT_NAME' => '$(TARGET_NAME)' }
phone.build_configurations.each { |c| c.build_settings.merge!(common, 'PRODUCT_BUNDLE_IDENTIFIER' => id, 'TARGETED_DEVICE_FAMILY' => '1,2', 'SDKROOT' => 'iphoneos', 'GENERATE_INFOPLIST_FILE' => 'NO', 'INFOPLIST_FILE' => 'app/YAiRetroCamera.app/Info.plist') }
swap = phone.new_shell_script_build_phase('Take the finished app')
swap.always_out_of_date = '1'
swap.shell_script = <<~SH
  set -e
  out="$TARGET_BUILD_DIR/$WRAPPER_NAME"
  rsync -a --exclude /Info.plist --exclude /Watch --exclude /embedded.mobileprovision --exclude /_CodeSignature "$SRCROOT/app/YAiRetroCamera.app/" "$out/"
  if [ -n "$EXPANDED_CODE_SIGN_IDENTITY" ] && [ -d "$out/Frameworks" ]; then
    for f in "$out"/Frameworks/*; do codesign --force --sign "$EXPANDED_CODE_SIGN_IDENTITY" --timestamp=none "$f"; done
  fi
SH
unless ENV['YAI_NO_WATCH'] == '1'
  watch = project.new_target(:application, 'YAiWatch', :watchos, '9.0', nil, :swift)
  watch.frameworks_build_phase.clear
  %w[Link.swift WatchApp.swift].each { |f| watch.source_build_phase.add_file_reference(project.new_file("watch/#{f}")) }
  watch.resources_build_phase.add_file_reference(project.new_file('watch/Assets.xcassets'))
  watch.build_configurations.each { |c| c.build_settings.merge!(common, 'PRODUCT_BUNDLE_IDENTIFIER' => "#{id}.watchkitapp", 'TARGETED_DEVICE_FAMILY' => '4', 'SDKROOT' => 'watchos', 'SUPPORTED_PLATFORMS' => 'watchos watchsimulator', 'SKIP_INSTALL' => 'YES',
    'INFOPLIST_KEY_CFBundleDisplayName' => 'YAi Камера', 'INFOPLIST_KEY_WKCompanionAppBundleIdentifier' => id, 'INFOPLIST_KEY_UISupportedInterfaceOrientations' => 'UIInterfaceOrientationPortrait', 'ASSETCATALOG_COMPILER_APPICON_NAME' => 'AppIcon', 'ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME' => 'AccentColor') }
end
# Two schemes: the watch needs a separate big download in Xcode, so it is a choice.
plain = Xcodeproj::XCScheme.new
plain.add_build_target(phone); plain.set_launch_target(phone)
plain.save_as(project.path, 'iPhone')
if watch
  both = project.new_target(:application, 'YAiRetroCameraWithWatch', :ios, '15.1', nil, :swift)
  both.frameworks_build_phase.clear
  both.source_build_phase.add_file_reference(project.files.find { |f| f.path == 'Stub.swift' })
  both.build_configurations.each { |c| c.build_settings.merge!(common, 'PRODUCT_NAME' => 'YAiRetroCamera', 'PRODUCT_BUNDLE_IDENTIFIER' => id, 'TARGETED_DEVICE_FAMILY' => '1,2', 'SDKROOT' => 'iphoneos', 'GENERATE_INFOPLIST_FILE' => 'NO', 'INFOPLIST_FILE' => 'app/YAiRetroCamera.app/Info.plist') }
  again = both.new_shell_script_build_phase('Take the finished app')
  again.always_out_of_date = '1'
  again.shell_script = swap.shell_script
  both.add_dependency(watch)
  embed = both.new_copy_files_build_phase('Embed Watch Content')
  embed.symbol_dst_subfolder_spec = :products_directory
  embed.dst_path = '$(CONTENTS_FOLDER_PATH)/Watch'
  embed.add_file_reference(watch.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
  scheme = Xcodeproj::XCScheme.new
  scheme.add_build_target(both); scheme.set_launch_target(both)
  scheme.save_as(project.path, 'iPhone+Watch')
end
project.save
puts "[YAi] signing project ready, #{version}"
