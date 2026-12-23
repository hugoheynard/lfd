import type { InvoiceVatBreakdown } from "@lfd/money";

import {
  InvalidCreditNoteError,
  InvalidInvoiceError,
  InvoiceAssemblyError,
  InvoiceOrdersPretaxMismatchError,
} from "../errors/invoice-errors.js";
import type { InvoiceDeliveryPeriod } from "../../../documents/domain/entities/invoice-document.types.js";
import type { InvoiceNumber } from "../../../numbering/domain/value-objects/invoice-number.js";
import { assertCalendarDate } from "./invoice-invariants.js";
import {
  COMMERCIAL_INVOICE,
  type InvoiceBillingPeriod,
  type InvoiceOrderReference,
  type InvoiceHead,
} from "./invoice.types.js";

/** Ce qu'un avoir à émettre dit de lui-même, face à la facture qu'il corrige. */
export interface CreditNoteClaim {
  readonly number: InvoiceNumber;
  readonly issuedOn: string;
  /** La facture que chacun des avoirs antérieurs cités corrige. */
  readonly priorCorrectedIds: readonly (string | null)[];
  readonly orders: readonly InvoiceOrderReference[];
}

/**
 * Les contrôles de FORME de la facture — dates, bons, pièce corrigeable —
 * sortis de `invoice.ts` pour qu'il reste sous 300 lignes (lot E5a). Aucun
 * autre appelant que les factories de `Invoice`.
 */

/** Numéro de l'année d'émission ; échéance au plus tôt le jour d'émission. */
export function assertDates(number: InvoiceNumber, issuedOn: string, dueOn: string | null): void {
  assertCalendarDate("date d'émission", issuedOn);
  if (issuedOn.slice(0, 4) !== String(number.year)) {
    throw new InvoiceAssemblyError(
      number.value,
      `numéro d'une autre année que l'émission (${issuedOn})`,
    );
  }
  if (dueOn !== null) {
    assertCalendarDate("date d'échéance", dueOn);
    if (dueOn < issuedOn) {
      throw new InvalidInvoiceError(
        "date d'échéance",
        `le ${dueOn} précède l'émission du ${issuedOn}`,
      );
    }
  }
}

/** La date ou la période de livraison d'une pièce sans bon : deux jours, la fin au plus tôt le début. */
export function assertDeliveryPeriod(period: InvoiceDeliveryPeriod): void {
  assertCalendarDate("début de livraison", period.start);
  assertCalendarDate("fin de livraison", period.end);
  if (period.end < period.start) {
    throw new InvalidInvoiceError(
      "période de livraison",
      `la fin (${period.end}) précède le début (${period.start})`,
    );
  }
}

/**
 * La période facturée, si la pièce en porte une : deux jours réels, le dernier au
 * plus tôt le premier. Les livraisons n'y sont pas confrontées : un bon rattrapé
 * a été livré avant la période qui le facture.
 */
export function assertBillingPeriod(period: InvoiceBillingPeriod | undefined): void {
  if (period === undefined) {
    return;
  }
  assertCalendarDate("début de période", period.start);
  assertCalendarDate("fin de période", period.end);
  if (period.end < period.start) {
    throw new InvalidInvoiceError(
      "période facturée",
      `la fin (${period.end}) précède le début (${period.start})`,
    );
  }
}

/** Les bons d'une facture (380) : au moins un, chacun bien formé. */
export function assertIssuedOrders(orders: readonly InvoiceOrderReference[]): void {
  if (orders.length === 0) {
    throw new InvalidInvoiceError("bons", "une facture couvre au moins un bon (BT-13)");
  }
  assertOrders(orders);
}

export function assertOrders(orders: readonly InvoiceOrderReference[]): void {
  // La référence d'un bon est son numéro de commande : unique, comme le bon.
  const ids = new Set(orders.map((order) => order.reference));
  if (ids.size !== orders.length) {
    throw new InvalidInvoiceError("bons", "un bon cité deux fois");
  }
  for (const order of orders) {
    if (order.reference.trim() === "") {
      throw new InvalidInvoiceError("bons", "un bon sans référence ne se cite pas (BT-13)");
    }
    if (order.receivedOn !== null) {
      assertCalendarDate(`livraison du bon ${order.reference}`, order.receivedOn);
    }
    assertFreeDelivery(order);
    assertOrderFigures(order);
  }
}

