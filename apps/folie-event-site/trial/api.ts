import type { FolieEventLiveSaleView, FolieEventPublicEventView } from '@lfd/folie-event-contracts';
import { WorkerEntrypoint } from 'cloudflare:workers';

import {
  type AskBackend,
  findPublishedPage,
  listPublishedAddresses,
} from '../../lfd-api/container/published-event-pages';

/**
 * L'API d'essai. Elle passe par le **vrai** point d'entrée de `lfd-api`
 * (`published-event-pages.ts`) ; derrière, soit une soirée inventée, soit une
 * vraie API locale si `TRIAL_API_ORIGIN` la nomme (`trial:check` la lit dans
 * l'environnement).
 */
interface TrialEnv {
  readonly TRIAL_API_ORIGIN?: string;
}

/** Bien reconnaissables : l'essai cherche ces nombres dans le HTML rendu. */
const TRIAL_PRICE_CENTS = 4173;
const TRIAL_REMAINING = 8261;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const NUMBERED = 40;

const EVENT = 'soiree-d-essai';
const RENAMED = 'ancienne-adresse';
/** Dans la liste, mais sa page ne se lit pas : une API qui tombe. */
const FAILING = 'panne';
const numbered = (n: number): string => `essai-${n}`;

/** Une soirée inventée, dans trente jours à l'heure ronde. */
function trialEvent(slug: string): FolieEventPublicEventView {
  const starts = Math.ceil(Date.now() / DAY_MS) * DAY_MS + 30 * DAY_MS + 21 * HOUR_MS;
  const number = /^essai-(\d+)$/u.exec(slug)?.[1];
  const ticketType = { maxPerOrder: 6, salesOpenAt: null, salesCloseAt: null };
  return {
    slug: slug === RENAMED ? EVENT : slug,
    status: 'published',
    title: { fr: number === undefined ? "La Soirée d'essai" : `Soirée numéro ${number}.` },
    text: { fr: 'Une soirée inventée pour éprouver le site. Rien ne se vend ici.' },
    posterUrl: '/affiche-essai.svg',
    venue: {
      name: 'Le Chalet imaginaire',
      line1: '1 rue des Essais',
      line2: '',
      postalCode: '00000',
      city: 'Nulle-Part',
      countryCode: 'FR',
    },
    sessions: [
      {
        id: 'session-1',
        doorsAt: new Date(starts - HOUR_MS).toISOString(),
        startsAt: new Date(starts).toISOString(),
        endsAt: new Date(starts + 5 * HOUR_MS).toISOString(),
      },
    ],
    ticketTypes: [
      { ...ticketType, id: 'type-1', name: { fr: 'Entrée' } },
      { ...ticketType, id: 'type-2', name: { fr: 'Entrée et vestiaire' } },
    ],
  };
}

const SALE: FolieEventLiveSaleView = {
  status: 'published',
  sessions: [{ id: 'session-1', remaining: TRIAL_REMAINING, open: true }],
  ticketTypes: [
    {
      id: 'type-1',
      priceCents: TRIAL_PRICE_CENTS,
      leftAtPrice: null,
      remaining: TRIAL_REMAINING,
      onSale: true,
    },
    {
      id: 'type-2',
      priceCents: TRIAL_PRICE_CENTS,
      leftAtPrice: null,
      remaining: 0,
      onSale: true,
    },
  ],
};

const ADDRESSES = [
  EVENT,
  RENAMED,
  FAILING,
  ...Array.from({ length: NUMBERED }, (_, n) => numbered(n)),
];
const PAGES = '/folie-event/public/events/';

/** Combien de lectures sont arrivées jusqu'ici : l'essai le lit pour juger le cache. */
let readings = 0;

function invented(request: Request): Response {
  const { pathname } = new URL(request.url);
  if (pathname === '/folie-event/public/event-addresses') {
    return Response.json(ADDRESSES);
  }
  const [slug, rest] = pathname.startsWith(PAGES) ? pathname.slice(PAGES.length).split('/') : [];
  if (slug === undefined || !ADDRESSES.includes(slug)) {
    return new Response(null, { status: 404 });
  }
  if (rest === 'availability') {
    return Response.json(SALE, { headers: { 'cache-control': 'no-store' } });
  }
  return slug === FAILING ? new Response(null, { status: 500 }) : Response.json(trialEvent(slug));
}

function ask({ TRIAL_API_ORIGIN: origin }: TrialEnv, request: Request): Promise<Response> {
  if (origin === undefined || origin === '') {
    return Promise.resolve(invented(request));
  }
  const url = new URL(request.url);
  return fetch(new Request(`${origin}${url.pathname}${url.search}`, request));
}

export class PublishedEventPages extends WorkerEntrypoint<TrialEnv> {
  private readonly backend: AskBackend = (request) => {
    readings += 1;
    return ask(this.env, request);
  };

  find(slug: string): Promise<unknown> {
    return findPublishedPage(this.backend, slug);
  }

  addresses(): Promise<unknown> {
    return listPublishedAddresses(this.backend);
  }
}

export default {
  fetch(request: Request, env: TrialEnv): Promise<Response> {
    return new URL(request.url).pathname === '/lectures'
      ? Promise.resolve(Response.json(readings))
      : ask(env, request);
  },
};
