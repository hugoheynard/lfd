/**
 * **L'essai de la porte** (`documentation/folie-event/plan-scan.md`, § 7), sur
 * l'application construite : `pnpm build`, puis `node trial/check.mjs`. Sous
 * Chromium, une fausse caméra montre de vrais QR signés ; WebKit, quand il est
 * installé, refait le reste et lit un QR sur une toile filmée.
 *
 * Il ne dit rien de la nuit, d'un vrai téléphone, ni d'un vrai réseau.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AxeBuilder } from '@axe-core/playwright';
import { chromium, webkit } from '@playwright/test';

import { writeServiceWorker } from '../tools/write-service-worker.mjs';
import { modulesOf, writeCamera } from './fake-camera.mjs';
import { host } from './hosting.mjs';
import { serve, trialDoor } from './server.mjs';

const DIST = fileURLToPath(new URL('../dist/folie-event-door/browser', import.meta.url));
const SHOTS = process.env.TRIAL_SHOTS;
const PHONE = { width: 390, height: 844 };
const work = mkdtempSync(join(tmpdir(), 'door-trial-'));
const failures = [];

function check(label, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${label}${ok || detail === '' ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
}
const seen = (page, selector, timeout = 15_000) =>
  page
    .locator(selector)
    .first()
    .waitFor({ timeout })
    .then(
      () => true,
      () => false,
    );
const text = async (page, selector) =>
  ((await page.locator(selector).first().textContent()) ?? '').replace(/\s+/gu, ' ').trim();
async function until(condition, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await condition()) return true;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

async function look(page, name) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
  const { violations } = await new AxeBuilder({ page }).analyze();
  check(
    `axe : ${name}`,
    violations.length === 0,
    violations
      .flatMap(({ nodes }) => nodes.map((n) => `${n.target} : ${n.any[0]?.message ?? ''}`))
      .join(' | '),
  );
}

/** Une page de téléphone, ses erreurs de console et ses refus de politique de contenu relevés. */
async function phone(browser, origin, options = {}) {
  const context = await browser.newContext({ viewport: PHONE, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    // Une panne de réseau voulue par l'essai s'écrit aussi en console.
    if (message.type() === 'error' && !/Failed to load|net::|status of/u.test(message.text())) {
      errors.push(message.text());
    }
  });
  await page.goto(origin);
  return { context, page, errors };
}

async function openDoor(page) {
  await page.locator('fold-input input').fill('ouvrir-porte-a');
  await page.locator('[data-open]').click();
  return seen(page, '[data-start]');
}
async function searchAndPick(page, name) {
  await page.locator('[data-search]').click();
  await page.locator('app-name-search input').first().fill(name);
  await page.locator('[data-found]').first().click();
}

/** Le menu, la recherche, le thème clair et l'anglais : chacun passe aussi devant axe. */
async function theScreens(page, name) {
  await page.locator('[data-menu]').click();
  await look(page, `${name}-5a-menu`);
  await page.locator('[data-theme-choice] label').nth(1).click();
  await page.locator('[data-language-choice] label').nth(1).click();
  await page.locator('[data-close-menu]').click();
  check('la porte parle anglais', (await text(page, '[data-search]')) === 'Search');
  await look(page, `${name}-5b-clair-anglais`);
  await page.locator('[data-search]').click();
  await page.locator('app-name-search input').first().fill('durand');
  await look(page, `${name}-5c-recherche`);
  await page.locator('[data-close-search]').click();
  await page.locator('[data-menu]').click();
  await page.locator('[data-theme-choice] label').nth(2).click();
  await page.locator('[data-language-choice] label').nth(0).click();
  await page.locator('[data-close-menu]').click();
}

