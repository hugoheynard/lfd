import type { BillingAddressPayload } from "@lfd/contracts";
import { millicentsFromCents } from "@lfd/money";

import type { BasketCeiling, ReplayedFrom } from "../../services/basket-pricing-context.js";
import type { OrderLineInput } from "../../value-objects/order-line.js";
import type { SupplementDraftInput, SupplementOrigin } from "../order-supplement.js";
import { basketOf } from "./priced-input.fixture.js";

/**
 * **Une origine et un panier de complément**, pour les specs du plafond d'un
 * remplacement (`le-pointage-et-les-rattrapages.md`). Une commande pro,
 * livrée, au port offert (franco à 0). La journée de l'origine n'est comparée
 * qu'à elle-même : rien ici ne lit d'horloge.
 */

const ADDRESS: BillingAddressPayload = {
  label: "",
  ligne1: "2 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

export const SUPPLEMENT_ORIGIN: SupplementOrigin = {
  companyId: "co_site",
  billedCompanyId: "co_site",
  principal: null,
  placedByUserId: "usr_buyer",
  buyerKind: "registered",
  promotionBuyerKind: "registered",
  fulfillment: {
    method: "delivery",
    deliveryZoneId: "zone_1",
    deliveryAddress: ADDRESS,
    deliveryAddressId: "addr_1",
    pickupAddress: null,
  },
  agreed: {
    window: { value: null, source: "default" },
    contact: { value: null, source: "default" },
    signatureRequired: { value: false, source: "default" },
  },
  requestedDeliveryDate: new Date("2026-11-20T00:00:00.000Z"),
  salesTerms: { document: "salesTermsPro", revision: 3, fileId: "file_cgv" },
  budgetCommitment: null,
  externalOrderNumber: null,
};

/** Un pain de campagne à 2,00 € HT la pièce, TVA 5,5 %. */
export function bread(quantity: number, unitCents = 200, vatRate = 5.5): OrderLineInput {
  return {
    sku: "PAI-CAMPAGNE",
    productName: "Pain de campagne",
    unitPriceMillicents: millicentsFromCents(unitCents),
    vatRate,
    saleUnit: "piece",
    quantity,
  };
}

/** Le panier du complément : la route de l'origine, au franco à 0, et ses verdicts. */
export function supplementDraft(
  lines: readonly OrderLineInput[],
  options: {
    readonly ceiling?: BasketCeiling | null;
    readonly replayed?: ReplayedFrom | null;
  } = {},
): SupplementDraftInput {
  return {
    placedByStaffId: "staff_constat",
    pricing: {
      context: basketOf(
        {
          ...SUPPLEMENT_ORIGIN,
          placedByStaffId: "staff_constat",
          note: "",
          catalogVersionId: null,
          voucher: null,
          locale: null,
        },
        {
          lines,
          deliveryFee: { mode: "amount", cents: 1_200 },
          freeDeliveryThresholdCents: 0,
          replayed: options.replayed ?? null,
        },
      ),
      handoverAt: null,
      verdicts: { lateFee: null, ceiling: options.ceiling ?? null },
    },
  };
}
