import { UnknownEventLineError } from "../errors/event-errors.js";
import { assertEditable, DRAFT_OR_ONLINE, written } from "./event-editing.js";
import {
  checkedPayment,
  samePayment,
  sayPayment,
  type PaymentSettingsInput,
} from "./event-payment.js";
import type { EventState } from "./event-state.js";
import type { CardAccountsReady } from "./publishability.js";
import { sayStep, stepsFrom, type ManualPrice, type PriceStepInput } from "./price-ladder.js";

/** Un changement dit en mots, pour le journal. */
export interface SaidChange<T> {
  readonly from: T;
  readonly to: T;
}

/** Un changement d'échelle : le tarif, et ses marches avant et après. */
export interface PriceChange extends SaidChange<readonly string[]> {
  readonly ticketTypeId: string;
  readonly ticketTypeName: string;
}

interface Written<C> {
  readonly state: EventState;
  readonly change: C;
}

/**
 * L'état après des réglages de paiement saisis ; `null` : ils disaient déjà
 * cela. En brouillon ou en ligne ; une date de rendez-vous retient la retouche.
 * En ligne, le compte doit encaisser pour la société (`cardAccountsReady`).
 *
 * @throws {InvalidPaymentSettingsError} un réglage impossible.
 */
export function paymentSet(
  state: EventState,
  input: PaymentSettingsInput,
  seenVersion: number,
  title: string,
  cardAccountsReady: CardAccountsReady,
): Written<SaidChange<string>> | null {
  const before = state.content.payment;
  const payment = checkedPayment(input);
  if (samePayment(before, payment)) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  return {
    state: written(state, { ...state.content, payment }, title, {
      byHand: true,
      cardAccountsReady,
    }),
    change: { from: sayPayment(before), to: sayPayment(payment) },
  };
}

/** Ce qu'un réglage d'échelle apporte : les marches écrites d'avance, et un prix à la main. */
export interface LadderEdit {
  readonly ticketTypeId: string;
  readonly steps: readonly PriceStepInput[];
  readonly manual: ManualPrice | null;
  /** Retire le prix posé à la main : l'échelle écrite d'avance reprend. */
  readonly backToLadder?: boolean | undefined;
}

/**
 * L'état après l'échelle d'un tarif réglée ; `null` : elle disait déjà cela.
 * Les places gardées et les billets ne bougent pas : leur prix est figé. En
 * ligne, un tarif rendu payant demande un compte prêt (`cardAccountsReady`).
 *
 * @throws {UnknownEventLineError} un tarif que l'événement n'a pas.
 * @throws {InvalidPriceStepError} une marche impossible, ou hors des bornes.
 */
export function priceStepsSet(
  state: EventState,
  edit: LadderEdit,
  nextId: () => string,
  seenVersion: number,
  title: string,
  cardAccountsReady: CardAccountsReady,
): Written<PriceChange> | null {
  const { ticketTypes } = state.content;
  const type = ticketTypes.find(({ id }) => id === edit.ticketTypeId);
  if (type === undefined) {
    throw new UnknownEventLineError("tarif");
  }
  const bounds = { ...type, name: type.name.fr, basePriceCents: type.priceCents };
  const current =
    edit.backToLadder === true ? type.steps.filter((step) => step.manualBy === null) : type.steps;
  const steps = stepsFrom(bounds, current, edit.steps, edit.manual, nextId);
  const [from, to] = [type.steps.map(sayStep), steps.map(sayStep)];
  if (from.join("\n") === to.join("\n")) {
    return null;
  }
  assertEditable(state, seenVersion, title, DRAFT_OR_ONLINE);
  const next = ticketTypes.map((line) => (line.id === type.id ? { ...line, steps } : line));
  return {
    state: written(state, { ...state.content, ticketTypes: next }, title, {
      byHand: true,
      cardAccountsReady,
    }),
    change: { ticketTypeId: type.id, ticketTypeName: type.name.fr, from, to },
  };
}
