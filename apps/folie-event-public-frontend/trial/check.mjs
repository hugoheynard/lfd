/**
 * L'essai de la maquette (FE0, `documentation/folie-event/plan-front.md`, § 8) :
 * lance la passerelle, le site et l'API d'essai en local, pose les questions du
 * plan, puis arrête tout. À lancer après `pnpm build`.
 *
 * Il ne dit rien du vrai réseau de Cloudflare : ni la limite de démarrage, ni le
 * cache par centre de données ne se mesurent en local.
 */
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { chromium, webkit } from '@playwright/test';

import { buy, stubStripe } from './stripe-stub.mjs';
import { askPersonalPages, passThrough, seatAndAnswer } from './table-check.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const STATE = fileURLToPath(new URL('../.wrangler/trial-check', import.meta.url));
const PORT = 8791;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const PAGE = '/evenements/soiree-d-essai';
/** Le prix et les places de l'API d'essai : ils ne doivent jamais être dans le HTML. */
const LIVE_FIGURES = ['4173', '41,73', '5219', '52,19', '8261', 'priceCents', 'leftAtPrice'];
const START_TIMEOUT_MS = 30_000;

const failures = [];
const skipped = [];
function check(label, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${label}${detail === '' ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
}

async function start() {
  const configs = [
    'trial/gateway.wrangler.jsonc',
    'trial/site.wrangler.jsonc',
    'trial/api.wrangler.jsonc',
  ];
  const child = spawn(
    'npx',
    [
      'wrangler',
      'dev',
      ...configs.flatMap((c) => ['-c', c]),
      '--port',
      String(PORT),
      '--persist-to',
      STATE,
    ],
    { cwd: ROOT, detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } },
  );
  let log = '';
  child.stdout.on('data', (chunk) => (log += chunk));
  child.stderr.on('data', (chunk) => (log += chunk));
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline && child.exitCode === null && !log.includes('Build failed')) {
    const answer = await fetch(`${ORIGIN}/api/lfd/pret`, {
      signal: AbortSignal.timeout(2_000),
    }).catch(() => null);
    if (answer !== null && answer.status === 404) {
      return { stop: () => stop(child), log: () => log };
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  await stop(child);
  throw new Error(`wrangler n'a pas démarré :\n${log}`);
}

async function stop(child) {
  if (child.exitCode !== null) return;
  const closed = new Promise((resolve) => child.once('close', resolve));
  process.kill(-child.pid, 'SIGTERM');
  await closed;
}

const get = async (path, init) => {
  const from = performance.now();
  const response = await fetch(`${ORIGIN}${path}`, {
    signal: AbortSignal.timeout(10_000),
    ...init,
  });
  const html = await response.text();
  return {
    response,
    html,
    ms: Math.round(performance.now() - from),
    from: response.headers.get('x-page-from'),
  };
};

/** Les lectures arrivées à l'API d'essai. */
const readings = async () => (await fetch(`${ORIGIN}/api/lfd/lectures`)).json();

async function askServer() {
  const first = await get(PAGE);
  check(
    'la page est rendue par le serveur',
    first.response.status === 200 && first.html.includes("La Soirée d'essai"),
    `${first.from}, ${first.ms} ms, ${first.html.length} caractères`,
  );
  check('fold-ng est rendu dans le HTML', /<fold-ticket[^>]*>[\s\S]*Billets/u.test(first.html));
  check(
    'ni prix ni places dans le HTML',
    LIVE_FIGURES.every((figure) => !first.html.includes(figure)),
    LIVE_FIGURES.filter((figure) => first.html.includes(figure)).join(', '),
  );
  const second = await get(`${PAGE}?utm_source=essai&x=${Date.now()}`, {
    headers: { cookie: 'secret=visiteur' },
  });
  check(
    'la deuxième lecture vient du cache, paramètres ignorés',
    second.from === 'cache',
    `${second.ms} ms`,
  );
  check('même page pour deux visiteurs', second.html === first.html);
  const home = await get('/');
  check(
    "l'accueil est rendu, avec ses soirées et sans prix",
    home.response.status === 200 &&
      home.html.includes("La Soirée d'essai") &&
      home.html.includes('Les prochaines folies') &&
      LIVE_FIGURES.every((figure) => !home.html.includes(figure)),
    `${home.response.status}, ${home.html.length} caractères`,
  );
  check("l'accueil se garde", (await get('/?utm=x')).from === 'cache');
  const missing = await get('/evenements/inconnue');
  check(
    'soirée inconnue : vrai 404, jamais gardé',
    missing.response.status === 404 && missing.response.headers.get('cache-control') === 'no-store',
    String(missing.response.status),
  );
  const unknown = await get('/nulle-part');
  check('adresse inconnue : 404', unknown.response.status === 404, String(unknown.response.status));
  const mine = await get('/billets');
  check(
    '« mes billets » : gardée nulle part, hors des moteurs',
    mine.response.status === 200 &&
      mine.response.headers.get('cache-control') === 'no-store' &&
      mine.response.headers.get('x-robots-tag') === 'noindex',
  );
  const down = await get('/evenements/panne');
  check(
    'API en panne : 503, jamais gardé',
    down.response.status === 503 && down.response.headers.get('cache-control') === 'no-store',
    String(down.response.status),
  );
  const before = await readings();
  const invented = await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      get(`/evenements/${i % 2 ? `x${i}` : `soiree-d-essai;a=${i}`}`),
    ),
  );
  check(
    'trente adresses inventées : des 404, sans une lecture de l’API',
    invented.every(({ response }) => response.status === 404) && (await readings()) === before,
    `${before} lectures en tout`,
  );
  const moved = await fetch(`${ORIGIN}/evenements/ancienne-adresse`, { redirect: 'manual' });
  check(
    "l'ancienne adresse mène à la courante",
    moved.status === 302 && moved.headers.get('location') === PAGE,
    String(moved.status),
  );
  const script = /src="(main-[^"]+\.js)"/u.exec(first.html)?.[1];
  const asset = await fetch(`${ORIGIN}/${script}`);
  check(
    'les fichiers sont servis à travers la passerelle',
    asset.ok && (asset.headers.get('content-type') ?? '').includes('javascript'),
    `${script} ${asset.status} ${asset.headers.get('cache-control')}`,
  );
  return first;
}

