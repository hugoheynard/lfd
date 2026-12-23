import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { SEPA_CREDIT_TRANSFER } from "../../../../../invoicing/channels/body/index.js";
import { realisticInput } from "./facturx-sample-input.js";
import type { FacturXSample } from "./facturx-samples.js";

/** Une semaine de payeur ; comparée aux seules livraisons ci-dessous. */
export const SAMPLE_PERIOD = { start: "2026-09-21", end: "2026-09-27" } as const;

/**
 * Les factures qui figent la période de leur payeur (BG-14) : l'une rattrape un
 * bon livré avant elle, l'autre n'a qu'un bon et garde aussi sa date de livraison
 * (BT-72).
 */
export function periodSamples(): readonly FacturXSample[] {
  const periodic = {
    billingPeriod: SAMPLE_PERIOD,
    paymentMeans: { code: SEPA_CREDIT_TRANSFER },
  } as const;
  return [
    {
      name: "periode-et-bon-rattrape",
      invoice: Invoice.issue(
        realisticInput({
          ...periodic,
          id: "inv_period",
          orders: [
            { reference: "ORD-001", receivedOn: "2026-09-12" },
            { reference: "ORD-002", receivedOn: "2026-09-24" },
          ],
        }),
      ),
    },
    {
      name: "periode-un-seul-bon",
      invoice: Invoice.issue(
        realisticInput({
          ...periodic,
          id: "inv_period_single",
          orders: [{ reference: "ORD-001", receivedOn: "2026-09-24" }],
        }),
      ),
    },
  ];
}
