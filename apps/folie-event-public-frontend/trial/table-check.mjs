/**
 * L'essai du plan de table vu du client
 * (`documentation/folie-event/plan-de-table.md`, § 12) : l'acheteur dans « mes
 * billets », son ami par l'invitation, son convive par son lien.
 */
const BUYER = 'jeton-a-table';
const CODE = 'ABCD2345';
/** Ce qu'une page rendue par le serveur ne doit jamais porter. */
const PERSONAL = [BUYER, CODE, 'ABCD-2345', 'convive-', 'Ana Essai', 'Léo', 'x-folie-event'];
const TOUCH_TARGET_PX = 44;

/**
 * Passer par une autre page, pour que la suivante se recharge en entier. On
 * attend la fin de ses chargements : quittée au milieu d'un script, WebKit
 * écrit « Importing a module script failed », qui n'est pas une faute du site.
 */
export async function passThrough(page, url) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}

/** Le HTML du serveur, le jeton posé partout où un visiteur pourrait le mettre. */
export async function askPersonalPages(origin, check) {
  for (const path of ['/billets', '/convive', '/invitation']) {
    const read = async (init) => {
      const response = await fetch(`${origin}${path}`, init);
      return { response, html: await response.text() };
    };
    const plain = await read();
    const holding = await read({
      headers: {
        'x-folie-event-access-token': BUYER,
        'x-folie-event-guest-token': 'convive-table-1-1',
        cookie: `jeton=${BUYER}`,
      },
    });
    const found = PERSONAL.filter((word) => plain.html.includes(word));
    check(
      `${path} : rien de personnel au rendu, la même page pour tous`,
      plain.response.status === 200 &&
        found.length === 0 &&
        holding.html === plain.html &&
        plain.response.headers.get('cache-control') === 'no-store' &&
        plain.response.headers.get('x-robots-tag') === 'noindex' &&
        plain.response.headers.get('referrer-policy') === 'no-referrer',
      found.join(', '),
    );
  }
}

/** Tout ce qui s'appuie fait 44 px de haut, ou la page déborde de l'écran. */
async function measure(page, scope, label, check) {
  const small = await page.locator(scope).evaluate(
    (root, least) =>
      [...root.querySelectorAll('button, input:not([type=checkbox]), select, textarea, label.cb')]
        .filter((one) => one.getClientRects().length > 0)
        .filter((one) => one.getBoundingClientRect().height < least)
        .map((one) => `${one.tagName} « ${one.textContent.trim()} » ${one.clientHeight}`),
    TOUCH_TARGET_PX - 0.5,
  );
  check(`${label} : cibles de 44 px`, small.length === 0, small.join(' | '));
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check(`${label} : ne déborde pas de l'écran`, overflow <= 0, `${overflow} px`);
}

