import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import vm from 'node:vm';

import ts from 'typescript';

import { describeBuild, writeServiceWorker } from './write-service-worker.mjs';

const ORIGIN = 'https://porte.test';
let directory;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'door-sw-'));
  mkdirSync(join(directory, 'barcode-engine'));
  build('1');
});
afterEach(() => rmSync(directory, { recursive: true }));

function build(content) {
  writeFileSync(join(directory, 'index.html'), `page ${content}`);
  writeFileSync(join(directory, 'main.js'), content);
  writeFileSync(join(directory, 'barcode-engine/engine.wasm'), 'moteur');
  writeFileSync(join(directory, '_headers'), '/*');
}

/** L'hébergeur : la page est à `/`, et `/index.html` y renvoie. */
function hosted(path) {
  assert.notEqual(path, '/index.html', 'une page gardée d’un renvoi ne se rouvre pas');
  return readFileSync(join(directory, path === '/' ? 'index.html' : path));
}

/** Les caches du navigateur, en mémoire : partagés par toutes les versions du worker. */
class Caches {
  all = new Map();
  has = async (name) => this.all.has(name);
  keys = async () => [...this.all.keys()];
  delete = async (name) => this.all.delete(name);
  open = async (name) => {
    if (!this.all.has(name)) this.all.set(name, new Map());
    const kept = this.all.get(name);
    const path = (key) => new URL(typeof key === 'string' ? key : key.url, ORIGIN).pathname;
    return {
      match: async (key) => kept.get(path(key))?.clone(),
      put: async (key, response) => void kept.set(path(key), response),
      keys: async () => [...kept.keys()].map((key) => ({ url: ORIGIN + key })),
      addAll: async (requests) => {
        const got = requests.map((r) => [path(r), hosted(path(r))]);
        for (const [key, body] of got) kept.set(key, new Response(body));
      },
    };
  };
  match = async (key) => {
    for (const name of this.all.keys()) {
      const found = await (await this.open(name)).match(key);
      if (found) return found;
    }
    return undefined;
  };
}

/** Installe et active le worker du build courant. */
async function worker(caches) {
  writeServiceWorker(directory);
  const listeners = {};
  const self = {
    location: { origin: ORIGIN },
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener: (type, listener) => (listeners[type] = listener),
  };
  class LocalRequest {
    constructor(path) {
      this.url = new URL(path, ORIGIN).href;
    }
  }
  const fetchOnline = async () => new Response('réseau');
  vm.runInNewContext(readFileSync(join(directory, 'service-worker.js'), 'utf8'), {
    self,
    caches,
    Response,
    Request: LocalRequest,
    URL,
    fetch: fetchOnline,
  });
  const run = async (type, event = {}) => {
    let done;
    listeners[type]({ ...event, waitUntil: (work) => (done = work) });
    await done;
  };
  await run('install');
  await run('activate');
  return {
    async get(path, mode = 'no-cors', method = 'GET') {
      let answer = null;
      const request = { url: ORIGIN + path, mode, method };
      listeners.fetch({ request, respondWith: (work) => (answer = work) });
      return answer === null ? null : (await answer).text();
    },
    async ask(type) {
      let said;
      await run('message', { data: { type }, ports: [{ postMessage: (data) => (said = data) }] });
      return { ...said };
    },
  };
}

test('garde tous les fichiers servis, et change de version avec leur contenu', () => {
  const first = describeBuild(directory);
  assert.deepEqual(first.files, ['/barcode-engine/engine.wasm', '/', '/main.js']);
  build('2');
  assert.notEqual(describeBuild(directory).version, first.version);
});

/** Régression : la page gardée sous `/index.html` ne se rouvrait plus une fois en ligne. */
test('ouvre la page et ses fichiers sans réseau ; l’API et les envois lui échappent', async () => {
  const one = await worker(new Caches());
  assert.equal(await one.get('/', 'navigate'), 'page 1');
  assert.equal(await one.get('/barcode-engine/engine.wasm'), 'moteur');
  assert.equal(await one.get('/api/lfd/folie-event/door/session'), null);
  assert.equal(await one.get('/main.js', 'no-cors', 'POST'), null);
  assert.deepEqual(await one.ask('status'), { complete: true, updateReady: false });
});

test('une version neuve, même active, sert encore l’ancienne jusqu’au geste', async () => {
  const caches = new Caches();
  await worker(caches);
  build('2');
  const two = await worker(caches);
  assert.equal(await two.get('/', 'navigate'), 'page 1');
  assert.equal(await two.get('/main.js'), '1');
  assert.deepEqual(await two.ask('status'), { complete: true, updateReady: true });
  assert.deepEqual(await two.ask('update'), { complete: true, updateReady: false });
  assert.equal(await two.get('/', 'navigate'), 'page 2');
});

test('la version choisie abîmée par le navigateur laisse la place à une version entière', async () => {
  const caches = new Caches();
  await worker(caches);
  build('2');
  const two = await worker(caches);
  const [first] = [...caches.all.entries()].find(([name]) => name.startsWith('door-files-'));
  caches.all.get(first).delete('/main.js');
  assert.equal(await two.get('/', 'navigate'), 'page 2');
});

test('sans aucune version entière, il demande au réseau et le dit', async () => {
  const caches = new Caches();
  const one = await worker(caches);
  caches.all.clear();
  assert.equal(await one.get('/', 'navigate'), 'réseau');
  assert.deepEqual(await one.ask('status'), { complete: false, updateReady: false });
});

test("la porte n'a ni adresse publique, ni liaison, ni page servie pour un fichier absent", () => {
  const url = new URL('../wrangler.jsonc', import.meta.url);
  const { config } = ts.parseConfigFileTextToJson(url.pathname, readFileSync(url, 'utf8'));
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.routes, undefined);
  assert.equal(config.services, undefined);
  assert.equal(config.main, undefined);
  assert.equal(config.assets.not_found_handling, 'none');
});
