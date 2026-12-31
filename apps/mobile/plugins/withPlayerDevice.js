const fs = require('node:fs/promises');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod, withXcodeProject, withMainApplication, AndroidConfig, IOSConfig } = require('expo/config-plugins');

const EXTERNAL_QUERY_PACKAGES = [
  'tv.danmaku.bili',
  'com.tencent.mm',
  'com.tencent.mobileqq',
  'com.tencent.qqlive',
];
const EXTERNAL_QUERY_SCHEMES = ['bilibili', 'weixin', 'mqq', 'tenvideo'];

module.exports = function withPlayerDevice(config) {
  config = withAndroidManifest(config, config => {
    AndroidConfig.Manifest.getMainActivityOrThrow(config.modResults).$['android:supportsPictureInPicture'] = 'true';
    const manifest = config.modResults.manifest;
    manifest.queries = manifest.queries ?? [];
    let queriesBlock = manifest.queries[0];
    if (!queriesBlock) {
      queriesBlock = {};
      manifest.queries.push(queriesBlock);
    }
    queriesBlock.package = queriesBlock.package ?? [];
    for (const pkgName of EXTERNAL_QUERY_PACKAGES) {
      if (!queriesBlock.package.some(entry => entry?.$?.['android:name'] === pkgName)) {
        queriesBlock.package.push({ $: { 'android:name': pkgName } });
      }
    }
    queriesBlock.intent = queriesBlock.intent ?? [];
    for (const scheme of EXTERNAL_QUERY_SCHEMES) {
      const exists = queriesBlock.intent.some(
        entry => entry?.data?.some?.(d => d?.$?.['android:scheme'] === scheme),
      );
      if (!exists) {
        queriesBlock.intent.push({
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [{ $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
          data: [{ $: { 'android:scheme': scheme } }],
        });
      }
    }
    return config;
  });
  config = withDangerousMod(config, ['ios', async config => {
    const name = IOSConfig.XcodeUtils.getProjectName(config.modRequest.projectRoot);
    await fs.copyFile(path.join(__dirname, 'ios/YiqikanPlayerDevice.m'),
      path.join(config.modRequest.platformProjectRoot, name, 'YiqikanPlayerDevice.m'));
    return config;
  }]);
  config = withXcodeProject(config, config => {
    const name = IOSConfig.XcodeUtils.getProjectName(config.modRequest.projectRoot);
    IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: `${name}/YiqikanPlayerDevice.m`, groupName: name, project: config.modResults });
    return config;
  });
  config = withDangerousMod(config, ['android', async config => {
    const pkg = config.android.package;
    const target = path.join(config.modRequest.platformProjectRoot, 'app/src/main/java', pkg.replace(/\./g, '/'), 'player');
    await fs.mkdir(target, { recursive: true });
    for (const name of ['PlayerDeviceModule.kt', 'PlayerDevicePackage.kt']) {
      const source = await fs.readFile(path.join(__dirname, 'android', name), 'utf8');
      await fs.writeFile(path.join(target, name), source.replace('package com.yiqikan.app.player', `package ${pkg}.player`));
    }
    return config;
  }]);
  return withMainApplication(config, config => {
    if (config.modResults.language !== 'kt') throw new Error('Player device controls require the Kotlin MainApplication template');
    let source = config.modResults.contents;
    const statement = `import ${config.android.package}.player.PlayerDevicePackage`;
    if (!source.includes(statement)) source = source.replace(/(package [^\n]+\n)/, `$1\n${statement}\n`);
    if (!source.includes('add(PlayerDevicePackage())')) {
      if (!source.includes('PackageList(this).packages.apply {')) throw new Error('Cannot register player device controls');
      source = source.replace('PackageList(this).packages.apply {', 'PackageList(this).packages.apply {\n          add(PlayerDevicePackage())');
    }
    config.modResults.contents = source;
    return config;
  });
};