async function shot(page, name) {
  if (process.env.TRIAL_SHOTS === undefined) return;
  await page.screenshot({ path: `${process.env.TRIAL_SHOTS}/${name}.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: `${process.env.TRIAL_SHOTS}/${name}-large.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
}

export async function seatAndAnswer(browser, origin, name, check) {
  await fetch(`${origin}/api/lfd/folie-event/public/essai/table`);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // WebKit ne connaît pas ces permissions, et refuserait ensuite d'ouvrir la moindre page.
  if (browser.browserType().name() === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  const page = await context.newPage();
  const asked = [];
  const complaints = [];
  context.on('request', (request) => asked.push(request.url()));
  context.on('console', (message) => {
    // Le navigateur note lui-même le 404 d'un lien mort ou d'un code inconnu.
    if (['error', 'warning'].includes(message.type()) && !message.text().includes('404')) {
      complaints.push(message.text());
    }
  });

  await page.goto(`${origin}/billets#${BUYER}`);
  const first = page.locator('app-guest-row').first();
  await first.getByRole('button', { name: 'Dire qui vient' }).click();
  await first.getByLabel('Nom').fill('Léo Essai');
  await shot(page, `${name}-table-nommer`);
  await first.getByRole('button', { name: 'Enregistrer' }).click();
  await first.getByRole('heading', { name: 'Léo Essai' }).waitFor({ timeout: 5_000 });
  check(
    `${name} : nommer rend le focus à la ligne`,
    await first.getByRole('heading').evaluate((one) => one === document.activeElement),
  );
  await first.getByRole('button', { name: 'Envoyer son lien' }).click();
  await first.locator('[data-copy]').click();
  await first.locator('[data-copied], textarea').first().waitFor({ timeout: 5_000 });

  await page.getByRole('button', { name: 'Inviter des amis' }).click();
  await page.locator('app-invite-friends [data-code]').waitFor({ timeout: 5_000 });
  await page.getByLabel('Le code reçu d’un ami').fill('wxyz-6789');
  await page.getByRole('button', { name: 'Rejoindre' }).click();
  await page.getByText('Vous avez rejoint une tablée de 6.').waitFor({ timeout: 5_000 });
  check(`${name} : inviter, et rejoindre une tablée`, true);

  await page.getByRole('button', { name: 'Le dire à l’équipe' }).click();
  await page.getByRole('button', { name: 'Un anniversaire' }).click();
  await page.locator('app-celebration-note textarea').fill('40 ans, bougies au dessert');
  await page.getByText('C’est une surprise').click();
  await measure(page, 'app-table-section', `${name}, votre table`, check);
  await shot(page, `${name}-table-fete`);
  await page.locator('[data-save-celebration]').click();
  await page.locator('[data-noted]').waitFor({ timeout: 5_000 });
  await shot(page, `${name}-table`);

  await guest(context, origin, name, check);
  await invitation(context, origin, name, check);

  // Changer de personne, puis l'ancien lien.
  await first.getByRole('button', { name: 'Une autre personne vient' }).click();
  await first.getByLabel('Nom').fill('Zoé Essai');
  await first.getByRole('button', { name: 'Enregistrer' }).click();
  await first.getByRole('heading', { name: 'Zoé Essai' }).waitFor({ timeout: 5_000 });
  const dead = await context.newPage();
  await dead.goto(`${origin}/convive#convive-table-1-2`);
  await dead.getByText('Ce lien ne s’ouvre plus').waitFor({ timeout: 8_000 });
  check(`${name} : une autre personne vient, l'ancien lien est mort`, true);
  await shot(dead, `${name}-convive-lien-mort`);

  const secrets = [BUYER, 'convive-table-1', CODE];
  check(
    `${name} : ni jeton ni code dans une adresse demandée`,
    asked.every((url) => secrets.every((secret) => !url.split('#')[0].includes(secret))),
  );
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  check(`${name} : rien dans le stockage durable`, stored === '{}', stored);
  check(
    `${name} : la table, aucune erreur en console`,
    complaints.length === 0,
    complaints.join(' | ').slice(0, 600),
  );
  await context.close();
}

async function guest(context, origin, name, check) {
  const page = await context.newPage();
  // Nommer a fait la révision 1, créer le lien la 2.
  await page.goto(`${origin}/convive#convive-table-1-2`);
  await page.getByRole('heading', { name: "Le Dîner d'essai" }).waitFor({ timeout: 8_000 });
  await page.getByRole('button', { name: 'Une ou plusieurs' }).click();
  await page.getByRole('button', { name: 'Préciser : Fruits à coque' }).click();
  await page.getByText('Noisettes', { exact: true }).click();
  await page.locator('app-allergy-answer textarea').fill('même en traces');
  const consent = page.locator('[data-consent] input');
  check(`${name} : l'accord n'est pas coché d'avance`, !(await consent.isChecked()));
  await page.getByText('je donne mon accord').click();
  await measure(page, 'main', `${name}, la page du convive`, check);
  await shot(page, `${name}-convive`);
  await page.getByRole('button', { name: 'Envoyer ma réponse' }).click();
  await page.getByText('Réponse reçue le').waitFor({ timeout: 5_000 });
  await shot(page, `${name}-convive-repondu`);
  const left = await page.evaluate(() =>
    [
      document.documentElement.innerHTML,
      JSON.stringify({ ...sessionStorage }),
      JSON.stringify({ ...localStorage }),
    ].join('\n'),
  );
  check(`${name} : la réponse envoyée n'est plus nulle part`, !/noisette|traces/iu.test(left));
  check(
    `${name} : la surprise n'est pas chez le convive`,
    !/anniversaire|bougies|surprise|tablée|QR/iu.test(await page.locator('main').innerText()),
  );
  await passThrough(page, `${origin}/`);
  await page.goto(`${origin}/convive#convive-effacer`);
  await page.getByRole('button', { name: 'Effacer ma réponse' }).waitFor({ timeout: 8_000 });
  check(
    `${name} : quand rien ne se demande, on efface sans lire le mot « allergie »`,
    !/allergi/iu.test(await page.locator('main').innerText()),
  );
  await shot(page, `${name}-convive-effacer`);
  await page.getByRole('button', { name: 'Effacer ma réponse' }).click();
  await page.getByRole('button', { name: 'Effacer', exact: true }).click();
  await page.getByText('Votre réponse est effacée').waitFor({ timeout: 5_000 });
  await page.close();
}

/** L'ami ouvre l'invitation, puis ses billets dans le même onglet. */
async function invitation(context, origin, name, check) {
  const page = await context.newPage();
  await page.goto(`${origin}/invitation#${CODE}`);
  await page.getByText('ABCD-2345').waitFor({ timeout: 8_000 });
  await measure(page, 'main', `${name}, l'invitation`, check);
  await shot(page, `${name}-invitation`);
  await page.goto(`${origin}/billets#${BUYER}`);
  const field = page.getByLabel('Le code reçu d’un ami');
  await field.waitFor({ timeout: 8_000 });
  check(
    `${name} : le code de l'invitation attend dans « Rejoindre des amis »`,
    (await field.inputValue()) === 'ABCD-2345',
  );
  check(
    `${name} : aucun titre de page ne porte le code`,
    !(await page.title()).includes('ABCD'),
    await page.title(),
  );
  await page.close();
}
