import {
  COMPANY_BUYER_KIND,
  type Invoice,
  type IssueInvoiceInput,
} from "../../../../invoicing/channels/body/index.js";
import { specimenInvoice } from "../../../../invoicing/channels/documents/index.js";
import {
  partyRefusals,
  settlementKindOf,
  type InvoiceRequest,
  type InvoiceRequestRefusal,
} from "../../../../invoicing/channels/requests/index.js";
import type { IssuanceReadiness } from "../../../../invoicing/channels/readings/index.js";
import { InvoiceIssuanceBlockedError } from "../errors/invoice-issuance-blocked.error.js";
import { blockerOfRefusal } from "./invoice-issuance-blockers.js";
import { translatedRefusal } from "./invoice-refusal-translation.js";
import type { CitedOrder, GuardedOrderReferences } from "./guarded-order-references.js";
import type { InvoiceLineInput } from "../../../../invoicing/channels/body/index.js";
import { invoiceDocumentLinesOf } from "./invoice-document-lines.js";
import { mergeInvoiceLines, type PrintedInvoiceLine } from "./invoice-line-merging.js";
import { billedUnitPriceMillicents } from "./invoice-net-price.js";
import type { Invoice as ComputedInvoice } from "./invoice-dossier.types.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "./issuing-application.js";

/**
 * Tout ce que l'émission ajoute à la facture calculée — sauf les lignes, la
 * ventilation et l'application émettrice, qui est toujours celle-ci.
 */
export type InvoiceFromDossierInput = Omit<
  IssueInvoiceInput,
  "lines" | "vat" | "orders" | "issuingApplication" | "buyerKind"
> & {
  /** Les bons cités, leurs gardes jugées sur le chemin de l'émetteur (`guardOrders`). */
  readonly orders: GuardedOrderReferences;
  /** `simulateInvoiceDossier(bons).invoice` — calculée UNE fois, jamais recalculée ici. */
  readonly computed: ComputedInvoice;
};

/**
 * La demande de facture d'un payeur : sans numéro ni vendeur, que
 * l'émission compose. Quand une garde de bon refuse, les manques des parties
 * se lisent au bloc (`IssuanceReadiness`).
 */
export type DossierRequestInput = Omit<
  InvoiceFromDossierInput,
  "number" | "seller" | "sellerFacts"
> & {
  readonly legalEntityId: string;
};

/**
 * Une demande de facture telle que l'application la compose : sans
 * l'application émettrice ni la sorte d'acheteur, que `OrderInvoiceRequests`
 * pose à la porte — une facture de bons est toujours à une société.
 */
export type ApplicationInvoiceRequest = Omit<InvoiceRequest, "issuingApplication" | "buyerKind">;

/**
 * Une demande de facture de l'application : ce que l'émission reçoit, et les
 * bons cités, au même rang que ses pièces citées, que l'application range
 * dans `invoice_order` une fois la pièce émise (`le-bloc-invoicing.md`, § 2.1).
 */
export interface OrderInvoiceRequest {
  readonly invoice: ApplicationInvoiceRequest;
  readonly cited: readonly CitedOrder[];
}

/**
 * **La demande de facture d'un payeur, depuis son dossier calculé**
 * (`le-bloc-invoicing.md`, § 2.1) : les gardes de bons jugées, les lignes
 * au corps v2, la ventilation reprise sans recalcul — ce que
 * {@link invoiceFromDossier} émet, sans numéro ni vendeur.
 *
 * @throws {InvoiceIssuanceBlockedError} une garde de bon refuse.
 */
export async function invoiceRequestFromDossier(
  input: DossierRequestInput,
  readiness: Pick<IssuanceReadiness, "refusalsOf">,
): Promise<OrderInvoiceRequest> {
  if (input.orders.blockers.length > 0) {
    const parties = await readiness.refusalsOf({
      legalEntityId: input.legalEntityId,
      buyer: input.buyer,
      paymentMeans: input.paymentMeans,
      nothingDue: input.nothingDue ?? false,
      prepaid: input.prepayment !== null,
      commitmentRequirement: input.commitmentRequirement ?? null,
      budgetCommitment: input.budgetCommitment ?? null,
      references: input.orders.references.map((order) => order.reference),
    });
    throw blockedBy(parties, input.orders.blockers);
  }
  return requestFromDossier(input);
}

