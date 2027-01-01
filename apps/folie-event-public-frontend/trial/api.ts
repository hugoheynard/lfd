import {
  FOLIE_EVENT_ACCESS_HEADER,
  FOLIE_EVENT_INVITATION_HEADER,
  type FolieEventLiveSaleView,
  type FolieEventPublicEventSummaryView,
  type FolieEventPublicEventView,
  type FolieEventPublicInvitationView,
  type FolieEventPublicResaleView,
  type FolieEventPublicTicketsView,
  type FolieEventPublicTransferView,
  type FolieEventTeaserSaleView,
  type FolieEventTransferOfferView,
} from '@lfd/folie-event-contracts';
import { WorkerEntrypoint } from 'cloudflare:workers';

import {
  type AskBackend,
  findPublishedPage,
  listPublishedAddresses,
  listUpcomingEvents,
} from '../../lfd-api/container/published-event-pages';

import { purchase } from './purchase';
import { seating } from './table';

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
const TRIAL_NEXT_CENTS = 5219;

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
    posterColor: number === undefined ? '#ffc72e' : null,
    minimumAge: 18,
    entryConditions: { fr: 'Tenue correcte exigée.\nPas de gros sac.' },
    partners: [
      { name: 'Partenaire Essai', logoUrl: '/affiche-essai.svg', website: 'https://example.com/' },
    ],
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
      { ...ticketType, id: 'type-3', name: { fr: 'Entrée libre' } },
    ],
  };
}

/** L'accueil : une soirée en grand, puis treize, pour que le bouton « les suivantes » serve. */
const ON_HOME = [EVENT, ...Array.from({ length: 13 }, (_, n) => `essai-${n}`)];
const HOME_COLORS = ['#ffc72e', '#2350ff', null, '#ffb7d5'];

function trialProgramme(): readonly FolieEventPublicEventSummaryView[] {
  return ON_HOME.map((slug, index) => {
    const { title, posterUrl, venue, sessions } = trialEvent(slug);
    return {
      slug,
      title,
      posterUrl,
      posterColor: HOME_COLORS[index % HOME_COLORS.length] ?? null,
      startsAt: sessions[0]?.startsAt ?? '',
      venue: venue === null ? null : { name: venue.name, city: venue.city },
    };
  });
}

function trialSales(): readonly FolieEventTeaserSaleView[] {
  return ON_HOME.map((slug, index) => {
    const state = index === 2 ? 'sold_out' : index === 3 ? 'closed' : 'open';
    return {
      slug,
      state,
      fromPriceCents: state !== 'open' ? null : index === 4 ? 0 : TRIAL_PRICE_CENTS,
      mayCostMore: index < 2,
    };
  });
}

const SALE: FolieEventLiveSaleView = {
  status: 'published',
  sessions: [{ id: 'session-1', remaining: TRIAL_REMAINING, open: true }],
  ticketTypes: [
    {
      id: 'type-1',
      priceCents: TRIAL_PRICE_CENTS,
      leftAtPrice: 43,
      nextPriceCents: TRIAL_NEXT_CENTS,
      remaining: TRIAL_REMAINING,
      onSale: true,
    },
    {
      id: 'type-2',
      priceCents: TRIAL_PRICE_CENTS,
      leftAtPrice: null,
      nextPriceCents: null,
      remaining: 0,
      onSale: true,
    },
    {
      id: 'type-3',
      priceCents: 0,
      leftAtPrice: null,
      nextPriceCents: null,
      remaining: null,
      onSale: true,
    },
  ],
  resales: [{ sessionId: 'session-1', ticketTypeId: 'type-2', count: 2, priceCents: 3600 }],
};

const ADDRESSES = [
  EVENT,
  RENAMED,
  FAILING,
  ...Array.from({ length: NUMBERED }, (_, n) => numbered(n)),
];
const PAGES = '/folie-event/public/events/';

/** Le jeton que l'essai met dans le lien « mes billets ». */
const ACCESS = 'jeton-d-essai';
/** Celui du lien que reçoit la personne à qui l'on donne le billet. */
const GIFT = 't-jeton-d-essai';
let returned = false;
let gift: 'none' | 'offered' | 'accepted' = 'none';
const RECIPIENT = 'Paul Essai';

