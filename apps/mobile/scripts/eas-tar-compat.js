/**
 * EAS build hook (eas-build-post-install): runs on the build server after dependencies are installed and
 * before `expo prebuild`.
 *
 * The root override pins "tar" to a patched 7.x, so npm installs no "tar" where the Expo CLI looks for it,
 * and the Expo CLI expects the tar 6 export shape. This serves the patched tar 7 through a small adapter,
 * the same way the "Provide tar for the Expo CLI" step does in .github/workflows/mobile-build.yml.
 * It does nothing when the Expo CLI can already load "tar".
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..', '..', '..');
const cli = path.join(root, 'node_modules', '@expo', 'cli');

try {
  require.resolve('tar', { paths: [cli] });
  console.log('[tar-compat] the Expo CLI already resolves "tar"; nothing to do');
  process.exit(0);
} catch {
  // fall through and provide it
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tar-compat-'));
execFileSync('npm', ['install', '--prefix', dir, '--no-audit', '--no-fund', 'tar7@npm:tar@7.5.21'], { stdio: 'inherit' });

const target = path.join(root, 'node_modules', 'tar');
fs.mkdirSync(target, { recursive: true });
fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({ name: 'tar', version: '6.2.1-compat', main: 'index.js' }, null, 2));
fs.writeFileSync(
  path.join(target, 'index.js'),
  `const t = require(${JSON.stringify(path.join(dir, 'node_modules', 'tar7'))});\n` +
    'module.exports = { extract: t.extract, create: t.create, list: t.list, x: t.x, c: t.c, t: t.t };\n',
);
require.resolve('tar', { paths: [cli] });
console.log('[tar-compat] provided "tar" for the Expo CLI at', target);