/** L'accueil : les prix arrivent, les suivantes se déplient, un billet mène à sa soirée. */
async function visitHome(page, name) {
  await page.goto(ORIGIN);
  await page.locator('[data-next]').getByText('41,73').waitFor({ timeout: 8_000 });
  const cards = page.locator('li app-event-ticket');
  check(
    `${name} : l'accueil dit prix, complet, pas en vente et gratuit`,
    (await cards.nth(1).innerText()).includes('Complet') &&
      (await cards.nth(2).innerText()).includes('Pas en vente') &&
      (await cards.nth(3).innerText()).includes('Gratuit'),
  );
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-accueil.png`,
      fullPage: true,
    });
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check(`${name} : l'accueil ne déborde pas de l'écran`, overflow <= 0, `${overflow} px`);
  const before = await cards.count();
  await page.locator('[data-more]').click();
  // `count()` n'attend pas : compter aussitôt, c'est compter avant l'affichage.
  await page.locator('[data-more]').waitFor({ state: 'detached', timeout: 5_000 });
  check(`${name} : les suivantes se déplient`, (await cards.count()) > before);
  await page.locator('[data-next] a').click();
  await page.waitForURL(`**${PAGE}`, { timeout: 8_000 });
  // La page lit ses prix : la quitter avant couperait la lecture, et le navigateur s'en plaindrait.
  await page.getByText('41,73').first().waitFor({ timeout: 8_000 });
  check(`${name} : le billet de l'accueil mène à sa soirée`, true);
}

/** Réserver une place gratuite, comme un visiteur. */
async function book(page, name) {
  await page.getByLabel('Nombre de places : Entrée libre').fill('1');
  // Pas par « Nom » : avant que le formulaire s'affiche, c'est « Nombre de places ».
  await page.locator('input[autocomplete="name"]').fill('Ana Essai');
  await page.getByLabel('E-mail').fill('ana@example.fr');
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-reserver.png`,
      fullPage: true,
    });
  }
  await page.getByRole('button', { name: 'Réserver ma place' }).click();
  await page.getByText('Tes billets arrivent par e-mail').waitFor({ timeout: 5_000 });
  check(`${name} : réserver une place gratuite`, true);
}

/** Proposer le billet, le reprendre : il n'a jamais cessé d'être à moi. */
async function give(page, name) {
  await page.getByRole('button', { name: 'Donner ce billet' }).click();
  await page.getByLabel('Son nom').fill('Paul Essai');
  await page.getByLabel('Son e-mail').fill('paul@example.fr');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await page.locator('[data-offered]').waitFor({ timeout: 5_000 });
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-propose.png`,
      fullPage: true,
    });
  }
  const kept = await page.getByRole('img', { name: /QR code du billet/u }).isVisible();
  await page.getByRole('button', { name: 'Reprendre mon billet' }).click();
  await page.getByRole('button', { name: 'Donner ce billet' }).waitFor({ timeout: 5_000 });
  check(`${name} : proposer un billet garde son QR, et il se reprend`, kept);
}

