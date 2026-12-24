/** Nos identifiants (cuid, ULID, UUID, préfixés ou non) : utiles pour corriger, ils n'ouvrent rien. */
const RECORD_ID =
  /^(?:[a-z_]+_)?(?:[0-9A-HJKMNP-TV-Z]{26}|c[a-z0-9]{24}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;
/** Un jeton signé ou tiré au hasard : long, d'un seul tenant, chiffres et deux casses. */
const TOKEN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\w.~%-]{20,}$/u;
/** Ces pages s'ouvrent par un jeton, quelle que soit sa forme : le segment suivant se masque toujours. */
const TOKEN_PAGES: ReadonlySet<string> = new Set([
  "retrait",
  "payer",
  "unsubscribe",
  "confirm",
  "handover",
  "pay-links",
]);

/**
 * 🔴 **Une adresse telle qu'un service tiers peut la recevoir** : ni paramètres, ni
 * fragment, ni jeton. Un paramètre porte un e-mail ; un fragment, un lien secret ;
 * un jeton dans le chemin fait agir à la place du client.
 */
export function safeUrl(url: string): string {
  const segments = (url.split(/[?#]/u)[0] ?? "").split("/");
  return segments
    .map((segment, at) => {
      if (segment === "") {
        return segment;
      }
      const opened = TOKEN_PAGES.has(segments[at - 1] ?? "");
      return opened || (TOKEN.test(segment) && !RECORD_ID.test(segment)) ? "[jeton]" : segment;
    })
    .join("/");
}
