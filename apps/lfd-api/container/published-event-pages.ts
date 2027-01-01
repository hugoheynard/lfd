/**
 * **Ce que le site de Folie Event peut demander à l'API pendant un rendu**
 * (`documentation/folie-event/plan-front.md`, § 9 bis) : une page publiée, les
 * soirées à venir, et les adresses qui répondent. Trois lectures publiques, et rien d'autre.
 *
 * La requête est **fabriquée ici** : méthode, chemin et en-têtes. Rien de ce que
 * le visiteur a envoyé n'arrive jusque-là, ni IP, ni cookie, ni paramètre. Sans
 * import de `cloudflare:workers`, pour rester testable sous Jest ; `worker.ts`
 * n'en fait que la classe.
 */

/** L'appel au conteneur, tel que `worker.ts` le câble. */
export type AskBackend = (request: Request) => Promise<Response>;

/** L'hôte n'est jamais résolu : l'objet `Backend` reçoit la requête directement. */
const BACKEND_ORIGIN = "http://backend.interne";
const PAGES_PATH = "/folie-event/public/events";
const ADDRESSES_PATH = "/folie-event/public/event-addresses";

/** La forme d'une adresse au programme (`event-slug.ts`) : le reste n'est pas demandé. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u;
const SLUG_MAX_LENGTH = 80;
const NOT_FOUND = 404;

/** La page d'une soirée, ou `null` si elle n'existe pas pour le public. */
export async function findPublishedPage(ask: AskBackend, slug: string): Promise<unknown> {
  if (typeof slug !== "string" || slug.length > SLUG_MAX_LENGTH || !SLUG.test(slug)) {
    return null;
  }
  const response = await ask(readRequest(`${PAGES_PATH}/${slug}`));
  if (response.status === NOT_FOUND) {
    await response.body?.cancel();
    return null;
  }
  return readBody(response);
}

/** Les soirées à venir, la plus proche d'abord, pour l'accueil. */
export async function listUpcomingEvents(ask: AskBackend): Promise<unknown> {
  return readBody(await ask(readRequest(PAGES_PATH)));
}

/** Les adresses qui répondent, anciennes comprises. */
export async function listPublishedAddresses(ask: AskBackend): Promise<unknown> {
  return readBody(await ask(readRequest(ADDRESSES_PATH)));
}

function readRequest(path: string): Request {
  return new Request(`${BACKEND_ORIGIN}${path}`, { headers: { accept: "application/json" } });
}

async function readBody(response: Response): Promise<unknown> {
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`lecture publique de Folie Events en ${String(response.status)}`);
  }
  return response.json();
}
