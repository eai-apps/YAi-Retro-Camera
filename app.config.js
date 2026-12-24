const OTA = 'https://raw.githubusercontent.com/eai-apps/YAi-Retro-Camera/ota';
module.exports = ({ config }) => ({
  ...config,
  // Static manifest: one file per platform and native generation, no server.
  updates: { ...config.updates, url: `${OTA}/${config.runtimeVersion}/${process.env.OTA_PLATFORM === 'ios' ? 'ios' : 'android'}.json` },
  android: { ...config.android, versionCode: Number(process.env.ANDROID_VERSION_CODE || config.android.versionCode) },
});
