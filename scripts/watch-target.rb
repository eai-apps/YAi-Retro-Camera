# Adds the Apple Watch app to the generated Xcode project. Called by the Podfile after "pod install", so it runs in CocoaPods' own Ruby.
# YAI_NO_WATCH=1 leaves the watch out: then Xcode does not need the big watchOS component.
def yai_add_watch(installer)
  project = installer.aggregate_targets.map(&:user_project).compact.first
  phone = project.targets.find { |t| t.product_type == 'com.apple.product-type.application' && t.platform_name == :ios }
  name = 'YAiWatch'
  return if ENV['YAI_NO_WATCH'] == '1' || project.targets.any? { |t| t.name == name }
  base = phone.build_configurations.first.build_settings
  watch = project.new_target(:application, name, :watchos, '9.0', nil, :swift)
  watch.frameworks_build_phase.clear
  group = project.main_group.new_group(name, '../watch')
  %w[Link.swift WatchApp.swift].each { |f| watch.source_build_phase.add_file_reference(group.new_file(f)) }
  watch.resources_build_phase.add_file_reference(group.new_file('Assets.xcassets'))
  watch.build_configurations.each do |c|
    c.build_settings.merge!(
      'PRODUCT_NAME' => name, 'PRODUCT_BUNDLE_IDENTIFIER' => "#{base['PRODUCT_BUNDLE_IDENTIFIER'].delete('"')}.watchkitapp",
      'SDKROOT' => 'watchos', 'SUPPORTED_PLATFORMS' => 'watchos watchsimulator', 'TARGETED_DEVICE_FAMILY' => '4', 'WATCHOS_DEPLOYMENT_TARGET' => '9.0',
      'SWIFT_VERSION' => '5.0', 'GENERATE_INFOPLIST_FILE' => 'YES', 'INFOPLIST_KEY_CFBundleDisplayName' => 'YAi Камера', 'INFOPLIST_KEY_UISupportedInterfaceOrientations' => 'UIInterfaceOrientationPortrait',
      'INFOPLIST_KEY_WKCompanionAppBundleIdentifier' => base['PRODUCT_BUNDLE_IDENTIFIER'].delete('"'), 'ASSETCATALOG_COMPILER_APPICON_NAME' => 'AppIcon', 'ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME' => 'AccentColor',
      # Both numbers must equal those of the iPhone app.
      'MARKETING_VERSION' => ENV['YAI_VERSION'] || '1.0', 'CURRENT_PROJECT_VERSION' => '1', 'CODE_SIGN_STYLE' => 'Automatic', 'SKIP_INSTALL' => 'YES', 'ENABLE_PREVIEWS' => 'NO'
    )
  end
  phone.add_dependency(watch)
  embed = phone.new_copy_files_build_phase('Embed Watch Content')
  embed.symbol_dst_subfolder_spec = :products_directory
  embed.dst_path = '$(CONTENTS_FOLDER_PATH)/Watch'
  embed.add_file_reference(watch.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
  project.save
  puts "[YAi] Apple Watch app added"
end
