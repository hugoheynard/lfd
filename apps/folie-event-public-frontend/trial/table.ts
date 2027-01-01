import {
  type AnswerFolieEventAllergiesPayload,
  FOLIE_EVENT_ACCESS_HEADER,
  type CelebrateFolieEventPayload,
  type FolieEventAllergyOptionsView,
  type FolieEventCelebrationView,
  type FolieEventGuestPageView,
  type FolieEventPartyJoinedView,
  type FolieEventPublicTicketsView,
  type FolieEventPublicTicketView,
  type FolieEventTableView,
  type JoinFolieEventPartyPayload,
  type NameFolieEventGuestPayload,
  type NameMyselfPayload,
} from '@lfd/folie-event-contracts';

/**
 * Le plan de table de l'API d'essai : une réservation de deux billets, en
 * mémoire, qui suit les règles de la vraie — changer de personne efface sa
 * réponse et tue son lien, et une réponse n'est jamais rendue.
 *
 * Les allergies en ligne sont ouvertes ici, alors que la vraie API les ferme :
 * c'est la seule façon d'éprouver le formulaire.
 */
const TICKETS = '/folie-event/public/tickets';
const GUEST = '/folie-event/public/guest';
/** Remet la réservation à neuf : chaque navigateur rejoue le parcours entier. */
const RESET = '/folie-event/public/essai/table';

const BUYER = 'jeton-a-table';
/** Un lien d'un convive qui a répondu, à une soirée où plus rien ne se demande. */
const ERASE_ONLY = 'convive-effacer';
const DAY_MS = 86_400_000;
const CODE = 'ABCD2345';

const inDays = (days: number): string =>
  new Date(Math.ceil(Date.now() / DAY_MS + days) * DAY_MS).toISOString();

const OPTIONS: FolieEventAllergyOptionsView = {
  categories: [
    {
      key: 'gluten',
      label: 'Céréales contenant du gluten',
      entries: [
        { code: 'wheat', label: 'Blé' },
        { code: 'rye', label: 'Seigle' },
      ],
    },
    {
      key: 'nuts',
      label: 'Fruits à coque',
      entries: [
        { code: 'hazelnut', label: 'Noisettes' },
        { code: 'almond', label: 'Amandes' },
      ],
    },
    { key: 'milk', label: 'Lait', entries: [{ code: 'milk', label: 'Lait' }] },
  ],
  consentText: 'Avec votre accord, nous notons vos allergies pour ce repas. Texte d’essai.',
  consentVersion: 'essai-1',
};

interface Guest {
  readonly ticketId: string;
  name: string | null;
  linkRev: number;
  answeredAt: string | null;
}

const fresh = () => ({
  guests: ['table-1', 'table-2'].map((ticketId): Guest => ({
    ticketId,
    name: null,
    linkRev: 0,
    answeredAt: null,
  })),
  code: null as string | null,
  partySize: null as number | null,
  celebration: null as FolieEventCelebrationView | null,
  erased: false,
});
let state = fresh();

const done = (): Response => new Response(null, { status: 204 });
const json = (body: object): Response =>
  Response.json(body, { headers: { 'cache-control': 'no-store' } });
const refused = (status: number, message: string): Response =>
  Response.json({ message }, { status });
const linkOf = ({ ticketId, linkRev }: Guest): string => `convive-${ticketId}-${linkRev}`;

export async function seating(request: Request, pathname: string): Promise<Response | null> {
  if (pathname === RESET) {
    state = fresh();
    return done();
  }
  if (pathname.startsWith(GUEST)) {
    return guestPage(request, pathname.slice(GUEST.length));
  }
  return pathname.startsWith(TICKETS) && request.headers.get(FOLIE_EVENT_ACCESS_HEADER) === BUYER
    ? buyer(request, pathname.slice(TICKETS.length))
    : null;
}

