/** Où vivent les affiches (`R2_MEDIA_PUBLIC_BASE_URL` de l'API). */
const MEDIA_ORIGIN = 'https://media.lafoliecoffee.info';

/**
 * **La politique de sécurité du contenu, par page.** Un nonce dans une page
 * gardée serait le même pour tous : on calcule l'empreinte des scripts en ligne
 * au rendu, et l'en-tête se garde avec la page.
 *
 * Un `type` de données (`application/json`) ne s'exécute pas : il n'a pas
 * d'empreinte. Les styles en ligne restent permis, Angular en écrit un par
 * composant.
 */
const INLINE_SCRIPT = /<script(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/script>/gu;

/**
 * La page qui encaisse, et elle seule, admet le prestataire de carte : son
 * script, ses cadres (carte, 3-D Secure), ses appels.
 */
const PAYING_PATH = '/achat';
const CARD_SCRIPTS = 'https://js.stripe.com https://*.js.stripe.com';
const CARD_FRAMES = `${CARD_SCRIPTS} https://hooks.stripe.com`;
const CARD_CALLS = 'https://api.stripe.com';

export async function contentPolicy(html: string, path: string): Promise<string> {
  const hashes = new Set<string>();
  for (const match of html.matchAll(INLINE_SCRIPT)) {
    const attributes = match.groups?.['attributes'] ?? '';
    if (/\bsrc=/u.test(attributes) || /type="application\/json"/u.test(attributes)) {
      continue;
    }
    hashes.add(await sha256(match.groups?.['body'] ?? ''));
  }
  const paying = path === PAYING_PATH;
  return [
    "default-src 'self'",
    [
      "script-src 'self'",
      ...[...hashes].map((hash) => `'sha256-${hash}'`),
      ...(paying ? [CARD_SCRIPTS] : []),
    ].join(' '),
    ...(paying ? [`frame-src ${CARD_FRAMES}`, `connect-src 'self' ${CARD_CALLS}`] : []),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${MEDIA_ORIGIN}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
