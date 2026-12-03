import type { InvoiceVatBreakdown, InvoiceVatCategory, InvoiceVatPart } from "@lfd/money";

import type { Prisma } from "../../../platform/database/client/client.js";
import type { InvoiceBuyer, InvoiceSeller } from "../domain/entities/invoice.types.js";

/*
 * Les parties et la ventilation d'une pièce, **écrites champ à champ**.
 *
 * Prisma refuse une interface `readonly` comme valeur JSON, et un cast l'aurait
 * fait taire sans rien garantir. Recopier ici rend visible ce qui part en
 * base : une propriété ajoutée au domaine n'entre pas dans une pièce figée
 * sans qu'on l'ait décidé. L'arrêté de facturation de l'application écrit les
 * mêmes formes avec ses propres fonctions : une pièce ne dépend pas de lui.
 */

export function sellerJson(seller: InvoiceSeller): Prisma.InputJsonValue {
  return {
    legalEntityId: seller.legalEntityId,
    name: seller.name,
    legalForm: seller.legalForm,
    siren: seller.siren,
    vatNumber: seller.vatNumber,
    rcs: seller.rcs,
    shareCapitalCents: seller.shareCapitalCents,
    addressLines: [...seller.addressLines],
    ics: seller.ics,
    creditorIban: seller.creditorIban,
    creditorBic: seller.creditorBic,
  };
}

export function buyerJson(buyer: InvoiceBuyer): Prisma.InputJsonValue {
  return {
    companyId: buyer.companyId,
    name: buyer.name,
    legalForm: buyer.legalForm,
    siret: buyer.siret,
    siren: buyer.siren,
    vatNumber: buyer.vatNumber,
    billingAddressLines: [...buyer.billingAddressLines],
  };
}

/**
 * La ventilation par taux, champ à champ (colonne `vat_breakdown`) : relue
 * par `vatBreakdownSchema`.
 */
export function vatBreakdownJson(vat: InvoiceVatBreakdown): Prisma.InputJsonValue {
  return {
    categories: vat.categories.map(categoryJson),
    goodsHtCents: vat.goodsHtCents,
    allowancesCents: vat.allowancesCents,
    chargesCents: vat.chargesCents,
    taxableBaseCents: vat.taxableBaseCents,
    vatCents: vat.vatCents,
    totalCents: vat.totalCents,
  };
}

function categoryJson(category: InvoiceVatCategory): Prisma.InputJsonValue {
  return {
    rate: category.rate,
    goodsHtCents: category.goodsHtCents,
    allowances: category.allowances.map(partJson),
    charges: category.charges.map(partJson),
    taxableBaseCents: category.taxableBaseCents,
    vatCents: category.vatCents,
  };
}

function partJson(part: InvoiceVatPart): Prisma.InputJsonValue {
  // Le libellé n'est écrit que s'il existe : une ventilation sans remise de
  // promotion garde, octet pour octet, la forme d'avant M5.
  return {
    key: part.key,
    amountCents: part.amountCents,
    ...(part.label === undefined ? {} : { label: part.label }),
  };
}