function trialTransfer(): FolieEventPublicTransferView | null {
  if (returned) {
    return null;
  }
  return {
    none: { state: 'allowed' } as const,
    offered: { state: 'offered', recipientName: RECIPIENT } as const,
    accepted: { state: 'given', recipientName: RECIPIENT, refundUntil: null } as const,
  }[gift];
}

/** Le billet proposé, vu par qui le reçoit. */
function trialOffer(): FolieEventTransferOfferView {
  const [ticket] = trialTickets(true).tickets;
  return {
    state: gift === 'none' ? 'closed' : gift,
    giverName: 'Ana Essai',
    eventTitle: ticket?.eventTitle ?? { fr: '' },
    startsAt: ticket?.startsAt ?? '',
    venueName: ticket?.venueName ?? null,
    ticketTypeName: { fr: 'Entrée libre' },
    paid: false,
    organizer: 'Société imaginaire',
  };
}

/** Le jeton du lien d'invitation de l'essai : il donne une seule place. */
const INVITATION = 'invitation-d-essai';
let claimed = false;

/** Lire l'invitation, et y prendre la place. */
function invitation(request: Request, pathname: string): Response | null {
  if (request.headers.get(FOLIE_EVENT_INVITATION_HEADER) !== INVITATION) {
    return null;
  }
  if (pathname.endsWith('/accept')) {
    claimed = true;
    return new Response(null, { status: 202 });
  }
  const { title, sessions, venue, minimumAge, entryConditions } = trialEvent(EVENT);
  return Response.json(
    {
      state: claimed ? 'over' : 'open',
      eventTitle: title,
      startsAt: sessions[0]?.startsAt ?? '',
      venueName: venue?.name ?? null,
      ticketTypeName: { fr: 'Carré VIP' },
      organizer: 'Société imaginaire',
      minimumAge,
      entryConditions,
    } satisfies FolieEventPublicInvitationView,
    { headers: { 'cache-control': 'no-store' } },
  );
}

/** Proposer, reprendre, lire et accepter un billet donné. */
function transfer(request: Request, pathname: string): Response | null {
  const access = request.headers.get(FOLIE_EVENT_ACCESS_HEADER);
  if (pathname.endsWith('/transfer') && access === ACCESS) {
    gift = request.method === 'DELETE' ? 'none' : 'offered';
    return new Response(null, { status: 204 });
  }
  if (access !== GIFT) {
    return null;
  }
  if (pathname === '/folie-event/public/transfers/accept') {
    gift = 'accepted';
    return new Response(null, { status: 204 });
  }
  return Response.json(
    pathname === '/folie-event/public/transfers/offer' ? trialOffer() : trialTickets(true),
    { headers: { 'cache-control': 'no-store' } },
  );
}

/** Un billet, rendu ou non : ce que « mes billets » doit montrer. */
function trialTickets(received: boolean): FolieEventPublicTicketsView {
  const gone = returned || (gift === 'accepted' && !received);
  const { title, sessions, venue } = trialEvent(EVENT);
  return {
    holderName: received ? RECIPIENT : 'Ana Essai',
    minimumAge: 18,
    entryConditions: { fr: 'Tenue correcte exigée.' },
    posterColor: '#ffc72e',
    partners: [
      { name: 'Partenaire Essai', logoUrl: '/affiche-essai.svg', website: 'https://example.com/' },
    ],
    language: 'fr',
    received,
    tickets: [
      {
        id: 'billet-1',
        code: 'ESSA-0001',
        state: gone ? 'cancelled' : 'valid',
        eventTitle: title,
        startsAt: sessions[0]?.startsAt ?? '',
        venueName: venue?.name ?? null,
        ticketTypeName: { fr: 'Entrée libre' },
        priceCents: 0,
        mention: 'free',
        organizer: 'Société imaginaire',
        qr: gone ? null : 'jeton-signe-du-billet-1',
        cancelledAt: null,
        enteredAt: null,
        transfer: received ? { state: 'allowed' } : trialTransfer(),
        resale: null,
      },
    ],
  };
}

/** Celui d'une personne dont le billet, payé, se revend. */
const SELLER = 'v-jeton-d-essai';
let forSale = false;

