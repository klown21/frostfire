// stamp-sw.mjs - writes a fingerprint of all game files into public/sw.js (the BUILD value).
// Run: npm run stamp        (after any change to a file in public/)
// The fingerprint covers every file under public/ plus the worker logic itself (sw.js without
// its BUILD line). It changes whenever a file or the worker changes, so every device sees
// that a new version is ready and gets a fresh cache.
// tests/pwa.test.js runs the same functions and fails when BUILD is out of date.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const SW_FILE = join(PUBLIC, 'sw.js');

/** All files under public/, as sorted site paths, without sw.js itself. */
export function listPublicFiles(root = PUBLIC, skip = 'sw.js') {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else {
        const rel = relative(root, full).split(sep).join('/');
        if (rel !== skip) out.push(rel);
      }
    }
  };
  walk(root);
  return out.sort();
}

/** Short fingerprint of every game file plus the worker logic (path + bytes). */
export function fingerprintPublic(root = PUBLIC) {
  const hash = createHash('sha256');
  for (const rel of listPublicFiles(root)) {
    hash.update(rel);
    hash.update('\0');
    hash.update(readFileSync(join(root, rel)));
    hash.update('\0');
  }
  // the worker source, without its own BUILD line, so a logic change starts a new cache
  const swSource = readFileSync(join(root, 'sw.js'), 'utf8');
  hash.update('sw.js');
  hash.update('\0');
  hash.update(workerBuild(swSource));
  hash.update('\0');
  return hash.digest('hex').slice(0, 10);
}

/** Short fingerprint of the worker source without its own BUILD line. */
export function workerBuild(swSource) {
  return swSource.replace(/const BUILD = '[^']*';/, "const BUILD = '';");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const build = fingerprintPublic();
  const source = readFileSync(SW_FILE, 'utf8');
  if (!/const BUILD = '[^']*';/.test(source)) {
    console.error('public/sw.js has no "const BUILD = \'...\';" line to stamp');
    process.exit(1);
  }
  const next = source.replace(/const BUILD = '[^']*';/, `const BUILD = '${build}';`);
  writeFileSync(SW_FILE, next);
  console.log(`stamped public/sw.js with BUILD ${build}`);
}
