import {
  amountDueCents,
  roundingCentsOf,
} from "../../../invoice/domain/entities/invoice-prepayment.js";
import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";
import { centsAmount, textElement } from "./facturx-format.js";

/** ISO 4217 — la devise de BT-110, la seule que nous facturons. */
const CURRENCY = "EUR";

/**
 * BG-22 — BT-106 Σ lignes, BT-108 frais, BT-107 remises, BT-109 HT, BT-110
 * TVA, BT-114 arrondi (écrit seulement quand il n'est pas nul), BT-112 TTC,
 * BT-113 déjà payé (facture carte, E5a), BT-115 à payer = TTC + arrondi −
 * déjà payé (BR-CO-16).
 */
export function monetarySummation(state: InvoiceHead): string {
  const { vat, prepayment } = state;
  const rounding = roundingCentsOf(state);
  return [
    "<ram:SpecifiedTradeSettlementHeaderMonetarySummation>",
    textElement("ram:LineTotalAmount", centsAmount(vat.goodsHtCents)),
    textElement("ram:ChargeTotalAmount", centsAmount(vat.chargesCents)),
    textElement("ram:AllowanceTotalAmount", centsAmount(vat.allowancesCents)),
    textElement("ram:TaxBasisTotalAmount", centsAmount(vat.taxableBaseCents)),
    textElement("ram:TaxTotalAmount", centsAmount(vat.vatCents), ` currencyID="${CURRENCY}"`),
    rounding === 0 ? "" : textElement("ram:RoundingAmount", centsAmount(rounding)),
    textElement("ram:GrandTotalAmount", centsAmount(vat.totalCents)),
    prepayment === null
      ? ""
      : textElement("ram:TotalPrepaidAmount", centsAmount(prepayment.amountCents)),
    textElement("ram:DuePayableAmount", centsAmount(amountDueCents(state))),
    "</ram:SpecifiedTradeSettlementHeaderMonetarySummation>",
  ].join("");
}
