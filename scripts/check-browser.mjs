// Shared by CI and local Windows/macOS/Linux runs. Install the Playwright browsers first.
import { spawn } from 'node:child_process';
import { once } from 'node:events';

import { startTestServer } from './test-server.mjs';

const server = await startTestServer('dist');
try {
  const checks = [
    ['v147', 'webkit'], ['v147', 'chromium'],
    ['run', 'chromium'], ['v105', 'chromium'], ['v11', 'chromium'], ['v13', 'chromium'],
    ['v14', 'chromium'], ['fidelity-v14', 'chromium'], ['v14', 'webkit'], ['v141', 'chromium'], ['v141', 'webkit'], ['v145', 'chromium'], ['v145', 'webkit'], ['v146', 'chromium'], ['v146', 'webkit'], ['v148', 'chromium'], ['v148', 'webkit'], ['v1410', 'chromium'], ['v1410', 'webkit'],
  ];
  for (const [name, browser] of checks) {
    console.log(`\n${name} · ${browser}`);
    const child = spawn(process.execPath, [`tests/e2e/${name}.mjs`], {
      stdio: 'inherit', env: { ...process.env, BASE: server.address + '/', TEST_BROWSER: browser },
    });
    const [code] = await once(child, 'close');
    if (code !== 0) throw new Error(`${name} on ${browser} failed (${code})`);
  }
} finally {
  await server.stop();
}