/** Un lien d'invitation : un nom, une adresse, une place ; la suivante lit qu'il n'y en a plus. */
async function invited(page, name) {
  const link = `${ORIGIN}/billets/invitation#invitation-d-essai`;
  await page.goto(link);
  await page.locator('[data-submit]').waitFor({ timeout: 8_000 });
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-lien-invitation.png`,
      fullPage: true,
    });
  }
  await page.getByLabel('Nom').fill('Léa Essai');
  await page.getByLabel('E-mail').fill('lea@example.fr');
  await page.getByRole('button', { name: 'Prendre ma place' }).click();
  await page.locator('[data-sent]').waitFor({ timeout: 5_000 });
  check(`${name} : une invitation se prend par son lien`, true);
  // La même adresse sans son fragment ne rechargerait rien : on en sort d'abord.
  await passThrough(page, `${ORIGIN}/achat`);
  await page.goto(link);
  await page.locator('[data-over]').waitFor({ timeout: 8_000 });
  check(`${name} : plus de place, le lien le dit`, (await page.locator('form').count()) === 0);
}

/** Donner le billet pour de bon : le destinataire l'accepte, le donneur n'a plus de QR. */
async function receive(page, name) {
  await page.goto(`${ORIGIN}${PAGE}`);
  await book(page, name);
  // La page d'avant est la même adresse sans son fragment : on en sort pour recharger.
  await page.goto(`${ORIGIN}/billets#jeton-d-essai`);
  await page.getByRole('button', { name: 'Donner ce billet' }).click();
  await page.getByLabel('Son nom').fill('Paul Essai');
  await page.getByLabel('Son e-mail').fill('paul@example.fr');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await page.locator('[data-offered]').waitFor({ timeout: 5_000 });
  await page.goto(`${ORIGIN}/billets/recevoir#t-jeton-d-essai`);
  await page.locator('[data-accept]').waitFor({ timeout: 8_000 });
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-recevoir.png`,
      fullPage: true,
    });
  }
  await page.locator('[data-accept]').click();
  await page.getByText('Au nom de Paul Essai').waitFor({ timeout: 5_000 });
  await page.getByRole('img', { name: /QR code du billet/u }).waitFor({ timeout: 5_000 });
  check(`${name} : accepter un billet ouvre le sien`, page.url().includes('/billets#'));
  await passThrough(page, `${ORIGIN}/achat`);
  await page.goto(`${ORIGIN}/billets#jeton-d-essai`);
  await page.locator('[data-given]').waitFor({ timeout: 8_000 });
  check(
    `${name} : le donneur n'a plus de QR`,
    (await page.getByRole('img', { name: /QR code du billet/u }).count()) === 0,
  );
}

/** Acheter un billet revendu : la page dit d'où il vient, et le récapitulatif aussi. */
async function buyResale(page, name) {
  await page.goto(`${ORIGIN}${PAGE}`);
  await page.getByLabel('Nombre de billets revendus : Entrée et vestiaire').fill('1');
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-reventes.png`,
      fullPage: true,
    });
  }
  await page.locator('input[autocomplete="name"]').fill('Bob Essai');
  await page.locator('input[type="email"]').fill('bob@example.fr');
  await page.locator('[data-keep]').click();
  await page.waitForURL(/\/achat#/u, { timeout: 10_000 });
  const total = await page.locator('[data-total]').innerText();
  const said = await page.getByText('Billet revendu par un autre client').isVisible();
  check(
    `${name} : un billet revendu s'achète, et se dit revendu`,
    said && /36,00/u.test(total),
    total,
  );
}