/** Une référence du client non vide ; un HT de bon en centimes entiers. */
function assertOrderFigures(order: InvoiceOrderReference): void {
  if (order.externalOrderNumber !== undefined && order.externalOrderNumber.trim() === "") {
    throw new InvalidInvoiceError(
      "bons",
      `la référence du client du bon ${order.reference} est vide`,
    );
  }
  if (order.pretaxCents !== undefined && !Number.isSafeInteger(order.pretaxCents)) {
    throw new InvalidInvoiceError(
      "bons",
      `le HT du bon ${order.reference} n'est pas un nombre entier de centimes`,
    );
  }
}

/**
 * **Les HT des bons d'une facture qu'on émet** (§ 5 de la doc
 * `reference-de-commande-du-client.md`) : chaque bon porte le sien, et leur
 * somme vaut la base imposable. Sans cette égalité, la page de
 * correspondance des bons imprimerait des sous-totaux qui ne font pas le
 * total de la facture.
 *
 * @throws {InvoiceOrdersPretaxMismatchError} un HT manquant, ou une somme qui
 *         ne retombe pas sur la base.
 */
export function assertOrdersPretax(
  number: string,
  orders: readonly InvoiceOrderReference[],
  vat: InvoiceVatBreakdown,
): void {
  let sum = 0;
  for (const order of orders) {
    if (order.pretaxCents === undefined) {
      throw new InvoiceOrdersPretaxMismatchError(number, null, vat.taxableBaseCents);
    }
    sum += order.pretaxCents;
  }
  if (sum !== vat.taxableBaseCents) {
    throw new InvoiceOrdersPretaxMismatchError(number, sum, vat.taxableBaseCents);
  }
}

/**
 * Les bons qu'un avoir reprend, avec leur référence de commande, sans la
 * livraison offerte ni le HT du bon : un avoir rend un montant, et la
 * mention ferait croire, sur un avoir partiel, qu'il annule ou rembourse la
 * livraison (décidé par Hugo le 2026-11-20) ; un HT de bon hérité de la
 * facture serait faux sur un avoir partiel (§ 5).
 */
export function creditedOrdersOf(
  orders: readonly InvoiceOrderReference[],
): InvoiceOrderReference[] {
  return orders.map((order) => {
    const { reference, receivedOn, deliveryNoteNumbers } = order;
    const { externalOrderNumber } = order;
    return {
      reference,
      receivedOn,
      ...(deliveryNoteNumbers === undefined ? {} : { deliveryNoteNumbers }),
      ...(externalOrderNumber === undefined ? {} : { externalOrderNumber }),
    };
  });
}

/** La livraison offerte citée :des centimes entiers positifs ou nuls. */
function assertFreeDelivery(order: InvoiceOrderReference): void {
  const free = order.freeDelivery;
  if (free === undefined) {
    return;
  }
  const amounts = [free.waivedCents, free.waivedTtcCents ?? 0];
  if (!amounts.every((cents) => Number.isSafeInteger(cents) && cents >= 0)) {
    throw new InvalidInvoiceError(
      "bons",
      `la livraison offerte du bon ${order.reference} n'est pas un nombre entier de centimes positif`,
    );
  }
}

export function assertCorrectable(corrected: InvoiceHead, input: CreditNoteClaim): void {
  const fail = (reason: string): never => {
    throw new InvalidCreditNoteError(corrected.number, reason);
  };
  if (corrected.type !== COMMERCIAL_INVOICE) {
    fail("un avoir corrige une facture, pas un avoir");
  }
  if (input.issuedOn < corrected.issuedOn) {
    fail(`l'avoir du ${input.issuedOn} précède la facture du ${corrected.issuedOn}`);
  }
  if (input.number.value === corrected.number) {
    fail("l'avoir reprend le numéro de la facture");
  }
  if (input.priorCorrectedIds.some((id) => id !== corrected.id)) {
    fail("un avoir antérieur cité corrige une autre facture");
  }
  const invoiced = new Set(corrected.orders.map((order) => order.reference));
  if (input.orders.some((order) => !invoiced.has(order.reference))) {
    fail("un bon cité n'est pas sur la facture");
  }
}
