const fs = require('node:fs');
const path = require('node:path');

const SEMVER_RE = /^\d+\.\d+\.\d+$/;

function verifyMobileRelease(mobileDir = path.resolve(__dirname, '..')) {
  const appJsonPath = path.join(mobileDir, 'app.json');
  const pkgJsonPath = path.join(mobileDir, 'package.json');
  const manifestPath = path.join(mobileDir, 'android/app/src/main/AndroidManifest.xml');
  const gradlePath = path.join(mobileDir, 'android/app/build.gradle');

  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const expo = appJson?.expo || {};

  const errors = [];

  if (!SEMVER_RE.test(expo.version || '')) {
    errors.push(`app.json expo.version 必须是三段语义化版本号，当前为: ${expo.version}`);
  }
  if (!SEMVER_RE.test(expo.runtimeVersion || '')) {
    errors.push(`app.json expo.runtimeVersion 必须是三段语义化版本号，当前为: ${expo.runtimeVersion}`);
  }
  if (expo.version !== expo.runtimeVersion) {
    errors.push(`app.json expo.version (${expo.version}) 与 expo.runtimeVersion (${expo.runtimeVersion}) 不一致`);
  }
  if (pkgJson.version !== expo.version) {
    errors.push(`apps/mobile/package.json version (${pkgJson.version}) 与 app.json (${expo.version}) 不一致`);
  }
  if (!Number.isInteger(expo.android?.versionCode) || expo.android.versionCode < 1) {
    errors.push(`app.json expo.android.versionCode 必须是正整数，当前为: ${expo.android?.versionCode}`);
  }
  if (expo.updates?.enabled !== true) {
    errors.push('app.json expo.updates.enabled 必须为 true');
  }
  if (typeof expo.updates?.url !== 'string' || !expo.updates.url.startsWith('https://')) {
    errors.push(`app.json expo.updates.url 必须是 https 地址，当前为: ${expo.updates?.url}`);
  }

  if (fs.existsSync(manifestPath)) {
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    const enabledMatch = manifest.match(/android:name="expo\.modules\.updates\.ENABLED"\s+android:value="([^"]+)"/);
    if (enabledMatch?.[1] !== 'true') {
      errors.push('AndroidManifest.xml 中 expo.modules.updates.ENABLED 必须为 true');
    }
    const runtimeMatch = manifest.match(/android:name="expo\.modules\.updates\.EXPO_RUNTIME_VERSION"\s+android:value="([^"]+)"/);
    if (runtimeMatch?.[1] !== expo.runtimeVersion) {
      errors.push(`AndroidManifest.xml EXPO_RUNTIME_VERSION (${runtimeMatch?.[1] || '缺失'}) 与 app.json (${expo.runtimeVersion}) 不一致`);
    }
    const urlMatch = manifest.match(/android:name="expo\.modules\.updates\.EXPO_UPDATE_URL"\s+android:value="([^"]+)"/);
    if (urlMatch?.[1] !== expo.updates?.url) {
      errors.push(`AndroidManifest.xml EXPO_UPDATE_URL (${urlMatch?.[1] || '缺失'}) 与 app.json (${expo.updates?.url}) 不一致`);
    }
    const headersMatch = manifest.match(/android:name="expo\.modules\.updates\.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY"\s+android:value="([^"]+)"/);
    if (!headersMatch || !headersMatch[1].includes('x-yiqikan-native-version') || !headersMatch[1].includes('expo-channel-name')) {
      errors.push('AndroidManifest.xml 缺少包含 x-yiqikan-native-version 与 expo-channel-name 的 UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY');
    }
  } else {
    errors.push(`缺少 AndroidManifest.xml: ${manifestPath}`);
  }

  if (fs.existsSync(gradlePath)) {
    const gradle = fs.readFileSync(gradlePath, 'utf8');
    const readsAppJson = gradle.includes('JsonSlurper') && gradle.includes('../app.json');
    if (readsAppJson) {
      if (!gradle.includes('appVersionName') || !gradle.includes('appVersionCode')) {
        errors.push('android/app/build.gradle 读取了 app.json 但未绑定 appVersionName / appVersionCode');
      }
    } else {
      const versionNameMatch = gradle.match(/versionName\s+"([^"]+)"/);
      if (versionNameMatch?.[1] !== expo.version) {
        errors.push(`android/app/build.gradle versionName (${versionNameMatch?.[1] || '缺失'}) 与 app.json (${expo.version}) 不一致`);
      }
      const versionCodeMatch = gradle.match(/versionCode\s+(\d+)/);
      if (Number(versionCodeMatch?.[1]) !== expo.android?.versionCode) {
        errors.push(`android/app/build.gradle versionCode (${versionCodeMatch?.[1] || '缺失'}) 与 app.json (${expo.android?.versionCode}) 不一致`);
      }
    }
  } else {
    errors.push(`缺少 build.gradle: ${gradlePath}`);
  }

  if (errors.length > 0) {
    throw new Error(`移动端发版前置校验失败:\n- ${errors.join('\n- ')}`);
  }

  return {
    version: expo.version,
    runtimeVersion: expo.runtimeVersion,
    androidVersionCode: expo.android.versionCode,
    updateUrl: expo.updates.url,
  };
}

if (require.main === module) {
  try {
    const info = verifyMobileRelease();
    console.log(
      `[verify-mobile-release] OK: version=${info.version}, runtimeVersion=${info.runtimeVersion}, androidVersionCode=${info.androidVersionCode}`
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { verifyMobileRelease };