/** Tout ce qui ne demande pas de caméra : dans les deux navigateurs. */
async function withoutCamera(name, browser) {
  console.log(`\n${name}`);
  const directory = join(work, name);
  cpSync(DIST, directory, { recursive: true });
  const files = await host(directory, work);
  const door = trialDoor();
  door.add('t1', 'Ana Lopez', { attendeeName: 'Zoé Petit' });
  door.add('t2', 'Bruno Martin');
  door.add('t3', 'Chloé Durand');
  door.add('t4', 'David Roux');
  door.state.seats = [{ ticketId: 't1', tableNumber: 7, seatNumber: 3 }];
  let server = await serve(files.origin, door);
  const { origin } = server;
  const { context, page, errors } = await phone(browser, origin);
  const { state } = door;

  await look(page, `${name}-1-ouvrir`);
  await page.locator('fold-input input').fill('faux');
  await page.locator('[data-open]').click();
  check('un code faux est refusé, avec la suite à donner', await seen(page, '[data-refusal]'));
  check('l’accès s’ouvre et la liste se charge', await openDoor(page));
  check(
    'l’écran « prêt » dit que l’application s’ouvre sans réseau',
    await seen(page, '[data-check="offline"][data-state="done"]'),
  );
  check(
    'et que ce navigateur sait contrôler un billet',
    await seen(page, '[data-check="signatures"][data-state="done"]'),
  );
  await look(page, `${name}-2-pret`);

  await page.locator('[data-start]').click();
  await searchAndPick(page, 'zoe');
  check('le vert : le nom', (await text(page, '[data-verdict="enter"]')).includes('Zoé Petit'));
  check('le vert : la table', (await text(page, '[data-seat]')) === 'Table 7 · place 3');
  await look(page, `${name}-3-vert`);
  check(
    'le vert s’efface seul',
    await until(async () => !(await page.locator('[data-verdict]').count())),
  );
  check('le passage arrive au serveur', await until(() => state.passages.size === 1));

  await context.setOffline(true);
  await searchAndPick(page, 'ana');
  check(
    'sans réseau, le même billet est refusé avec son heure',
    /Déjà entré.*\d\d:\d\d · ici/u.test(await text(page, '[data-verdict="already_in"]')),
  );
  await look(page, `${name}-4-rouge`);
  await page.locator('[data-dismiss]').click();
  await searchAndPick(page, 'bruno');
  await page.locator('[data-dismiss]').click();
  await page.locator('[data-walk-in]').click();
  await page.locator('[data-walk-in]').click();
  await page.locator('[data-undo]').click();
  await page.locator('[data-exit]').click();
  check(
    'sans réseau, le compteur suit, un comptage annulé compris',
    await until(async () => (await text(page, '[data-present] strong')) === '2'),
  );
  check(
    'sans réseau, l’écran le dit',
    await until(async () => (await text(page, '[data-link]')).startsWith('Hors ligne')),
  );
  await look(page, `${name}-5-sans-reseau`);
  await theScreens(page, name);

  // Le serveur s'arrête pour de bon : la coupure simulée de Playwright fait échouer
  // tout rechargement dans WebKit, même servi par le service worker.
  await server.stop();
  await context.setOffline(false);
  await page.reload();
  check('rechargée sans réseau, l’application s’ouvre', await seen(page, '[data-start]'));
  await page.locator('[data-start]').click();
  await searchAndPick(page, 'bruno');
  check('et refuse encore le billet entré', await seen(page, '[data-verdict="already_in"]'));
  await page.locator('[data-dismiss]').click();

  // Le réseau revient, et la première réponse se perd en route.
  state.loseNext = true;
  await context.setOffline(true);
  server = await serve(files.origin, door, Number(new URL(origin).port));
  await context.setOffline(false);
  check('le réseau revenu, tout part', await until(() => state.passages.size === 4, 40_000));
  check(
    'une réponse perdue ne compte personne deux fois',
    await until(async () => (await text(page, '[data-link]')) === '', 40_000),
  );
  check('le compteur est juste', (await text(page, '[data-present] strong')) === '2');

  // Une version neuve est mise en ligne pendant la séance.
  const page1 = await page.locator('html').evaluate(() => document.title);
  const index = join(directory, 'index.html');
  writeFileSync(
    index,
    readFileSync(index, 'utf8').replace(/<title>.*<\/title>/u, '<title>Version neuve</title>'),
  );
  const { version } = writeServiceWorker(directory);
  await until(async () => {
    const online = await fetch(`${files.origin}/service-worker.js`).catch(() => null);
    return online !== null && (await online.text()).includes(version);
  });
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
  await page.waitForTimeout(1_500);
  await page.reload();
  await seen(page, '[data-start]');
  check('en pleine séance, la version ne change pas', (await page.title()) === page1);

  // La séance finit sans réseau, un passage encore à envoyer.
  await page.locator('[data-start]').click();
  await context.setOffline(true);
  await searchAndPick(page, 'chloé');
  await seen(page, '[data-verdict="enter"]');
  await page.evaluate(() => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + 2 * 3_600_000;
  });
  check('à la fin, l’écran le dit et compte ce qui reste', await seen(page, '[data-left]'));
  const kept = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const opening = indexedDB.open('folie-event-door');
        opening.onsuccess = () => {
          const db = opening.result;
          const names = ['session', 'tickets', 'seats', 'passages'];
          const tx = db.transaction(names);
          const reads = names.map((name) => tx.objectStore(name).getAll());
          tx.oncomplete = () => {
            db.close();
            resolve(JSON.stringify(reads.map(({ result }) => result)));
          };
        };
      }),
  );
  check(
    'les noms sont effacés du téléphone, le passage non',
    !/Lopez|Durand|Petit/u.test(kept) && kept.includes('"t3"'),
  );
  await look(page, `${name}-6-fin`);
  state.endsAt = Date.now() - 1_000;
  await context.setOffline(false);
  check(
    'l’accès de scan fini, le dépôt passe quand même',
    await until(() => state.passages.size === 5, 70_000),
  );
  check('tout reçu, le bilan s’affiche', await seen(page, '[data-arrived]', 40_000));
  check(
    'le bilan compte les entrées et les refus',
    (await text(page, '[data-entries]')) === '4' && (await text(page, '[data-refusals]')) === '2',
  );
  await look(page, `${name}-8-bilan`);
  await page.locator('[data-close-recap]').click();
  check('puis le téléphone est vide', await seen(page, '[data-all-received]'));
  check('hors séance, la version neuve est proposée', await seen(page, '[data-update]'));
  await page.locator('[data-update]').click();
  check(
    'et s’applique sur le geste',
    await until(async () => (await page.title().catch(() => '')) === 'Version neuve'),
  );

  // Coupé par le responsable.
  state.endsAt = Date.now() + 3_600_000;
  await openDoor(page);
  await page.locator('[data-start]').click();
  state.revoked = true;
  await page.locator('[data-walk-in]').click();
  check('un accès coupé se ferme et le dit', await seen(page, '[data-cut]'));
  await look(page, `${name}-7-coupe`);
  await page.locator('[data-forget]').click();
  check('puis s’efface', await seen(page, '[data-given-back]'));

  // Un second onglet.
  const second = await context.newPage();
  await second.goto(origin);
  check('un second onglet s’arrête', (await text(second, 'main')).includes('déjà ouverte'));
  check('aucune erreur en console', errors.length === 0, errors.join(' | '));
  await context.close();
  await server.stop();
  await files.stop();
}

