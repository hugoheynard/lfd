import type {
  AdjustmentProposalView,
  ObservedCancellationActView,
  AdjustmentProposalsView,
  ObservedCancellationPreviewView,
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
