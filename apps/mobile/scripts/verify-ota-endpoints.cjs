const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

const productionOrigin = new URL(require('../app.json').expo.updates.url).origin;

function verifyEndpointInstructions(disassembly, platform, endpoints) {
  for (const [name, expected] of Object.entries(endpoints)) {
    // Hermes' non-pretty dump prints the complete string table and operand IDs.
    const entry = new RegExp(`^Function<${name}>[^\\n]*:\\r?\\n(?:Offset in debug table:[^\\n]*\\n)?\\[@ 0\\] LoadConstString(?:LongIndex)? \\d+<Reg8>, (\\d+)<UInt(?:16|32)>`, 'm');
    const stringId = entry.exec(disassembly)?.[1];
    const actual = stringId && new RegExp(`^s${stringId}\\[ASCII, [^\\n]+?\\]: ([^\\r\\n]+)$`, 'm').exec(disassembly)?.[1];
    if (actual?.replace(/\/+$/, '') !== expected.replace(/\/+$/, '')) {
      throw new Error(`${platform} OTA: ${name} does not use the expected endpoint`);
    }
  }
}

function verifyOtaEndpoints(directory, { web = productionOrigin, server = productionOrigin } = {}) {
  const reactNativeRequire = createRequire(require.resolve('react-native/package.json'));
  const compilerRoot = path.dirname(reactNativeRequire.resolve('hermes-compiler/package.json'));
  const compilerDir = { darwin: 'osx-bin', linux: 'linux64-bin', win32: 'win64-bin' }[process.platform];
  if (!compilerDir) throw new Error(`Hermes OTA verification is unavailable on ${process.platform}`);
  const compiler = path.join(compilerRoot, 'hermesc', compilerDir, process.platform === 'win32' ? 'hermesc.exe' : 'hermesc');
  const release = JSON.parse(readFileSync(path.join(directory, 'release.json'), 'utf8'));
  const root = path.resolve(directory);
  for (const platform of ['android', 'ios']) {
    const launch = path.resolve(root, release.platforms[platform].launchAsset.path);
    if (!launch.startsWith(root + path.sep)) throw new Error('OTA bundle path escapes release');
    const disassembly = execFileSync(compiler, ['-b', '-dump-bytecode', '-pretty=false', launch], {
      encoding: 'utf8', maxBuffer: 96 * 1024 * 1024,
    });
    verifyEndpointInstructions(disassembly, platform, { resolveWebUrl: web, resolveServerUrl: server });
  }
}

if (require.main === module) {
  try {
    verifyOtaEndpoints(process.argv[2]);
    console.log('Verified production endpoints in both mobile bundles');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { productionOrigin, verifyEndpointInstructions, verifyOtaEndpoints };
