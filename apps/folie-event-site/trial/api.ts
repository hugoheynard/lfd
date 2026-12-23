import { WorkerEntrypoint } from "cloudflare:workers";

import type { LiveSale, PublishedEvent, PublishedEventsReader } from "../src/app/event.views";

/** Bien reconnaissables : la maquette cherche ces nombres dans le HTML rendu. */
const TRIAL_PRICE_CENTS = 4173;
const TRIAL_REMAINING = 8261;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** `essai-<n>` : autant de soirées différentes qu'on veut, pour des rendus simultanés. */
const NUMBERED_SLUG = /^essai-(\d{1,3})$/u;

/** Une soirée inventée, dans trente jours à l'heure ronde. */
function trialEvent(): PublishedEvent {
  const starts = Math.ceil(Date.now() / DAY_MS) * DAY_MS + 30 * DAY_MS + 21 * HOUR_MS;
  return {
    slug: "soiree-d-essai",
    status: "published",
    title: "La Soirée d'essai",
    text: "Une soirée inventée pour éprouver le site. Rien ne se vend ici.",
    posterUrl: "/affiche-essai.svg",
    venue: { name: "Le Chalet imaginaire", line1: "1 rue des Essais", city: "Nulle-Part" },
    sessions: [
      {
        id: "session-1",
        doorsAt: new Date(starts - HOUR_MS).toISOString(),
        startsAt: new Date(starts).toISOString(),
        endsAt: new Date(starts + 5 * HOUR_MS).toISOString(),
      },
    ],
    ticketTypes: [
      { id: "type-1", name: "Entrée", maxPerOrder: 6 },
      { id: "type-2", name: "Entrée et vestiaire", maxPerOrder: 6 },
    ],
  };
}

/** `panne` joue une API qui échoue, pour éprouver la page de secours. */
const FAILING_SLUG = "panne";

/** Le point d'entrée nommé : lire une soirée publiée, et rien d'autre. */
export class PublishedEvents extends WorkerEntrypoint implements PublishedEventsReader {
  async find(slug: string): Promise<PublishedEvent | null> {
    if (slug === FAILING_SLUG) {
      throw new Error("API d'essai en panne");
    }
    const event = trialEvent();
    const number = NUMBERED_SLUG.exec(slug)?.[1];
    if (number !== undefined) {
      return { ...event, slug, title: `Soirée numéro ${number}.` };
    }
    return slug === event.slug ? event : null;
  }
}

const SALE_PATH = /^\/folie-event\/public\/events\/([^/]+)\/sale$/u;

export default {
  fetch(request: Request): Response {
    const slug = SALE_PATH.exec(new URL(request.url).pathname)?.[1];
    if (slug !== trialEvent().slug) {
      return new Response(null, { status: 404 });
    }
    const sale: LiveSale = {
      ticketTypes: [
        { id: "type-1", priceCents: TRIAL_PRICE_CENTS, remaining: TRIAL_REMAINING },
        { id: "type-2", priceCents: TRIAL_PRICE_CENTS, remaining: 0 },
      ],
    };
    return Response.json(sale, { headers: { "cache-control": "no-store" } });
  },
};