/** Mettre un billet payé en vente, lire ce qu'on en recevra, puis le retirer. */
async function sell(page, name) {
  await page.goto(`${ORIGIN}/billets#v-jeton-d-essai`);
  await page.locator('[data-sell]').click({ timeout: 8_000 });
  await page.getByLabel('Ton prix, en euros').fill('30');
  const receives = await page.locator('[data-receives]').innerText();
  check(`${name} : ce que le vendeur recevra se lit avant de vendre`, /28,00/u.test(receives));
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-revendre.png`,
      fullPage: true,
    });
  }
  await page.getByRole('button', { name: 'Mettre en vente' }).click();
  await page.locator('[data-listed]').waitFor({ timeout: 5_000 });
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-en-vente.png`,
      fullPage: true,
    });
  }
  const kept = await page.getByRole('img', { name: /QR code du billet/u }).isVisible();
  await page.locator('[data-withdraw]').click();
  await page.locator('[data-sell]').waitFor({ timeout: 5_000 });
  check(`${name} : un billet en vente garde son QR, et se retire`, kept);
}

/** Ouvrir le lien reçu, voir le QR, rendre le billet. */
async function openTickets(page, name) {
  const asked = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto(`${ORIGIN}/billets#jeton-d-essai`);
  await page.getByRole('img', { name: /QR code du billet/u }).waitFor({ timeout: 8_000 });
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({
      path: `${process.env.TRIAL_SHOTS}/${name}-billets.png`,
      fullPage: true,
    });
  }
  check(
    `${name} : le lien montre le billet, le jeton n'est dans aucune adresse demandée`,
    asked.every((url) => !url.split('#')[0].includes('jeton-d-essai')),
  );
  await give(page, name);
  await page.getByRole('button', { name: 'Je ne viens plus' }).click();
  await page.getByRole('button', { name: 'Rendre le billet' }).click();
  await page.getByText('Ce billet n’entre plus').waitFor({ timeout: 5_000 });
  check(`${name} : rendre un billet`, true);
}

/** Acheter : le total avant la carte, et jamais de seconde carte après le débit. */
async function purchase(page, name) {
  await stubStripe(page);
  await page.goto(`${ORIGIN}${PAGE}`);
  const { total } = await buy(page, { label: 'Nombre de places : Entrée' });
  check(`${name} : le total s'affiche avant de payer`, /83,46/u.test(total), total);
  if (process.env.TRIAL_SHOTS !== undefined) {
    await page.screenshot({ path: `${process.env.TRIAL_SHOTS}/${name}-achat.png`, fullPage: true });
  }
  const toCard = page.locator('[data-to-card]');
  check(`${name} : sans accepter les conditions, on ne paie pas`, await toCard.isDisabled());
  // Le dessin de fold recouvre la case native : on touche la case dessinée, pas le lien du libellé.
  await page.locator('[data-terms] .cb-box').click();
  await toCard.click();
  await page.getByText('Formulaire de carte (essai)').waitFor({ timeout: 8_000 });
  check(`${name} : la page d'achat admet le script de carte`, true);
  await page.locator('[data-pay]').click();
  await page.locator('[data-waiting]').waitFor({ timeout: 5_000 });
  await page.reload();
  await page.locator('[data-waiting], [data-paid]').first().waitFor({ timeout: 8_000 });
  check(
    `${name} : page rechargée après le débit, la carte ne revient pas`,
    !(await page.locator('[data-pay]').isVisible()),
  );
  await page.locator('[data-paid]').waitFor({ timeout: 20_000 });
  check(`${name} : « payé », lu sur l'API`, true);
}

async function askBrowser(name, type) {
  if (!existsSync(type.executablePath())) {
    console.log(`– ${name} : pas installé sur ce poste, NON ESSAYÉ (npx playwright install)`);
    skipped.push(name);
    return;
  }
  const browser = await type.launch();
  try {
    await visit(browser, name);
  } finally {
    // Laissé ouvert après un échec, il empêcherait l'essai de rendre la main.
    await browser.close();
  }
}

