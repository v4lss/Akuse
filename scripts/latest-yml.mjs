// Writes latest.yml for a release, next to the Tauri installer.
//
// The Electron builds look for updates with electron-updater, which reads
// latest.yml from the newest GitHub release of v4lss/Akuse. Uploading this
// file with the installer makes them offer the Tauri version as an update;
// the installer then removes the Electron one (src-tauri/windows/hooks.nsh).
// The Tauri builds do not need it: they read the release's *-setup.exe.
//
// usage: node scripts/latest-yml.mjs
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version, productName } = JSON.parse(
  readFileSync(join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'),
);
const name = `${productName}_${version}_x64-setup.exe`;
const installer = join(root, 'src-tauri', 'target', 'release', 'bundle', 'nsis', name);

// GitHub turns spaces in asset names into dots: a name without them keeps
// the url in latest.yml and the uploaded file the same
if (/\s/.test(name)) throw new Error(`asset name must not contain spaces: ${name}`);

const bytes = readFileSync(installer);
const sha512 = createHash('sha512').update(bytes).digest('base64');
const { size } = statSync(installer);

const yml = `version: ${version}
files:
  - url: ${name}
    sha512: ${sha512}
    size: ${size}
path: ${name}
sha512: ${sha512}
releaseDate: '${new Date().toISOString()}'
`;
const out = join(dirname(installer), 'latest.yml');
writeFileSync(out, yml);
console.log(`${out}\n\n${yml}`);
