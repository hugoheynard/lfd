import {
  cacheKey,
  canonicalPath,
  isKept,
  keep,
  type PageStore,
  readKept,
  served,
} from "./page-cache";

/** Toute erreur du serveur vaut une panne : un rendu qui casse aussi. */
const SERVER_ERROR = 500;
const METHOD_NOT_ALLOWED = 405;

/** Ce dont servir une page a besoin, sans connaître ni Angular ni Cloudflare. */
export interface PageDependencies {
  readonly cache: PageStore;
  readonly version: string;
  readonly now: number;
  readonly render: (path: string) => Promise<Response>;
  /** Laisse finir un travail après la réponse. */
  readonly later: (work: Promise<void>) => void;
}

/** La page gardée si elle est fraîche, sinon un rendu, sinon la page d'avant. */
export async function servePage(request: Request, on: PageDependencies): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: METHOD_NOT_ALLOWED, headers: { allow: "GET, HEAD" } });
  }
  const path = canonicalPath(new URL(request.url).pathname);
  if (!isKept(path)) {
    return served(await on.render(path), "render");
  }
  const key = cacheKey(on.version, path);
  const kept = await readKept(on.cache, key, on.now);
  if (kept?.fresh === true) {
    return served(kept.response, "cache");
  }
  const page = await on.render(path);
  if (page.status >= SERVER_ERROR && kept !== null) {
    return served(kept.response, "rescue");
  }
  if (page.ok) {
    on.later(keep(on.cache, key, page.clone(), on.now));
  }
  return served(page, "render");
}
