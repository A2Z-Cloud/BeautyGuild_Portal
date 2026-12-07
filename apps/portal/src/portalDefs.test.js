import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// The journey definitions the Staff Workspace widget copies from the portal must run anywhere, so they may not import
// the browser, React or the bundler (P7, Staff Workspace round 2 spec).
const here = dirname(fileURLToPath(import.meta.url));
const scripts = join(here, '..', 'scripts');
const names = readFileSync(join(scripts, 'portal-defs.list'), 'utf8')
  .split('\n')
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'));
const read = f => readFileSync(join(here, f), 'utf8');
// Comments and strings are not code: strip block and line comments before looking for imports.
const code = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const specifiers = s => {
  const out = [];
  const re =
    /(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[\s;])import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]|\brequire\(\s*['"]([^'"]+)['"]/gm;
  let m;
  while ((m = re.exec(s))) out.push(m[1] || m[2] || m[3] || m[4]);
  return out;
};

test('the shared definitions list names the six spec files and nothing missing on disk', () => {
  for (const f of ['insuranceInputs.js', 'accreditationInputs.js', 'phones.js', 'startDate.js', 'legal.js'])
    assert.ok(names.includes(f), f + ' is shared');
  assert.ok(names.includes('logic.mjs'), 'logic is shared (the file is logic.mjs)');
  for (const f of names) assert.ok(existsSync(join(here, f)), f + ' exists');
});

test('shared definitions import only other shared files: no browser, React or bundler-only imports', () => {
  for (const f of names) {
    const src = code(read(f));
    for (const spec of specifiers(src)) {
      assert.ok(spec.startsWith('./'), f + ' imports "' + spec + '": only relative shared files are allowed');
      assert.ok(
        !/\.(jsx|tsx|css|scss|svg|png|json)$/.test(spec) && !/[?]/.test(spec),
        f + ' imports an asset: ' + spec,
      );
      assert.ok(names.includes(spec.slice(2)), f + ' imports ' + spec + ' which is not in scripts/portal-defs.list');
    }
    assert.ok(!/import\.meta\.(env|glob|hot)/.test(src), f + ' uses a bundler-only import.meta');
    assert.ok(
      !/\b(window|document|navigator|localStorage|sessionStorage)\s*[.[]/.test(src),
      f + ' touches a browser global',
    );
  }
});

test('sync-widget-defs.sh copies the files and --check catches a drifted snapshot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'widget-'));
  try {
    const run = (...args) => spawnSync(join(scripts, 'sync-widget-defs.sh'), args, { encoding: 'utf8' });
    assert.equal(run('--check', dir).status, 1, 'an empty widget does not match');
    assert.equal(run(dir).status, 0);
    assert.equal(run('--check', dir).status, 0, 'a fresh sync matches');
    for (const f of names) assert.equal(read(f), readFileSync(join(dir, 'portal-defs', f), 'utf8'));
    writeFileSync(join(dir, 'portal-defs', 'legal.js'), '// stale\n');
    const drift = run('--check', dir);
    assert.equal(drift.status, 1);
    assert.match(drift.stderr, /DIFFERS {2}legal\.js/);
    assert.equal(run(dir).status, 0);
    writeFileSync(join(dir, 'portal-defs', 'extra.js'), '');
    assert.match(run('--check', dir).stderr, /EXTRA/);
    assert.equal(run('--check', join(dir, 'nope')).status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
