import {
  Invoice,
  type IssueInvoiceInput,
} from "../../../../invoicing/invoice/domain/entities/invoice.js";
import { partyRefusals } from "../../../../invoicing/invoice/domain/entities/invoice-parties.js";
import type { InvoiceRequest } from "../../../../invoicing/invoice/domain/entities/invoice-request.js";
import { InvoiceIssuanceBlockedError } from "../errors/invoice-issuance-blocked.error.js";
import { blockerOfRefusal } from "./invoice-issuance-blockers.js";
import { settlementKindOf } from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";
import { translatedRefusal } from "./invoice-refusal-translation.js";
import type { CitedOrder, GuardedOrderReferences } from "./guarded-order-references.js";
import type { InvoiceLineInput } from "../../../../invoicing/invoice/domain/entities/invoice.types.js";
import { invoiceDocumentLinesOf } from "./invoice-document-lines.js";
import { billedUnitPriceMillicents } from "./invoice-net-price.js";
import type { Invoice as ComputedInvoice, InvoiceLine } from "./invoice-dossier.types.js";

/** Tout ce que l'émission ajoute à la facture calculée — sauf les lignes et la ventilation. */
export type InvoiceFromDossierInput = Omit<IssueInvoiceInput, "lines" | "vat" | "orders"> & {
  /** Les bons cités, leurs gardes jugées sur le chemin de l'émetteur (`guardOrders`). */
  readonly orders: GuardedOrderReferences;
  /** `simulateInvoiceDossier(bons).invoice` — calculée UNE fois, jamais recalculée ici. */
  readonly computed: ComputedInvoice;
};

/**
 * La demande de facture d'un payeur : sans numéro ni vendeur figé, que
 * l'émission compose. `sellerFacts` n'y passe pas : il ne sert qu'à dire les
 * manques des parties quand une garde de bon refuse.
 */
export type DossierRequestInput = Omit<InvoiceFromDossierInput, "number" | "seller"> & {
  readonly legalEntityId: string;
};

/**
 * Une demande de facture de l'application : ce que l'émission reçoit, et les
 * bons cités, au même rang que ses pièces citées, que l'application range
 * dans `invoice_order` une fois la pièce émise (`plan-bloc-invoicing.md`, § 3.5).
 */
export interface OrderInvoiceRequest {
  readonly invoice: InvoiceRequest;
  readonly cited: readonly CitedOrder[];
}

/**
 * **La demande de facture d'un payeur, depuis son dossier calculé**
 * (`plan-bloc-invoicing.md`, § 3.1) : les gardes de bons jugées, les lignes
 * au corps v2, la ventilation reprise sans recalcul — ce que
 * {@link invoiceFromDossier} émet, sans numéro ni vendeur.
 *
 * @throws {InvoiceIssuanceBlockedError} une garde de bon refuse.
 */
export function invoiceRequestFromDossier(input: DossierRequestInput): OrderInvoiceRequest {
  const { computed, orders, sellerFacts: _facts, ...request } = input;
  assertGuardsPassed(input);
  return {
    invoice: {
      ...request,
      orders: orders.references,
      lines: invoiceDocumentLinesOf(computed.lines.map(issuedLineOf), computed.vat),
      vat: computed.vat,
    },
    cited: orders.cited,
  };
}

/**
 * **Émet la facture d'un payeur à partir de son dossier calculé** — ce
 * qu'appellera la facture du mois (E4).
 *
 * Aucun recalcul : les lignes (D2, HT repris des bons — F6) et la ventilation
 * (`invoiceVatBreakdown`) sont reprises telles que le simulateur les a
 * rendues ; l'agrégat vérifie qu'elles se recomposent, il ne les refait pas.
 * Seul le prix net (BT-146) peut s'écarter de celui des bons, quand il ne
 * recomposerait plus le montant de la ligne (`invoice-net-price.ts`). Depuis
 * le § 18.6 du plan `plan-remise-par-ligne.md` (2026-11-01), une ligne
 * REGROUPÉE recompose toujours son montant au centime (`invoice-lines.ts`) :
 * le rattrapage ne joue plus que sur la ligne d'UN bon dont le HT ne vaut pas
 * prix × quantité — celle d'un particulier, dont le HT se déduit d'une
 * étiquette TTC arrondie. La remise de promotion n'est chiffrée que sur un
 * prix émis égal à celui des bons : brut − remise = net, sans approximation.
 * Les lignes s'écrivent au corps v2 (`invoice-document-lines.ts`).
 * Les dates demandées des lignes du dossier ne passent PAS : la facture porte
 * les dates de livraison réelles des bons (`orders[].receivedOn`), ou rien.
 */
export function invoiceFromDossier(input: InvoiceFromDossierInput): Invoice {
  const { number, seller, sellerFacts } = input;
  const { number: _n, seller: _s, ...dossier } = input;
  const { legalEntityId: _entity, ...request } = invoiceRequestFromDossier({
    ...dossier,
    legalEntityId: seller.legalEntityId,
  }).invoice;
  try {
    return Invoice.issue({ ...request, number, seller, sellerFacts });
  } catch (error: unknown) {
    throw translatedRefusal(error);
  }
}

/**
 * Une garde de bon a refusé : les manques des parties d'abord, puis ceux des
 * bons, dans une seule erreur — ce que le staff lisait quand l'agrégat jugeait
 * les deux (`plan-bloc-invoicing.md`, § 3.5, point 2).
 */
function assertGuardsPassed(input: DossierRequestInput): void {
  if (input.orders.blockers.length === 0) {
    return;
  }
  const parties = partyRefusals(
    input.sellerFacts,
    input.buyer,
    settlementKindOf(input.paymentMeans),
    {
      requirement: input.commitmentRequirement ?? null,
      commitment: input.budgetCommitment ?? null,
    },
    input.orders.references.map((order) => order.reference),
  );
  throw new InvoiceIssuanceBlockedError([
    ...parties.map(blockerOfRefusal),
    ...input.orders.blockers,
  ]);
}

function issuedLineOf(line: InvoiceLine): InvoiceLineInput {
  const unitPriceMillicents = billedUnitPriceMillicents(line);
  const discount =
    unitPriceMillicents === line.unitPriceMillicents ? line.priceDiscount : undefined;
  return {
    sku: line.sku,
    label: line.label,
    unitCode: line.unitCode,
    // Déjà en millièmes de son unité (`invoice-lines.ts`) : recopiés, revalidés par l'agrégat.
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
    ...(discount === undefined ? {} : { priceDiscount: discount }),
    ...(line.substitution === undefined ? {} : { substitution: line.substitution }),
  };
}
