import type { SeatLine } from "../../seats/domain/seat-claim.js";
import {
  InvalidRegistrationError,
  PaidTicketTypeError,
  RegistrationClosedError,
} from "./registration-errors.js";

/** Un tarif tel que la billetterie le juge : prix, quota, plafond, fenêtre de vente. */
export interface SaleTicketType {
  readonly id: string;
  readonly priceCents: number;
  readonly quota: number | null;
  readonly maxPerOrder: number;
  readonly salesOpenAt: Date | null;
  readonly salesCloseAt: Date | null;
  /** Un tarif caché ne se prend qu'avec un code qui le vise. */
  readonly hidden: boolean;
}

/**
 * Ce que le programme dit d'une séance au moment d'inscrire — la forme
 * qu'`OpenSessions` rend, réduite à ce qui décide (`plan-e2.md`, § 5.3).
 */
export interface SaleFacts {
  readonly status: "published" | "paused" | "closed";
  readonly opensAt: Date | null;
  readonly session: { readonly startsAt: Date };
  /** Déclaré complet par l'équipe, même s'il reste des places. */
  readonly soldOut: boolean;
  /** Plus aucun billet au-delà : le début, ou la fin si on peut venir en cours de route. */
  readonly salesEndAt: Date;
  readonly ticketTypes: readonly SaleTicketType[];
}

/** Des places demandées à un tarif. */
export interface RequestedLine {
  readonly ticketTypeId: string;
  readonly count: number;
}

/** Une ligne admise : à prendre dans la jauge, et à confronter au plafond de l'adresse. */
export interface AdmittedLine extends SeatLine {
  readonly maxPerOrder: number;
}

/**
 * **La séance est-elle ouverte à cette demande ?** (`plan-e2.md`, § 5.3) —
 * l'événement publié, sa page ouverte, la vente de la séance pas finie, chaque tarif
 * gratuit, visible et dans sa fenêtre de vente. Un tarif caché s'ouvre par un
 * code, que seule la sélection sait lire : ici, il n'existe pas. Rien n'y dépend de l'adresse : le refus
 * est le même pour tout le monde.
 *
 * @returns les lignes à prendre dans la jauge, avec le quota de chaque tarif.
 * @throws {RegistrationClosedError} suspendue, fermée, pas ouverte, vente finie, hors fenêtre.
 * @throws {PaidTicketTypeError} un tarif payant.
 * @throws {InvalidRegistrationError} un tarif inconnu ou caché, plus que le maximum d'un tarif.
 */
export function openLines(
  sale: SaleFacts,
  requested: readonly RequestedLine[],
  at: Date,
): readonly AdmittedLine[] {
  return admittedLines(sale, requested, at, (type) => {
    if (type.hidden) {
      throw new InvalidRegistrationError(UNKNOWN_TICKET_TYPE);
    }
    if (type.priceCents !== 0) {
      throw new PaidTicketTypeError();
    }
  });
}

/**
 * **La séance est-elle ouverte à cette sélection ?** (`plan-e4.md`, § 5.2) —
 * les mêmes conditions que {@link openLines}, un tarif payant compris. Un
 * tarif caché se refuse comme un tarif inconnu, SAUF si un code valide posé
 * sur la sélection le vise (`plan-e4.md`, § 5.6) : sans lui, il n'existe pas
 * pour le public.
 *
 * @param openedHidden les tarifs cachés que le code de la sélection ouvre.
 * @throws {RegistrationClosedError} suspendue, fermée, pas ouverte, vente finie, hors fenêtre.
 * @throws {InvalidRegistrationError} un tarif inconnu, caché sans code, plus que le maximum d'un tarif.
 */
export function sellableLines(
  sale: SaleFacts,
  requested: readonly RequestedLine[],
  at: Date,
  openedHidden: ReadonlySet<string> = new Set(),
): readonly AdmittedLine[] {
  return admittedLines(sale, requested, at, (type) => {
    if (type.hidden && !openedHidden.has(type.id)) {
      throw new InvalidRegistrationError(UNKNOWN_TICKET_TYPE);
    }
  });
}