async function visit(browser, name) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const complaints = [];
  page.on('console', (message) => {
    // Pas de plan de table, pas de conditions d'utilisation publiées : 404, que le navigateur note
    // lui-même. L'essai ne publie pas ces conditions : la case des inscriptions n'y est pas éprouvée.
    const { url } = message.location();
    if (['/public/tickets/table', '/legal/site/terms_of_use'].some((end) => url.endsWith(end)))
      return;
    if (message.type() === 'error' || message.type() === 'warning') complaints.push(message.text());
  });
  page.on('pageerror', (error) => complaints.push(String(error)));
  await visitHome(page, name);
  await page.goto(`${ORIGIN}${PAGE}`);
  await page.getByText('41,73').first().waitFor({ timeout: 10_000 });
  check(`${name} : le prix arrive dans le navigateur`, true);
  const absent = await browser.newPage();
  const absentComplaints = [];
  absent.on('console', (message) => {
    // Le navigateur note lui-même le 404 de la page : ce n'est pas une faute du site.
    if (message.type() === 'error' && !message.text().includes('404')) {
      absentComplaints.push(message.text());
    }
  });
  await absent.goto(`${ORIGIN}/evenements/inconnue`);
  await absent.getByRole('heading', { name: 'Page introuvable' }).waitFor({ timeout: 5_000 });
  await absent.waitForLoadState('networkidle');
  check(
    `${name} : la page 404 commune s'hydrate sous une autre adresse`,
    absentComplaints.length === 0 &&
      (await absent.getByRole('heading', { name: 'Page introuvable' }).isVisible()),
    absentComplaints.join(' | ').slice(0, 300),
  );
  const hydrated = await page.evaluate(
    () => document.querySelector('app-root')?.getAttribute('ng-server-context') ?? '',
  );
  check(`${name} : la page est hydratée`, hydrated !== '', hydrated);
  await book(page, name);
  await openTickets(page, name);
  await receive(page, name);
  await invited(page, name);
  // Avant l'achat qui suit : une sélection payée ne se rouvre pas.
  await buyResale(page, name);
  await purchase(page, name);
  await sell(page, name);
  await seatAndAnswer(browser, ORIGIN, name, check);
  check(
    `${name} : aucune erreur en console (hydratation, politique de contenu)`,
    complaints.length === 0,
    complaints.join(' | ').slice(0, 600),
  );
  if (name === 'Chromium') {
    const metrics = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const seen = { cls: 0, lcp: 0 };
          new PerformanceObserver((list) =>
            list.getEntries().forEach((e) => (e.hadRecentInput ? 0 : (seen.cls += e.value))),
          ).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) =>
            list.getEntries().forEach((e) => (seen.lcp = e.startTime)),
          ).observe({ type: 'largest-contentful-paint', buffered: true });
          setTimeout(() => resolve(seen), 300);
        }),
    );
    check(
      'décalage de la page sous 0,1',
      metrics.cls < 0.1,
      `CLS ${metrics.cls.toFixed(4)}, LCP local ${Math.round(metrics.lcp)} ms`,
    );
  }
  if (process.env['TRIAL_SHOTS'] !== undefined) {
    await page.screenshot({ path: `${process.env['TRIAL_SHOTS']}/${name}.png`, fullPage: true });
  }
}

async function askManyRenders() {
  const numbers = Array.from({ length: 40 }, (_, i) => i);
  const answers = await Promise.all(numbers.map((n) => get(`/evenements/essai-${n}`)));
  const wrong = answers.filter((answer, n) => {
    const titles = new Set(answer.html.match(/Soirée numéro \d+\./gu));
    return answer.from !== 'render' || titles.size !== 1 || !titles.has(`Soirée numéro ${n}.`);
  });
  check(
    'quarante soirées rendues en même temps, aucune donnée croisée',
    wrong.length === 0,
    `la plus lente en ${Math.max(...answers.map((a) => a.ms))} ms`,
  );
}

rmSync(STATE, { recursive: true, force: true });
let trial = await start();
try {
  await askServer();
  await askPersonalPages(ORIGIN, check);
  await askManyRenders();
  await askBrowser('Chromium', chromium);
  // Une API neuve : la première visite a pris l'invitation et le billet revendu.
  await trial.stop();
  rmSync(STATE, { recursive: true, force: true });
  trial = await start();
  await askBrowser('WebKit', webkit);
} catch (error) {
  check("l'essai va au bout", false, String(error));
  console.log(trial.log().slice(-3000));
} finally {
  await trial.stop();
}
const untried = skipped.length === 0 ? '' : ` NON ESSAYÉ : ${skipped.join(', ')}.`;
console.log(
  failures.length === 0
    ? `\nTout ce qui a été essayé tient.${untried}`
    : `\n${failures.length} point(s) ne tiennent pas.${untried}`,
);
process.exitCode = failures.length === 0 ? 0 : 1;
