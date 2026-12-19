const fs = require('node:fs/promises');
const path = require('node:path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const ALIPAY_SDK_DEPENDENCY = 'implementation("com.alipay.sdk:alipaysdk-android:15.8.43")';
const ALIPAY_WALLET_PACKAGE = 'com.eg.android.AlipayGphone';

module.exports = function withAlipay(config) {
  config = withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;
    if (!contents.includes('com.alipay.sdk:alipaysdk-android')) {
      const anchor = 'implementation("com.facebook.react:react-android")';
      if (!contents.includes(anchor)) {
        throw new Error('Cannot add Alipay Android SDK dependency to app/build.gradle');
      }
      contents = contents.replace(anchor, `${anchor}\n    ${ALIPAY_SDK_DEPENDENCY}`);
    }
    config.modResults.contents = contents;
    return config;
  });

  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.queries = manifest.queries ?? [];
    let queriesBlock = manifest.queries[0];
    if (!queriesBlock) {
      queriesBlock = {};
      manifest.queries.push(queriesBlock);
    }
    queriesBlock.package = queriesBlock.package ?? [];
    const exists = queriesBlock.package.some(
      (entry) => entry?.$?.['android:name'] === ALIPAY_WALLET_PACKAGE,
    );
    if (!exists) {
      queriesBlock.package.push({
        $: { 'android:name': ALIPAY_WALLET_PACKAGE },
      });
    }
    return config;
  });

  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const pkg = config.android.package;
      const directory = path.join(
        config.modRequest.platformProjectRoot,
        'app/src/main/java',
        pkg.replace(/\./g, '/'),
        'payment',
      );
      await fs.mkdir(directory, { recursive: true });
      for (const name of ['AlipayModule.kt', 'AlipayPackage.kt']) {
        const source = await fs.readFile(path.join(__dirname, 'android', name), 'utf8');
        await fs.writeFile(
          path.join(directory, name),
          source.replace('package com.yiqikan.app.payment', `package ${pkg}.payment`),
        );
      }
      return config;
    },
  ]);

  return withMainApplication(config, (config) => {
    if (config.modResults.language !== 'kt') {
      throw new Error('Alipay payment requires the Kotlin MainApplication template');
    }
    let source = config.modResults.contents;
    const importLine = `import ${config.android.package}.payment.AlipayPackage`;
    if (!source.includes(importLine)) {
      source = source.replace(/(package [^\n]+\n)/, `$1\n${importLine}\n`);
    }
    if (!source.includes('add(AlipayPackage())')) {
      if (!source.includes('PackageList(this).packages.apply {')) {
        throw new Error('Cannot register AlipayPackage in MainApplication');
      }
      source = source.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n          add(AlipayPackage())',
      );
    }
    config.modResults.contents = source;
    return config;
  });
};
