import type {
  ManualInvoiceCalculationView,
  ManualInvoiceDetailView,
} from '@lfd/backoffice-contracts';

/** Les données d'exemple des specs de la facture libre : des vues telles que le serveur les sert. */

export const CALCULATION: ManualInvoiceCalculationView = {
  lines: [
    {
      label: 'Brioche',
      itemReference: 'PF-BRI',
      heading: 'Buffet',
      unitCode: 'H87',
      quantityThousandths: 2000,
      unitPriceMillicents: 350_000,
      grossUnitPriceMillicents: null,
      vatRate: 5.5,
      amountCents: 700,
      lineAllowanceCents: null,
      allowanceReasons: ['Remise du groupe Buffet'],
    },
  ],
  adjustments: [
    {
      isCharge: false,
      key: 'document_discount',
      reason: 'Remise sur la facture (5 %)',
      amountCents: 35,
    },
    { isCharge: true, key: 'delivery', reason: 'Livraison', amountCents: 1000 },
  ],
  categories: [{ rate: 5.5, goodsHtCents: 700, taxableBaseCents: 1665, vatCents: 92 }],
  goodsHtCents: 700,
  allowancesCents: 35,
  chargesCents: 1000,
  taxableBaseCents: 1665,
  vatCents: 92,
  totalCents: 1757,
};

export function detail(over: Partial<ManualInvoiceDetailView> = {}): ManualInvoiceDetailView {
  return {
    id: 'inv1',
    number: 'FA-LFC-2026-0042',
    legalEntity: { id: 'le1', name: 'La Folie Coffee SAS' },
    issuedOn: '2026-12-12',
    dueOn: '2027-01-11',
    buyerId: 'ob1',
    buyerName: 'Jeanne Martin',
    buyerKind: 'one_off_person',
    activity: { id: 'act', name: 'BTOB - ventes PF' },
    totalHtCents: 1665,
    totalTtcCents: 1757,
    nothingDue: false,
    creditNotes: [],
    remainingCreditableCents: 1757,
    deliveryPeriod: { start: '2026-12-10', end: '2026-12-11' },
    calculation: CALCULATION,
    notice: { state: 'held', sentAt: null, recipients: ['jeanne@martin.test'] },
    ...over,
  };
}
