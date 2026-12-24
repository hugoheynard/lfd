/// <reference lib="webworker" />
import type { WorkerStatus } from './messages';

declare const self: ServiceWorkerGlobalScope;
/** Posé en tête du fichier par `tools/write-service-worker.mjs` : la version, et tous ses fichiers. */
declare const BUILD: { readonly version: string; readonly files: readonly string[] };

/**
 * **L'application hors réseau** (`plan-scan.md`, § 6). Un cache par version, et
 * un pointeur gardé à part qui dit laquelle servir. Tout worker le lit : celui
 * d'une version neuve, activé seul au redémarrage du téléphone, sert encore la
 * version choisie. `/api/` n'est jamais intercepté.
 */
const FILES = 'door-files-';
const CHOICE = 'door-choice';
const POINTER = '/__version';
/** La liste des fichiers d'une version, gardée avec elle : c'est ce qui la dit complète. */
const LISTING = '/__files';
/** Son adresse chez l'hébergeur : `/index.html` y renvoie, et un navigateur refuse une page gardée d'un renvoi. */
const PAGE = '/';

const cacheOf = (version: string) => caches.open(FILES + version);

async function isComplete(version: string): Promise<boolean> {
  if (!(await caches.has(FILES + version))) {
    return false;
  }
  const cache = await cacheOf(version);
  const listing: unknown = await (await cache.match(LISTING))?.json();
  if (!Array.isArray(listing) || listing.length === 0) {
    return false;
  }
  const kept = new Set((await cache.keys()).map(({ url }) => new URL(url).pathname));
  return listing.every((file) => kept.has(String(file)));
}

async function chosen(): Promise<string | null> {
  const pointer = await (await caches.open(CHOICE)).match(POINTER);
  return pointer === undefined ? null : pointer.text();
}

async function choose(version: string): Promise<void> {
  await (await caches.open(CHOICE)).put(POINTER, new Response(version));
}

/** La version à servir : la choisie, sinon la nôtre si elle est entière ; `null` : aucune. */
async function served(): Promise<string | null> {
  const version = await chosen();
  if (version !== null && (await isComplete(version))) {
    return version;
  }
  if (await isComplete(BUILD.version)) {
    await choose(BUILD.version);
    return BUILD.version;
  }
  return null;
}

async function install(): Promise<void> {
  const cache = await cacheOf(BUILD.version);
  await cache.addAll(BUILD.files.map((file) => new Request(file, { cache: 'reload' })));
  // Écrite en dernier : une version interrompue n'est jamais dite complète.
  await cache.put(LISTING, Response.json(BUILD.files));
  await served();
  await self.skipWaiting();
}

async function activate(): Promise<void> {
  const keep = new Set([CHOICE, FILES + BUILD.version, FILES + ((await chosen()) ?? '')]);
  const names = await caches.keys();
  await Promise.all(names.filter((name) => !keep.has(name)).map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function answer(request: Request): Promise<Response> {
  if (request.mode === 'navigate') {
    const version = await served();
    const page = version === null ? undefined : await (await cacheOf(version)).match(PAGE);
    return page ?? fetch(request);
  }
  const version = await chosen();
  const own = version === null ? undefined : await (await cacheOf(version)).match(request);
  // Le nom d'un fichier porte son empreinte : le même nom est le même fichier, d'où qu'il vienne.
  return own ?? (await caches.match(request)) ?? fetch(request);
}

async function status(): Promise<WorkerStatus> {
  const version = await served();
  return {
    complete: version !== null,
    updateReady: version !== BUILD.version && (await isComplete(BUILD.version)),
  };
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (
    request.method === 'GET' &&
    origin === self.location.origin &&
    !pathname.startsWith('/api/')
  ) {
    event.respondWith(answer(request));
  }
});

self.addEventListener('message', (event) => {
  const [port] = event.ports;
  const type: unknown = Reflect.get(Object(event.data), 'type');
  event.waitUntil(
    (async () => {
      if (type === 'update' && (await isComplete(BUILD.version))) {
        await choose(BUILD.version);
      }
      port?.postMessage(await status());
    })(),
  );
});