function trialResale(): FolieEventPublicResaleView {
  const { sessions } = trialEvent(EVENT);
  const doors = new Date(sessions[0]?.doorsAt ?? '').getTime();
  const terms = {
    price: 'seller',
    paidCents: TRIAL_PRICE_CENTS,
    feeCents: 200,
    receivesCents: forSale ? 2800 : null,
    opens: 'sold_out',
    closesAt: new Date(doors - 2 * HOUR_MS).toISOString(),
  } as const;
  return forSale ? { state: 'listed', askedCents: 3000, terms } : { state: 'allowed', terms };
}

/** Mettre un billet payé en vente, le retirer, et le lire entre les deux. */
function resale(request: Request): Response | null {
  if (request.headers.get(FOLIE_EVENT_ACCESS_HEADER) !== SELLER) {
    return null;
  }
  if (request.method !== 'GET') {
    forSale = request.method === 'POST';
    return new Response(null, { status: 204 });
  }
  const { title, sessions } = trialEvent(EVENT);
  const view: FolieEventPublicTicketsView = {
    holderName: 'Ana Essai',
    minimumAge: 18,
    entryConditions: { fr: 'Tenue correcte exigée.' },
    posterColor: '#ffc72e',
    partners: [
      { name: 'Partenaire Essai', logoUrl: '/affiche-essai.svg', website: 'https://example.com/' },
    ],
    language: 'fr',
    received: false,
    tickets: [
      {
        id: 'billet-2',
        code: 'ESSA-0002',
        state: 'valid',
        eventTitle: title,
        startsAt: sessions[0]?.startsAt ?? '',
        venueName: null,
        ticketTypeName: { fr: 'Entrée' },
        priceCents: TRIAL_PRICE_CENTS,
        mention: 'paid',
        organizer: 'Société imaginaire',
        qr: 'jeton-signe-du-billet-2',
        cancelledAt: null,
        enteredAt: null,
        transfer: forSale ? null : { state: 'allowed' },
        resale: trialResale(),
      },
    ],
  };
  return Response.json(view, { headers: { 'cache-control': 'no-store' } });
}

/** Les gestes et les lectures d'une personne : s'inscrire, ses billets, en rendre un. */
function personal(request: Request, pathname: string): Response | null {
  if (request.method === 'POST' && pathname === `${PAGES}${EVENT}/registrations`) {
    // Un billet neuf par réservation : chaque navigateur rejoue le parcours entier.
    returned = false;
    gift = 'none';
    return new Response(null, { status: 202 });
  }
  const invited = invitation(request, pathname);
  if (invited !== null) {
    return invited;
  }
  // Avant tout jeton : aucun de ces billets n'est placé (`table.ts` a répondu pour les autres).
  if (pathname.endsWith('/table')) {
    return Response.json({ message: 'Pas de table pour ces billets.' }, { status: 404 });
  }
  const sold = resale(request);
  if (sold !== null) {
    return sold;
  }
  const given = transfer(request, pathname);
  if (given !== null) {
    return given;
  }
  if (!pathname.startsWith('/folie-event/public/tickets')) {
    return null;
  }
  if (request.headers.get(FOLIE_EVENT_ACCESS_HEADER) !== ACCESS) {
    return Response.json({ message: 'Ce billet est introuvable.' }, { status: 404 });
  }
  if (request.method === 'POST') {
    returned = true;
    return new Response(null, { status: 204 });
  }
  return Response.json(trialTickets(false), { headers: { 'cache-control': 'no-store' } });
}

/** Combien de lectures sont arrivées jusqu'ici : l'essai le lit pour juger le cache. */
let readings = 0;

async function invented(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const bought = await purchase(request, pathname, TRIAL_PRICE_CENTS);
  if (bought !== null) {
    return bought;
  }
  const seated = await seating(request, pathname);
  if (seated !== null) {
    return seated;
  }
  const mine = personal(request, pathname);
  if (mine !== null) {
    return mine;
  }
  if (pathname === '/folie-event/public/event-addresses') {
    return Response.json(ADDRESSES);
  }
  if (pathname === '/folie-event/public/events') {
    return Response.json(trialProgramme());
  }
  if (pathname === '/folie-event/public/event-sales') {
    return Response.json(trialSales(), { headers: { 'cache-control': 'no-store' } });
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
    return invented(request);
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

  upcoming(): Promise<unknown> {
    return listUpcomingEvents(this.backend);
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
