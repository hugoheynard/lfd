import type { IssuanceReadiness } from "../../../invoicing/channels/readings/index.js";
import { instantToLocal } from "@lfd/contracts";

import type { CardInvoiceOutcomeKey } from "../domain/ports/card-invoice-outcomes.js";
import type { CreditorReader } from "../domain/ports/creditor.reader.js";
import type { InvoiceIssuersReader } from "../domain/ports/invoice-issuers.reader.js";
import type { StatementBuyerReader } from "../domain/ports/statement-buyer.reader.js";
import { billedPayerOf } from "../domain/services/billed-payer.js";
import type { CardInvoiceCandidate } from "../domain/services/card-invoicing.js";
import type { OrderInvoiceRequest } from "../domain/services/invoice-from-dossier.js";
import { composeCardInvoice } from "./card-invoice-composition.js";

/** Ce que la préparation lit — une fois par commande. */
export interface CardInvoiceReaders {
  readonly creditors: CreditorReader;
  readonly issuers: InvoiceIssuersReader;
  readonly buyers: StatementBuyerReader;
  /** Les manques des parties, quand une garde de bon refuse (`OrderInvoiceRequests`). */
  readonly readiness: Pick<IssuanceReadiness, "refusalsOf">;
}

/**
 * La facture carte, prête à numéroter — ou le refus, en clair.
 *
 * 🔴 Tout ce qui peut REFUSER se juge avant qu'un numéro soit pris :
 * l'abonné durable qui l'appelle tourne dans la transaction de son reçu, et
 * un refus levé après `InvoiceNumbering.next` laisserait le compteur avancé
 * dans une transaction que l'abonné validerait — un trou dans la séquence.
 * Les manques se jugent ici ; la demande prête, l'émission la juge encore à
 * blanc (`OrderInvoiceRequests.check`) avant de numéroter.
 */
export type CardInvoicePreparation =
  | { readonly kind: "blocked"; readonly key: CardInvoiceOutcomeKey; readonly message: string }
  | {
      readonly kind: "ready";
      readonly key: CardInvoiceOutcomeKey & { readonly legalEntityId: string };
      readonly issuedOn: string;
      readonly request: OrderInvoiceRequest;
    };

/**
 * @param id l'identifiant de la future facture (`IdGenerator`).
 * @param at l'instant de l'émission (`Clock`) — son jour local est la date
 *        d'émission (§ 2 bis-2), jamais le jour du retrait.
 */
export async function prepareCardInvoice(
  readers: CardInvoiceReaders,
  candidate: CardInvoiceCandidate,
  id: string,
  at: Date,
): Promise<CardInvoicePreparation> {
  const payerCompanyId = billedPayerOf(
    {
      companyId: candidate.companyId ?? "",
      placedAt: candidate.placedAt,
      billedCompanyId: candidate.billedCompanyId,
    },
    candidate.follows,
  );
  const issuedOn = instantToLocal(at).day;
  const composed = await composeCardInvoice(readers, {
    payerCompanyId,
    candidates: [candidate],
    id,
    issuedOn,
  });
  const key = {
    orderId: candidate.orderId,
    orderNumber: candidate.orderNumber,
    payerCompanyId,
    payerName: composed.payerName,
    at,
  };
  return composed.kind === "blocked"
    ? {
        kind: "blocked",
        key: { ...key, legalEntityId: composed.legalEntityId },
        message: composed.message,
      }
    : {
        kind: "ready",
        key: { ...key, legalEntityId: composed.legalEntityId },
        issuedOn,
        request: composed.request,
      };
}
