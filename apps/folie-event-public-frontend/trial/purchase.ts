import {
  FOLIE_EVENT_SELECTION_HEADER,
  type FolieEventAcceptTermsPayload,
  type FolieEventHoldResalePayload,
  type FolieEventHoldSeatsPayload,
  type FolieEventOpenSelectionPayload,
  type FolieEventSelectionView,
} from '@lfd/folie-event-contracts';

/**
 * L'achat de l'API d'essai : une sélection en mémoire, qui suit les règles de
 * la vraie — garder s'ajoute, payer se rejoue. Elle passe « payée » à la
 * deuxième relecture qui suit le paiement, comme un webhook qui arrive après.
 */
const SELECTIONS = '/folie-event/public/selections';
const HOLD_MS = 600_000;
const READS_BEFORE_PAID = 2;
/** Le prix des billets revendus de l'essai (`api.ts`). */
const RESALE_CENTS = 3600;
/** Ce que l'acheteur accepte : sans la case cochée, payer se refuse. */
const TERMS = {
  versionId: 'cgv-1',
  minimumAge: null,
  entryConditions: null,
  entryPrint: 'entree-d-essai',
} satisfies FolieEventSelectionView['terms'];

interface Held {
  readonly secret: string;
  readonly openedAt: number;
  lines: FolieEventSelectionView['lines'];
  billing: FolieEventSelectionView['billing'];
  accepted: boolean;
  readsSincePay: number | null;
}

const selections = new Map<string, Held>();

export async function purchase(
  request: Request,
  pathname: string,
  priceCents: number,
): Promise<Response | null> {
  if (pathname === '/folie-event/public/funnel') {
    return new Response(null, { status: 204 });
  }
  if (!pathname.startsWith(SELECTIONS)) {
    return null;
  }
  const [id, gesture, lineId] = pathname.slice(SELECTIONS.length + 1).split('/');
  if (id === undefined || id === '') {
    return open(await request.json<FolieEventOpenSelectionPayload>());
  }
  const held = selections.get(id);
  if (held === undefined || request.headers.get(FOLIE_EVENT_SELECTION_HEADER) !== held.secret) {
    return Response.json({ message: "Cette sélection n'existe pas." }, { status: 404 });
  }
  switch (gesture) {
    case undefined:
      return Response.json(read(id, held));
    case 'lines':
      if (request.method === 'DELETE') {
        held.lines = held.lines.filter((line) => line.id !== lineId);
        return new Response(null, { status: 204 });
      }
      hold(held, await request.json<FolieEventHoldSeatsPayload>(), priceCents);
      return new Response(null, { status: 202 });
    case 'resale-lines': {
      const { sessionId, ticketTypeId, count } = await request.json<FolieEventHoldResalePayload>();
      const price = { unitPriceCents: RESALE_CENTS, paidUnitPriceCents: RESALE_CENTS };
      held.lines = [
        ...held.lines,
        {
          id: `revente-${held.lines.length}`,
          sessionId,
          ticketTypeId,
          count,
          ...price,
          vatRatePercent: 5.5,
          resale: true,
        },
      ];
      return new Response(null, { status: 202 });
    }
    case 'billing':
      held.billing = await request.json();
      return new Response(null, { status: 204 });
    case 'terms': {
      const said = await request.json<FolieEventAcceptTermsPayload>();
      if (said.versionId !== TERMS.versionId || said.entryPrint !== TERMS.entryPrint) {
        return Response.json({ message: 'Les conditions ont changé.' }, { status: 409 });
      }
      held.accepted = true;
      return new Response(null, { status: 204 });
    }
    case 'pay':
      if (!held.accepted) {
        return Response.json({ message: 'Acceptez les conditions de vente.' }, { status: 409 });
      }
      held.readsSincePay ??= 0;
      return Response.json({
        purchaseId: 'commande-1',
        amountCents: total(held),
        collection: {
          kind: 'embedded',
          provider: 'stripe',
          publishableKey: 'pk_essai',
          token: 'pi_essai_secret_essai',
        },
      });
    default:
      return new Response(null, { status: 404 });
  }
}

function open({ secret }: FolieEventOpenSelectionPayload): Response {
  const known = [...selections].find(([, held]) => held.secret === secret)?.[0];
  const id = known ?? `selection-${selections.size + 1}`;
  if (known === undefined) {
    selections.set(id, {
      secret,
      openedAt: Date.now(),
      lines: [],
      billing: null,
      accepted: false,
      readsSincePay: null,
    });
  }
  return Response.json({ id, secret, expiresAt: '' }, { status: 201 });
}

function hold(held: Held, payload: FolieEventHoldSeatsPayload, priceCents: number): void {
  held.lines = [
    ...held.lines,
    ...payload.lines.map(({ ticketTypeId, count }, index) => ({
      id: `ligne-${held.lines.length + index}`,
      sessionId: payload.sessionId,
      ticketTypeId,
      count,
      unitPriceCents: priceCents,
      paidUnitPriceCents: priceCents,
      vatRatePercent: 5.5,
      resale: false,
    })),
  ];
}

const total = ({ lines }: Held): number =>
  lines.reduce((sum, line) => sum + line.count * line.paidUnitPriceCents, 0);

function read(id: string, held: Held): FolieEventSelectionView {
  if (held.readsSincePay !== null) {
    held.readsSincePay += 1;
  }
  const paying = held.readsSincePay !== null;
  const paid = held.readsSincePay !== null && held.readsSincePay > READS_BEFORE_PAID;
  const until = new Date(held.openedAt + HOLD_MS).toISOString();
  return {
    id,
    state: paid ? 'paid' : paying ? 'paying' : 'open',
    payment: paid ? 'paid' : paying ? 'engaged' : 'none',
    readAt: new Date().toISOString(),
    expiresAt: until,
    payingUntil: paying ? until : null,
    lines: held.lines,
    totalCents: total(held),
    discountCents: 0,
    promo: null,
    terms: paying ? null : TERMS,
    billing: paying ? null : held.billing,
  };
}