/** La vraie lecture : l'image, le moteur, la signature, le verdict. */
async function withCamera(files) {
  console.log('\nchromium, avec la fausse caméra');
  const door = trialDoor();
  door.add('t1', 'Ana Lopez');
  door.add('t2', 'Bruno Martin', { state: 'cancelled', given: true });
  door.add('t3', 'Chloé Durand');
  const forged = door.qrOf('t1').replace('t1', 't9');
  const film = join(work, 'camera.y4m');
  writeCamera(film, [
    { text: null, seconds: 2 },
    { text: door.qrOf('t1'), seconds: 5 },
    { text: null, seconds: 3 },
    { text: forged, seconds: 3 },
    { text: null, seconds: 3 },
    { text: door.qrOf('t2'), seconds: 3 },
    { text: null, seconds: 3 },
    { text: door.qrOf('t7'), seconds: 3 },
    { text: null, seconds: 3 },
    { text: door.qrOf('t3', 'k0'), seconds: 3 },
    { text: null, seconds: 3 },
    { text: 'https://exemple.test', seconds: 3 },
    { text: null, seconds: 3 },
  ]);
  const browser = await chromium.launch({
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${film}`,
    ],
  });
  const server = await serve(files.origin, door);
  const { context, page, errors } = await phone(browser, server.origin, {
    permissions: ['camera'],
  });
  await openDoor(page);
  // Retirée après le chargement : le téléphone l'apprend en envoyant le premier passage.
  door.state.withdrawnKids.push('k0');
  await page.locator('[data-start]').click();
  check('la caméra lit', await seen(page, '[data-camera-reading]'));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'camera-0-viseur.png') });
  const verdicts = [];
  // Chaque verdict est relevé quand il paraît ; les rouges se ferment comme à la porte.
  const deadline = Date.now() + 75_000;
  let last = null;
  while (Date.now() < deadline && new Set(verdicts).size < 7) {
    const kind = await page
      .locator('[data-verdict]')
      .getAttribute('data-verdict', { timeout: 300 })
      .catch(() => null);
    if (kind !== null && kind !== last) {
      verdicts.push(kind);
      if (SHOTS)
        await page.screenshot({ path: join(SHOTS, `camera-${verdicts.length}-${kind}.png`) });
      if (kind !== 'enter') await page.locator('[data-dismiss]').click();
      last = kind;
    }
    if (kind === null) last = null;
  }
  const expected = [
    'enter',
    'forged',
    'given',
    'not_listed',
    'withdrawn',
    'not_a_ticket',
    'already_in',
  ];
  check(
    'chaque QR rend son verdict : valide, faux, donné, hors liste, clé retirée, autre code, puis déjà entré',
    expected.every((kind) => verdicts.includes(kind)),
    verdicts.join(', '),
  );
  check(
    'un billet tenu cinq secondes ne se refuse pas lui-même',
    verdicts[verdicts.indexOf('enter') + 1] !== 'already_in',
    verdicts.join(', '),
  );
  check('une clé retirée ne fait pas recharger la liste', door.state.loads === 1);
  check('seul le billet valide est entré', await until(() => door.state.passages.size === 1));
  check('aucune erreur en console', errors.length === 0, errors.join(' | '));
  await context.close();
  await browser.close();
  await server.stop();
}

/**
 * WebKit n'a pas de fausse caméra : on lui donne une toile filmée à la place.
 * Ce que l'essai prouve : la vidéo, le moteur WebAssembly et la signature.
 */
async function withPaintedCamera(browser, files) {
  console.log('\nwebkit, avec une toile filmée');
  const door = trialDoor();
  door.add('t1', 'Ana Lopez');
  const server = await serve(files.origin, door);
  const context = await browser.newContext({ viewport: PHONE });
  await context.addInitScript(
    (modules) => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ink = canvas.getContext('2d');
      const paint = () => {
        ink.fillStyle = '#fff';
        ink.fillRect(0, 0, 640, 480);
        ink.fillStyle = '#000';
        modules.forEach((row, y) =>
          row.forEach((dark, x) => dark && ink.fillRect(180 + x * 7, 100 + y * 7, 7, 7)),
        );
      };
      setInterval(paint, 100);
      const getUserMedia = async () => canvas.captureStream(10);
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia } });
    },
    modulesOf(door.qrOf('t1')),
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(server.origin);
  await openDoor(page);
  await page.locator('[data-start]').click();
  check(
    'le moteur lit le QR et le billet passe au vert',
    await seen(page, '[data-verdict="enter"]'),
  );
  check('le passage arrive au serveur', await until(() => door.state.passages.size === 1));
  check('aucune erreur dans la page', errors.length === 0, errors.join(' | '));
  await context.close();
  await server.stop();
}

/** Ce que l'hébergeur répond, avant tout service worker. */
async function answersOnline(files) {
  const page = await fetch(files.origin);
  const policy = page.headers.get('content-security-policy') ?? '';
  check('la page a sa politique de contenu', policy.includes("default-src 'self'"));
  const absent = await fetch(`${files.origin}/main-absent.js`);
  check('un fichier absent rend 404, jamais la page', absent.status === 404);
}

let published = null;
try {
  published = await host(DIST, work);
  await answersOnline(published);
  const chrome = await chromium.launch();
  await Promise.all([withoutCamera('chromium', chrome), withCamera(published)]);
  await chrome.close();
  if (existsSync(webkit.executablePath())) {
    const safari = await webkit.launch();
    await Promise.all([withoutCamera('webkit', safari), withPaintedCamera(safari, published)]);
    await safari.close();
  } else if (process.env.CI) {
    check('WebKit est installé', false);
  } else {
    console.log('\n– WebKit absent de ce poste : la CI le passera.');
  }
} finally {
  await published?.stop();
  rmSync(work, { recursive: true, force: true });
}
if (failures.length > 0) {
  console.error(`\n${failures.length} échec(s) : ${failures.join(' ; ')}`);
  process.exit(1);
}