/**
 * **Des billets en revente, à ce tarif** (`plan-e6.md`, § 6.3) : la séance
 * ouverte et le tarif visible, comme pour un achat. Sa fenêtre de vente ne
 * compte pas : un tarif clos se revend, et une soirée déclarée complète aussi. La séance commencée, plus rien ne se revend, même si
 * on peut encore y venir : la revente a sa propre fermeture, avant l'ouverture des portes.
 *
 * @throws {RegistrationClosedError} suspendue, fermée, pas ouverte, commencée.
 * @throws {InvalidRegistrationError} un tarif inconnu ou caché, plus que son maximum.
 */
export function assertResaleOpen(sale: SaleFacts, requested: RequestedLine, at: Date): void {
  assertPageOpen(sale, at);
  assertBefore(sale.session.startsAt, at);
  const type = sale.ticketTypes.find(({ id }) => id === requested.ticketTypeId);
  if (type === undefined || type.hidden) {
    throw new InvalidRegistrationError(UNKNOWN_TICKET_TYPE);
  }
  assertWithinMaximum(type, requested.count);
}

function assertWithinMaximum(type: SaleTicketType, count: number): void {
  if (count > type.maxPerOrder) {
    throw new InvalidRegistrationError(
      `Ce tarif se prend par ${String(type.maxPerOrder)} places au plus : choisissez-en moins.`,
    );
  }
}

const UNKNOWN_TICKET_TYPE =
  "Ce tarif n'existe pas, ou plus, pour cette soirée : rechargez la page.";

function admittedLines(
  sale: SaleFacts,
  requested: readonly RequestedLine[],
  at: Date,
  judge: (type: SaleTicketType) => void,
): readonly AdmittedLine[] {
  assertSessionOpen(sale, at);
  return requested.map(({ ticketTypeId, count }) => {
    const type = sale.ticketTypes.find(({ id }) => id === ticketTypeId);
    if (type === undefined) {
      throw new InvalidRegistrationError(UNKNOWN_TICKET_TYPE);
    }
    judge(type);
    assertTicketTypeOnSale(type, at);
    assertWithinMaximum(type, count);
    return { ticketTypeId, quota: type.quota, count, maxPerOrder: type.maxPerOrder };
  });
}

function assertSessionOpen(sale: SaleFacts, at: Date): void {
  assertPageOpen(sale, at);
  if (sale.soldOut) {
    throw new RegistrationClosedError("Cette soirée est complète.");
  }
  if (sale.salesEndAt > sale.session.startsAt && sale.salesEndAt <= at) {
    throw new RegistrationClosedError(
      "Cette séance est finie : les inscriptions sont closes. Choisissez une autre séance.",
    );
  }
  assertBefore(sale.salesEndAt, at);
}

function assertPageOpen(sale: SaleFacts, at: Date): void {
  if (sale.status === "paused") {
    throw new RegistrationClosedError(
      "Les inscriptions à cette soirée sont suspendues : réessayez plus tard.",
    );
  }
  if (sale.status === "closed") {
    throw new RegistrationClosedError("Les inscriptions à cette soirée sont fermées.");
  }
  if (sale.opensAt !== null && sale.opensAt.getTime() > at.getTime()) {
    throw new RegistrationClosedError(
      "Les inscriptions à cette soirée ne sont pas encore ouvertes.",
    );
  }
}

function assertBefore(limit: Date, at: Date): void {
  if (limit.getTime() <= at.getTime()) {
    throw new RegistrationClosedError(
      "Cette séance a commencé : les inscriptions sont closes. Choisissez une autre séance.",
    );
  }
}

function assertTicketTypeOnSale(type: SaleTicketType, at: Date): void {
  if (type.salesOpenAt !== null && type.salesOpenAt.getTime() > at.getTime()) {
    throw new RegistrationClosedError("Ce tarif n'est pas encore ouvert aux inscriptions.");
  }
  if (type.salesCloseAt !== null && type.salesCloseAt.getTime() <= at.getTime()) {
    throw new RegistrationClosedError("Les inscriptions à ce tarif sont closes.");
  }
}
