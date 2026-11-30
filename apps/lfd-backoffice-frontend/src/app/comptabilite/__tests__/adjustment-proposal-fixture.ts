import type {
  AdjustmentProposalView,
  DeliveredCorrectionActView,
  DeliveredCorrectionPreviewView,
  DeliveredSupplementActView,
  DeliveredSupplementPreviewView,
  ObservedCancellationActView,
  AdjustmentProposalsView,
  ObservedCancellationPreviewView,
  SubstitutionActView,
  SubstitutionSeenView,
  SubstitutionPreviewView,
} from '@lfd/contracts';

/**
 * Une proposition de rattrapage et un aperçu, pour les specs de la validation
 * à deux. Des instants seulement affichés : aucun n'est comparé à l'horloge.
 */

/** 9 h 12 à Paris, le 29 novembre 2026. */
export const PROPOSED_AT = '2026-11-29T08:12:00.000Z';

/** L'annulation constatée que proposent les propositions de ces specs. */
export const OBSERVED_ACT: ObservedCancellationActView = {
  gesture: 'observed_cancellation',
  cause: 'customer_absent',
  keptOrderId: null,
  notifyCustomer: false,
  seen: { regime: 'account', totalCents: 4_250, capturedCents: 0 },
  workshopStage: 'produced',
  goods: 'returned_to_stock',
};

export const proposal = (over: Partial<AdjustmentProposalView> = {}): AdjustmentProposalView => ({
  id: 'prop_1',
  orderId: 'ord_1',
  orderReference: 'CMD-2026-0042',
  act: OBSERVED_ACT,
  reasonCode: 'customer_absent',
  reasonLabel: 'Client absent',
  reason: 'Personne au comptoir de la journée',
  payerName: 'Boulangerie du Port SARL',
  status: 'pending',
  proposedByStaffId: 'st_other',
  proposedByName: 'Camille Martin',
  proposedAt: PROPOSED_AT,
  mine: false,
  executingSince: null,
  decidedByStaffId: null,
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  failureMessage: null,
  adjustmentId: null,
  result: null,
  ...over,
});

export const proposalsPage = (
  proposals: readonly AdjustmentProposalView[],
  over: Partial<AdjustmentProposalsView> = {},
): AdjustmentProposalsView => ({
  proposals,
  total: proposals.length,
  page: 1,
  pageSize: 50,
  ...over,
});

export const closablePreview = (
  over: Partial<Extract<ObservedCancellationPreviewView, { kind: 'closable' }>> = {},
): ObservedCancellationPreviewView => ({
  kind: 'closable',
  seen: { regime: 'account', totalCents: 4_250, capturedCents: 0 },
  refundCents: 0,
  closesCollection: true,
  carriesVoucher: false,
  workshopStage: 'produced',
  packedAt: null,
  goods: 'returned_to_stock',
  ...over,
});

/** Un livré corrigé : 3 croissants sur 5 sont partis. */
export const CORRECTION_ACT: DeliveredCorrectionActView = {
  gesture: 'delivered_correction',
  departing: [
    { sku: 'VIE-001-1', quantity: 3 },
    { sku: 'PAI-002-1', quantity: 2 },
  ],
  seen: { billableBeforeCents: 4_250, billableAfterCents: 2_550 },
};

/** Un complément : deux croissants et 250 g de saumon en plus. */
export const SUPPLEMENT_ACT: DeliveredSupplementActView = {
  gesture: 'supplement',
  lines: [
    { sku: 'VIE-001-1', quantity: 2, saleUnit: 'piece' },
    { sku: 'SAU-001-1', quantity: 250, saleUnit: 'weight' },
  ],
  seen: {
    totalHtCents: 1_250,
    totalCents: 1_319,
    unitPrices: [{ sku: 'VIE-001-1', unitPriceMillicents: 125_000 }],
  },
};

/** Ce que l'aperçu d'un remplacement au prix d'origine a montré. */
export const SUBSTITUTION_SEEN: SubstitutionSeenView = {
  correction: { billableBeforeCents: 4_250, billableAfterCents: 3_800 },
  supplement: { totalHtCents: 427, totalCents: 450, unitPrices: [] },
  ceilingCents: 60,
  pricing: 'as_ordered',
};

/** Un remplacement : 2 baguettes remplacées par 2 pains, ramenés au prix des baguettes. */
export const SUBSTITUTION_ACT: SubstitutionActView = {
  gesture: 'substitution',
  replaced: { sku: 'BAG-001-1', quantity: 2 },
  replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' },
  lines: [
    {
      replaced: { sku: 'BAG-001-1', quantity: 2 },
      replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' },
    },
  ],
  seen: SUBSTITUTION_SEEN,
};

export const correctablePreview = (
  over: Partial<Extract<DeliveredCorrectionPreviewView, { kind: 'correctable' }>> = {},
): DeliveredCorrectionPreviewView => ({
  kind: 'correctable',
  seen: { billableBeforeCents: 4_250, billableAfterCents: 2_550 },
  noteNumber: 'CMD-2026-0042-1',
  lines: [
    {
      sku: 'VIE-001-1',
      productName: 'Croissant',
      saleUnit: 'piece',
      quantityBefore: 5,
      quantityAfter: 3,
      lineTotalBeforeCents: 625,
      lineTotalAfterCents: 375,
    },
  ],
  ...over,
});

/** 9 h 30 à Paris, le 10 novembre 2026 : la passation de l'origine. */
export const ORIGIN_PLACED_AT = '2026-11-10T08:30:00.000Z';

export const possibleSupplement = (
  over: Partial<Extract<DeliveredSupplementPreviewView, { kind: 'possible' }>> = {},
): DeliveredSupplementPreviewView => ({
  kind: 'possible',
  seen: {
    totalHtCents: 250,
    totalCents: 264,
    unitPrices: [{ sku: 'VIE-001-1', unitPriceMillicents: 125_000 }],
  },
  originOrderNumber: 'CMD-2026-0042',
  receivedOn: '2026-11-12',
  pricedAsOf: ORIGIN_PLACED_AT,
  lines: [
    {
      sku: 'VIE-001-1',
      productName: 'Croissant',
      saleUnit: 'piece',
      quantity: 2,
      unitPriceMillicents: 125_000,
      vatRate: 5.5,
      lineTotalCents: 250,
    },
  ],
  discountCents: 0,
  ...over,
});

export const possibleSubstitution = (
  over: Partial<Extract<SubstitutionPreviewView, { kind: 'possible' }>> = {},
): SubstitutionPreviewView => ({
  kind: 'possible',
  seen: SUBSTITUTION_SEEN,
  noteNumber: 'CMD-2026-0042-1',
  correctionLines: [
    {
      sku: 'BAG-001-1',
      productName: 'Baguette',
      saleUnit: 'piece',
      quantityBefore: 4,
      quantityAfter: 2,
      lineTotalBeforeCents: 480,
      lineTotalAfterCents: 240,
    },
  ],
  receivedOn: '2026-11-12',
  pricedAsOf: ORIGIN_PLACED_AT,
  supplementLines: [
    {
      sku: 'PAI-002-1',
      productName: 'Pain de campagne',
      saleUnit: 'piece',
      quantity: 2,
      unitPriceMillicents: 150_000,
      vatRate: 5.5,
      lineTotalCents: 300,
    },
  ],
  discountCents: 60,
  totalAfterCents: 4_250,
  ...over,
});
