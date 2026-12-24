/**
 * **Les fichiers, servis comme en ligne** : le serveur d'assets de Cloudflare
 * (`wrangler dev`) sous la vraie configuration, un dossier publié par serveur.
 * Un serveur écrit à la main répond autrement que lui : `/index.html` y rendait
 * la page, là où Cloudflare renvoie vers `/`.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const START_TIMEOUT_MS = 45_000;

const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** @param work un dossier jetable, pour l'état de `wrangler`. */
export async function host(directory, work) {
  const [port, inspector] = [await freePort(), await freePort()];
  const args = ['--assets', directory, '--ip', '127.0.0.1', '--port', String(port)];
  const state = ['--persist-to', mkdtempSync(join(work, 'wrangler-'))];
  const child = spawn(
    'npx',
    ['wrangler', 'dev', ...args, ...state, '--inspector-port', String(inspector)],
    { cwd: ROOT, detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } },
  );
  let log = '';
  child.stdout.on('data', (chunk) => (log += chunk));
  child.stderr.on('data', (chunk) => (log += chunk));
  const origin = `http://127.0.0.1:${port}`;
  const stop = async () => {
    if (child.exitCode !== null) return;
    const closed = new Promise((resolve) => child.once('close', resolve));
    process.kill(-child.pid, 'SIGTERM');
    await closed;
  };
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline && child.exitCode === null) {
    const answer = await fetch(origin, { signal: AbortSignal.timeout(2_000) }).catch(() => null);
    if (answer?.ok) return { origin, stop };
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  await stop();
  throw new Error(`wrangler n'a pas démarré :\n${log}`);
}
