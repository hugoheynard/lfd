import { AngularAppEngine } from '@angular/ssr';

import type { EventReading, PublishedEventPages, RenderContext } from './app/event.views';
import { contentPolicy } from './content-policy';
import { servePage } from './page-server';

interface SiteEnv {
  readonly EVENTS: PublishedEventPages;
  readonly CF_VERSION: WorkerVersionMetadata;
}

/** L'hôte du rendu est écrit ici, jamais lu dans la requête reçue. */
const PUBLIC_ORIGIN = 'https://folie-events.com';
const UNAVAILABLE = 503;

const angular = new AngularAppEngine();

/**
 * Rend une page, **toujours anonyme** : la requête remise à Angular est neuve,
 * sans cookie, ni en-tête, ni paramètre du visiteur. Les données sont déjà
 * lues ; Angular n'appelle rien.
 */
async function render(path: string, reading: EventReading | null): Promise<Response> {
  const context: RenderContext = { reading };
  try {
    const rendered = await angular.handle(new Request(`${PUBLIC_ORIGIN}${path}`), context);
    if (rendered === null) {
      throw new Error('aucune route');
    }
    const html = await rendered.text();
    const page = new Response(html, rendered);
    page.headers.set('content-security-policy', await contentPolicy(html, path));
    page.headers.set('x-content-type-options', 'nosniff');
    page.headers.set('referrer-policy', 'no-referrer');
    return page;
  } catch (error) {
    console.error(`[${path}] rendu impossible : ${String(error)}`);
    return new Response('Page indisponible', { status: UNAVAILABLE });
  }
}

export default {
  async fetch(request: Request, env: SiteEnv, ctx: ExecutionContext): Promise<Response> {
    return servePage(request, {
      store: await caches.open('folie-event-public-frontend'),
      version: env.CF_VERSION.id,
      now: Date.now(),
      api: env.EVENTS,
      render,
      later: (work) => ctx.waitUntil(work),
    });
  },
};
