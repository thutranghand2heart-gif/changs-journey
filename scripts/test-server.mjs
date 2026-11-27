import { spawn } from 'node:child_process';
import { once } from 'node:events';

export async function startTestServer(directory) {
  const child = spawn(process.execPath, ['scripts/serve.mjs', directory, '0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  async function stop() {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    const stopped = once(child, 'close');
    child.kill();
    await stopped;
  }
  let timer;
  try {
    const address = await Promise.race([
      (async () => {
        child.stdout.setEncoding('utf8');
        let output = '';
        for await (const chunk of child.stdout) {
          output += chunk;
          const match = output.match(/http:\/\/localhost:\d+\b/);
          if (match) return match[0];
        }
        throw new Error('Test server exited before publishing an address');
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Test server did not start')), 10_000); }),
      once(child, 'error').then(([error]) => { throw error; }),
    ]);
    return { address, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
