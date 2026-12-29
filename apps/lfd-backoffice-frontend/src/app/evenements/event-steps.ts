import type { EventDetailView, EventOrderView } from '@lfd/backoffice-contracts';
import type { FoldTabItem } from 'fold-ng';

/** Les étapes d'un événement, dans l'ordre où elles se remplissent ; ce sont aussi les `?onglet=`. */
export const EVENT_STEPS = ['evenement', 'client', 'commandes', 'fiches', 'devis'] as const;
export type EventStep = (typeof EVENT_STEPS)[number];

/** `locked` : l'étape attend le client ; elle s'ouvre quand même et le dit. */
export type EventStepState = 'done' | 'todo' | 'waiting' | 'locked';

type EventFacts = Pick<
  EventDetailView,
  'kind' | 'organizer' | 'orderTerms' | 'contact' | 'orders' | 'functionSheets' | 'quote'
>;

const LABELS: Readonly<Record<EventStep, string>> = {
  evenement: 'Événement',
  client: 'Client et conditions',
  commandes: 'Commandes',
  fiches: 'Fiches de fonction',
  devis: 'Devis et facturation',
};

const STATE_WORDS: Readonly<Record<EventStepState, string>> = {
  done: 'fait',
  todo: 'à remplir',
  waiting: 'en cours',
  locked: 'attend le client',
};

/** Le client est sans compte, et lui seul : l'événement se facture hors de l'application. */
export function billedOutside(event: Pick<EventFacts, 'orderTerms' | 'contact'>): boolean {
  return event.contact !== null && event.orderTerms === null;
}

/**
 * Le client enregistré va-t-il avec le type ? Le type a pu changer après lui :
 * il est alors à revoir. Sans type dit, rien ne le contredit. Un client sans
 * compte ne va pas avec un événement interne, ni à côté d'un client enregistré.
 */
export function customerFitsKind(
  event: Pick<EventFacts, 'kind' | 'orderTerms' | 'contact'>,
): boolean {
  if (event.contact !== null) {
    return event.orderTerms === null && event.kind !== 'internal';
  }
  if (event.orderTerms === null || event.kind === null) {
    return true;
  }
  return (event.kind === 'internal') === (event.orderTerms.settlement === 'in_house');
}

export function eventStepStates(event: EventFacts): Readonly<Record<EventStep, EventStepState>> {
  const hasCustomer = event.orderTerms !== null || event.contact !== null;
  return {
    evenement: event.kind === null || event.organizer === null ? 'todo' : 'done',
    client: hasCustomer && customerFitsKind(event) ? 'done' : 'todo',
    commandes: stateOf(hasCustomer, event.orders.length > 0),
    fiches: event.functionSheets.length > 0 ? 'done' : 'todo',
    devis: quoteState(event),
  };
}

function stateOf(open: boolean, done: boolean): EventStepState {
  return done ? 'done' : open ? 'todo' : 'locked';
}

/** Interne ou facturé ailleurs, il n'y a rien à faire ici ; un devis n'est fini qu'une fois facturé. */
function quoteState(event: EventFacts): EventStepState {
  if (event.kind === 'internal' || event.orderTerms?.settlement === 'in_house') {
    return 'done';
  }
  if (event.quote !== null) {
    return event.quote.state === 'invoiced' ? 'done' : 'waiting';
  }
  if (billedOutside(event)) {
    return 'done';
  }
  return event.orderTerms === null ? 'locked' : 'todo';
}

/** La première étape qui attend un geste ; tout est fait : la dernière. */
export function arrivalStep(event: EventFacts): EventStep {
  const states = eventStepStates(event);
  return EVENT_STEPS.find((step) => states[step] !== 'done') ?? 'devis';
}

const ICONS = { done: 'check-circle', waiting: 'clock', locked: 'lock' } as const;

/** « 1. Événement », son état en icône et en mots pour qui ne la voit pas. */
export function eventStepTabs(event: EventFacts): readonly FoldTabItem<EventStep>[] {
  const states = eventStepStates(event);
  return EVENT_STEPS.map((key, index) => {
    const state = states[key];
    return {
      key,
      label: `${String(index + 1)}. ${LABELS[key]}`,
      ...(state === 'todo' ? {} : { icon: ICONS[state] }),
    };
  });
}

/** « Étape 2 sur 5 · à remplir ». */
export function stepSentence(event: EventFacts, step: EventStep): string {
  const rank = EVENT_STEPS.indexOf(step) + 1;
  return `Étape ${String(rank)} sur ${String(EVENT_STEPS.length)} · ${stateWords(event, step)}`;
}

function stateWords(event: EventFacts, step: EventStep): string {
  const outside = event.kind !== 'internal' && event.quote === null && billedOutside(event);
  return step === 'devis' && outside
    ? 'facturé hors de l’application'
    : STATE_WORDS[eventStepStates(event)[step]];
}

export function neighbour(step: EventStep, offset: -1 | 1): EventStep | null {
  return EVENT_STEPS[EVENT_STEPS.indexOf(step) + offset] ?? null;
}

export function stepLabel(step: EventStep): string {
  return LABELS[step];
}

function withEveryField(order: EventOrderView): EventOrderView {
  const older: Partial<EventOrderView> = order;
  return {
    ...order,
    lines: older.lines ?? [],
    linesRevision: older.linesRevision ?? 0,
    purchaseOrders: older.purchaseOrders ?? [],
    supplyOrder: older.supplyOrder ?? null,
  };
}

/** Un serveur d'avant n'envoie pas tous les champs : lus comme « rien d'enregistré ». */
export function factsOf(event: EventDetailView): EventFacts {
  const older: Partial<EventDetailView> = event;
  return {
    kind: older.kind ?? null,
    organizer: older.organizer ?? null,
    orderTerms: older.orderTerms ?? null,
    contact: older.contact ?? null,
    orders: (older.orders ?? []).map(withEveryField),
    functionSheets: event.functionSheets,
    quote: older.quote ?? null,
  };
}
