// Builds historical versions from Git without switching or modifying the working tree.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { startTestServer } from './test-server.mjs';

const root = mkdtempSync(join(tmpdir(), 'changs-upgrade-'));
const site = join(root, 'site');
mkdirSync(site);
const servers = [];
const scenarios = [
  ['v101', '76422f1'], ['v102', '1402c88'], ['v12', 'b56f121'],
  ['v14', '72a6212'], ['v14', 'f28c8e3'],
];

try {
  const currentServer = await startTestServer('dist');
  servers.push(currentServer);
  const historicalServer = await startTestServer(site);
  servers.push(historicalServer);
  const historical = historicalServer.address + '/changs-journey/';
  for (const [test, revision] of scenarios) {
    const source = join(root, revision);
    mkdirSync(source);
    const archive = join(root, revision + '.tar');
    execFileSync('git', ['archive', '--format=tar', '--output=' + archive, revision]);
    execFileSync('tar', ['-xf', archive], { cwd: source });
    symlinkSync(resolve('node_modules'), join(source, 'node_modules'), 'junction');
    execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: source, stdio: 'inherit' });
    console.log(`\n${test} · ${revision}`);
    const child = spawn(process.execPath, [`tests/e2e/${test}.mjs`], {
      stdio: 'inherit',
      env: { ...process.env, SITE: site, OLD_DIST: join(source, 'dist'), UPG_BASE: historical,
        BASE: ['v101', 'v102'].includes(test) ? historical : currentServer.address + '/', TEST_BROWSER: 'chromium' },
    });
    const [code] = await once(child, 'close');
    if (code !== 0) throw new Error(`Upgrade test ${test} from ${revision} failed (${code})`);
  }
} finally {
  await Promise.all(servers.map(server => server.stop()));
  rmSync(root, { recursive: true, force: true });
}