async function buyer(request: Request, path: string): Promise<Response> {
  switch (path) {
    case '':
      return json(tickets());
    case '/table':
      return json(table());
    case '/table/code':
      state.code = CODE;
      return json({ code: CODE });
    case '/table/join':
      return join(await request.json<JoinFolieEventPartyPayload>());
    case '/table/celebration':
      state.celebration =
        request.method === 'DELETE' ? null : await request.json<CelebrateFolieEventPayload>();
      return done();
  }
  const [, ticketId, gesture] = path.split('/');
  const guest = state.guests.find((one) => one.ticketId === ticketId);
  if (guest === undefined) {
    return refused(404, 'Ce billet est introuvable.');
  }
  if (gesture === 'guest-link') {
    guest.linkRev += 1;
    return json({ token: linkOf(guest) });
  }
  const { name, samePerson } = await request.json<NameFolieEventGuestPayload>();
  guest.name = name;
  if (!samePerson) {
    guest.linkRev += 1;
    guest.answeredAt = null;
  }
  return done();
}

function join({ code }: JoinFolieEventPartyPayload): Response {
  if (code.replaceAll('-', '').toUpperCase() !== 'WXYZ6789') {
    return refused(404, "Ce code n'existe pas pour cette soirée.");
  }
  state.partySize = 6;
  return json({ outcome: 'joined', partySize: 6 } satisfies FolieEventPartyJoinedView);
}

async function guestPage(request: Request, path: string): Promise<Response> {
  const token = request.headers.get('x-folie-event-guest-token');
  if (token === ERASE_ONLY) {
    state.erased ||= request.method === 'DELETE';
    return path === '' ? json(eraseOnly()) : done();
  }
  const guest = state.guests.find((one) => one.linkRev > 0 && linkOf(one) === token);
  if (guest === undefined) {
    return refused(404, "Ce lien ne s'ouvre plus.");
  }
  if (path === '/name') {
    guest.name = (await request.json<NameMyselfPayload>()).name;
    return done();
  }
  if (path === '/allergies') {
    if (request.method === 'DELETE') {
      guest.answeredAt = null;
      return done();
    }
    const { consentVersion } = await request.json<AnswerFolieEventAllergiesPayload>();
    if (consentVersion !== OPTIONS.consentVersion) {
      return refused(409, "Le texte d'accord a changé.");
    }
    guest.answeredAt = new Date().toISOString();
    return done();
  }
  return json(evening(guest.name, guest.answeredAt, OPTIONS));
}

const evening = (
  name: string | null,
  answeredAt: string | null,
  allergyOptions: FolieEventAllergyOptionsView | null,
): FolieEventGuestPageView => ({
  eventTitle: { fr: "Le Dîner d'essai" },
  startsAt: inDays(30),
  venueName: 'Le Chalet imaginaire',
  name,
  open: allergyOptions !== null,
  closesAt: inDays(allergyOptions === null ? -1 : 28),
  answeredAt,
  allergyOptions,
});

const eraseOnly = (): FolieEventGuestPageView =>
  evening('Zoé Essai', state.erased ? null : new Date(Date.now() - DAY_MS).toISOString(), null);

function table(): FolieEventTableView {
  return {
    open: true,
    closesAt: inDays(28),
    servesMeal: true,
    answersOpen: true,
    code: state.code,
    partySize: state.partySize,
    request: 'none',
    guests: state.guests.map(({ ticketId, name, answeredAt }) => ({
      ticketId,
      name,
      answered: answeredAt !== null,
    })),
    celebration: state.celebration,
  };
}

function tickets(): FolieEventPublicTicketsView {
  return {
    holderName: 'Ana Essai',
    minimumAge: 18,
    entryConditions: { fr: 'Tenue correcte exigée.' },
    partners: [],
    posterColor: null,
    received: false,
    language: 'fr',
    tickets: state.guests.map(({ ticketId }, index): FolieEventPublicTicketView => ({
      id: ticketId,
      code: `TABL-000${index + 1}`,
      state: 'valid',
      eventTitle: { fr: "Le Dîner d'essai" },
      startsAt: inDays(30),
      venueName: 'Le Chalet imaginaire',
      ticketTypeName: { fr: 'Dîner' },
      priceCents: 0,
      mention: 'free',
      organizer: 'Société imaginaire',
      qr: `jeton-signe-${ticketId}`,
      cancelledAt: null,
      enteredAt: null,
      transfer: null,
      resale: null,
    })),
  };
}
