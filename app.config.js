const OTA = 'https://raw.githubusercontent.com/eai-apps/YAi-Retro-Camera/ota';
module.exports = ({ config }) => ({
  ...config,
  // iPhone has its own native generation: a change in Swift must not force a new APK on Android.
  // Static manifest: one file per platform and native generation, no server.
  updates: { ...config.updates, url: `${OTA}/${process.env.OTA_PLATFORM === 'ios' ? `${config.ios.runtimeVersion}/ios` : `${config.runtimeVersion}/android`}.json` },
  android: { ...config.android, versionCode: Number(process.env.ANDROID_VERSION_CODE || config.android.versionCode) },
});