/** La demande, les gardes déjà passées : les lignes au corps v2, la ventilation reprise. */
function requestFromDossier(input: DossierRequestInput): OrderInvoiceRequest {
  const { computed, orders, ...request } = input;
  return {
    invoice: {
      ...request,
      orders: orders.references,
      lines: invoiceDocumentLinesOf(
        mergeInvoiceLines(computed.lines).map(issuedLineOf),
        computed.vat,
      ),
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
 * recomposerait plus le montant de la ligne (`invoice-net-price.ts`). Une
 * ligne REGROUPÉE garde le prix des bons et dit son écart en arrondi
 * (`invoice-line-merging.ts`) : le rattrapage ne joue que sur la ligne d'UN bon dont le HT ne vaut pas
 * prix × quantité — celle d'un particulier, dont le HT se déduit d'une
 * étiquette TTC arrondie. La remise de promotion n'est chiffrée que sur un
 * prix émis égal à celui des bons : brut − remise = net, sans approximation.
 * Les lignes s'écrivent au corps v2 (`invoice-document-lines.ts`).
 * Les dates demandées des lignes du dossier ne passent PAS : la facture porte
 * les dates de livraison réelles des bons (`orders[].receivedOn`), ou rien.
 */
export function invoiceFromDossier(input: InvoiceFromDossierInput): Invoice {
  const { number, seller, sellerFacts } = input;
  const { number: _n, seller: _s, sellerFacts: _f, ...dossier } = input;
  assertSpecimenGuardsPassed(input);
  const { legalEntityId: _entity, ...request } = requestFromDossier({
    ...dossier,
    legalEntityId: seller.legalEntityId,
  }).invoice;
  try {
    return specimenInvoice({
      ...request,
      issuingApplication: LAFOLIECOFFEE_ISSUING_APPLICATION,
      buyerKind: COMPANY_BUYER_KIND,
      number,
      seller,
      sellerFacts,
    });
  } catch (error: unknown) {
    throw translatedRefusal(error);
  }
}

/**
 * Une garde de bon a refusé : les manques des parties d'abord, puis ceux des
 * bons, dans une seule erreur (`le-bloc-invoicing.md`, § 2.1, point 2).
 */
function blockedBy(
  parties: readonly InvoiceRequestRefusal[],
  orders: GuardedOrderReferences["blockers"],
): InvoiceIssuanceBlockedError {
  return new InvoiceIssuanceBlockedError([...parties.map(blockerOfRefusal), ...orders]);
}

/** Le même jugement pour un spécimen, sur les faits du vendeur qu'il porte déjà. */
function assertSpecimenGuardsPassed(input: InvoiceFromDossierInput): void {
  if (input.orders.blockers.length === 0) {
    return;
  }
  const parties = partyRefusals(
    input.sellerFacts,
    input.buyer,
    settlementKindOf(input.paymentMeans, input.nothingDue ?? false, input.prepayment !== null),
    {
      requirement: input.commitmentRequirement ?? null,
      commitment: input.budgetCommitment ?? null,
    },
    input.orders.references.map((order) => order.reference),
  );
  throw blockedBy(parties, input.orders.blockers);
}

function issuedLineOf(line: PrintedInvoiceLine): InvoiceLineInput {
  // Une ligne regroupée garde le prix des bons : son écart est dit en arrondi.
  const unitPriceMillicents =
    line.roundingCents === undefined ? billedUnitPriceMillicents(line) : line.unitPriceMillicents;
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
    ...(line.roundingCents === undefined ? {} : { roundingCents: line.roundingCents }),
  };
}
