import type { EventDetailView } from '@lfd/backoffice-contracts';
import type { FoldTabItem } from 'fold-ng';

/** Les étapes d'un événement, dans l'ordre où elles se remplissent ; ce sont aussi les `?onglet=`. */
export const EVENT_STEPS = ['evenement', 'client', 'commandes', 'fiches', 'devis'] as const;
export type EventStep = (typeof EVENT_STEPS)[number];

/** `locked` : l'étape attend le client ; elle s'ouvre quand même et le dit. */
export type EventStepState = 'done' | 'todo' | 'waiting' | 'locked';

type EventFacts = Pick<
  EventDetailView,
  'kind' | 'orderTerms' | 'orders' | 'functionSheets' | 'quote'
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

/**
 * Le client enregistré va-t-il avec le type ? Le type a pu changer après lui :
 * il est alors à revoir. Sans type dit, rien ne le contredit.
 */
export function customerFitsKind(event: Pick<EventFacts, 'kind' | 'orderTerms'>): boolean {
  if (event.orderTerms === null || event.kind === null) {
    return true;
  }
  return (event.kind === 'internal') === (event.orderTerms.settlement === 'in_house');
}

export function eventStepStates(event: EventFacts): Readonly<Record<EventStep, EventStepState>> {
  const hasCustomer = event.orderTerms !== null;
  return {
    evenement: event.kind === null ? 'todo' : 'done',
    client: hasCustomer && customerFitsKind(event) ? 'done' : 'todo',
    commandes: stateOf(hasCustomer, event.orders.length > 0),
    fiches: event.functionSheets.length > 0 ? 'done' : 'todo',
    devis: quoteState(event),
  };
}

function stateOf(open: boolean, done: boolean): EventStepState {
  return done ? 'done' : open ? 'todo' : 'locked';
}

/** Un événement interne n'a rien à facturer ; un devis n'est fini qu'une fois facturé. */
function quoteState(event: EventFacts): EventStepState {
  if (event.kind === 'internal' || event.orderTerms?.settlement === 'in_house') {
    return 'done';
  }
  if (event.quote !== null) {
    return event.quote.state === 'invoiced' ? 'done' : 'waiting';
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
  return `Étape ${String(rank)} sur ${String(EVENT_STEPS.length)} · ${STATE_WORDS[eventStepStates(event)[step]]}`;
}

export function neighbour(step: EventStep, offset: -1 | 1): EventStep | null {
  return EVENT_STEPS[EVENT_STEPS.indexOf(step) + offset] ?? null;
}

export function stepLabel(step: EventStep): string {
  return LABELS[step];
}

/** Un serveur d'avant n'envoie pas tous les champs : lus comme « rien d'enregistré ». */
export function factsOf(event: EventDetailView): EventFacts {
  const older: Partial<EventDetailView> = event;
  return {
    kind: older.kind ?? null,
    orderTerms: older.orderTerms ?? null,
    orders: older.orders ?? [],
    functionSheets: event.functionSheets,
    quote: older.quote ?? null,
  };
}
