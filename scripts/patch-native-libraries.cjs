// expo-updates 0.27.5: a static file host cannot send the expo-protocol-version header.
// A missing header now means protocol 0 (plain manifest); everything else, including
// SHA-256 checks of every file and rollback after a failed start, is untouched.
const fs = require('fs');
const path = require('path');
const edit = (file, changes) => {
  let code = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  for (const [before, after] of changes) {
    if (code.includes(after)) continue;
    if (!code.includes(before)) throw Error('Review native patch: ' + file + '\n' + before);
    code = code.replace(before, after);
  }
  fs.writeFileSync(file, code);
};
const updates = path.dirname(require.resolve('expo-updates/package.json'));
if (require(path.join(updates, 'package.json')).version !== '0.27.5') throw Error('Review static manifest patch for the new expo-updates');
edit(path.join(updates, 'android/src/main/java/expo/modules/updates/manifest/UpdateFactory.kt'), [
  ['when (val expoProtocolVersion = responseHeaderData.protocolVersion) {', 'when (val expoProtocolVersion = responseHeaderData.protocolVersion ?: 0) {'],
  ['      null -> {\n        throw Exception("Legacy manifests are no longer supported")\n      }\n', '      // YAi: static host, see scripts/patch-native-libraries.cjs\n'],
]);
edit(path.join(updates, 'ios/EXUpdates/Update/Update.swift'), [
  ['    guard let protocolVersion = responseHeaderData.protocolVersion else {\n      throw UpdateError.legacyManifestInstantiationInvalid\n    }\n', '    let protocolVersion = responseHeaderData.protocolVersion ?? 0 // YAi: static host\n'],
]);
// VisionCamera 4.7.3: YAi draws the frame upright inside its own shader (upstream moves
// a landscape-left frame, the usual front camera, outside the canvas).
const camera = path.dirname(require.resolve('react-native-vision-camera/package.json'));
edit(path.join(camera, 'src/skia/useSkiaFrameProcessor.ts'), [
  [`        withRotatedFrame(frame, canvas, previewOrientation.value, () => {
          // 5. Run any user drawing operations
          frameProcessor(drawableFrame)
        })
`, `        // YAi: the film shader rotates and mirrors by itself.
        frameProcessor(drawableFrame)
`],
]);
// A slow preview frame must never hold back the photo or the recorded video.
edit(path.join(camera, 'android/src/main/java/com/mrousavy/camera/core/CameraSession+Configuration.kt'), [
  ['analysis.setBackpressureStrategy(ImageAnalysis.STRATEGY_BLOCK_PRODUCER)', 'analysis.setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST) // YAi'],
]);
console.log('Applied static update manifest and upright frame patches.');
