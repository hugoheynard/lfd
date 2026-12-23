import { AngularAppEngine } from "@angular/ssr";

import type { PublishedEventsReader, RenderContext } from "./app/event.views";
import { contentPolicy } from "./content-policy";
import { servePage } from "./page-server";

interface SiteEnv {
  readonly ASSETS: Fetcher;
  readonly EVENTS: PublishedEventsReader;
  readonly CF_VERSION: WorkerVersionMetadata;
}

/** L'hôte du rendu est écrit ici, jamais lu dans la requête reçue. */
const PUBLIC_ORIGIN = "https://folie-events.com";

const angular = new AngularAppEngine();

/**
 * Rend une page, **toujours anonyme** : la requête remise à Angular est neuve,
 * sans cookie, ni en-tête, ni paramètre du visiteur.
 */
async function render(path: string, env: SiteEnv): Promise<Response> {
  const context: RenderContext = { events: { find: (slug) => env.EVENTS.find(slug) } };
  const rendered = await angular.handle(new Request(`${PUBLIC_ORIGIN}${path}`), context);
  if (rendered === null) {
    return new Response("Page introuvable", { status: 404 });
  }
  const html = await rendered.text();
  const page = new Response(html, rendered);
  page.headers.set("content-security-policy", await contentPolicy(html));
  page.headers.set("x-content-type-options", "nosniff");
  page.headers.set("referrer-policy", "no-referrer");
  return page;
}

/** Un rendu qui casse est une panne : la page d'avant prend le relais. */
async function renderSafely(path: string, env: SiteEnv): Promise<Response> {
  try {
    return await render(path, env);
  } catch (error) {
    console.error(`[${path}] rendu impossible : ${String(error)}`);
    return new Response("Page indisponible", { status: 503 });
  }
}

export default {
  async fetch(request: Request, env: SiteEnv, ctx: ExecutionContext): Promise<Response> {
    return servePage(request, {
      cache: await caches.open("folie-event-pages"),
      version: env.CF_VERSION.id,
      now: Date.now(),
      render: (path) => renderSafely(path, env),
      later: (work) => ctx.waitUntil(work),
    });
  },
};
