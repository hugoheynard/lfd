import {
  ApprovedProposalsReader,
  type ApprovedProposalRecord,
} from "../../../../accounting/adjustments/domain/ports/approved-proposals.reader.js";
import {
  OrderCorrectionsReader,
  type OrderCorrectionRecord,
} from "../../../../delivery-notes/domain/ports/order-corrections.reader.js";
import {
  GestureSupplementHistoryReader,
  type PastGestureSupplement,
} from "../../domain/ports/gesture-supplement-history.reader.js";
import {
  GestureSupplementsReader,
  type GestureSupplement,
} from "../../domain/ports/gesture-supplements.reader.js";
import {
  OrderSubstitutionsReader,
  type OrderSubstitution,
} from "../../domain/ports/order-substitutions.reader.js";
import {
  OrderSupplementLinksReader,
  type OrderSupplementLinkRecord,
} from "../../domain/ports/order-supplement-links.reader.js";
import { OrderAdjustmentsReading } from "../services/order-adjustments-reading.js";

/**
 * Les doubles des lectures des rattrapages : chaque port joué à la main, en
 * héritant du port abstrait, sur une liste fixée par le test — filtrée comme
 * l'adaptateur la filtre.
 */

export class FixedSupplementLinks extends OrderSupplementLinksReader {
  constructor(private readonly links: readonly OrderSupplementLinkRecord[] = []) {
    super();
  }

  linksOf(orderIds: readonly string[]): Promise<readonly OrderSupplementLinkRecord[]> {
    return Promise.resolve(
      this.links.filter(
        (link) =>
          orderIds.includes(link.supplementOrderId) || orderIds.includes(link.originOrderId),
      ),
    );
  }
}

export class FixedSubstitutions extends OrderSubstitutionsReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly substitutions: readonly OrderSubstitution[] = []) {
    super();
  }

  substitutionsOf(orderIds: readonly string[]): Promise<readonly OrderSubstitution[]> {
    this.asked.push(orderIds);
    return Promise.resolve(
      this.substitutions.filter(
        (one) => orderIds.includes(one.supplementOrderId) || orderIds.includes(one.originOrderId),
      ),
    );
  }
}

export class FixedGestureSupplements extends GestureSupplementsReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly gestures: readonly GestureSupplement[] = []) {
    super();
  }

  onOrigins(originOrderIds: readonly string[]): Promise<readonly GestureSupplement[]> {
    this.asked.push(originOrderIds);
    return Promise.resolve(
      this.gestures.filter((one) => originOrderIds.includes(one.originOrderId)),
    );
  }
}

/** Les mêmes, ramenés compris : ce que la fiche raconte. */
export class FixedGestureHistory extends GestureSupplementHistoryReader {
  constructor(private readonly gestures: readonly PastGestureSupplement[] = []) {
    super();
  }

  historyOf(originOrderIds: readonly string[]): Promise<readonly PastGestureSupplement[]> {
    return Promise.resolve(
      this.gestures.filter((one) => originOrderIds.includes(one.originOrderId)),
    );
  }
}

export class FixedCorrections extends OrderCorrectionsReader {
  constructor(private readonly corrections: readonly OrderCorrectionRecord[] = []) {
    super();
  }

  correctionsOf(orderIds: readonly string[]): Promise<readonly OrderCorrectionRecord[]> {
    return Promise.resolve(this.corrections.filter((one) => orderIds.includes(one.orderId)));
  }
}

export class FixedApprovals extends ApprovedProposalsReader {
  constructor(private readonly approvals: readonly ApprovedProposalRecord[] = []) {
    super();
  }

  approvedOf(proposalIds: readonly string[]): Promise<ReadonlyMap<string, ApprovedProposalRecord>> {
    return Promise.resolve(
      new Map(
        this.approvals
          .filter((one) => proposalIds.includes(one.proposalId))
          .map((one) => [one.proposalId, one]),
      ),
    );
  }
}

/** La lecture composée, sur ses cinq doubles ; vide par défaut. */
export function adjustmentsReading(
  doubles: {
    readonly links?: readonly OrderSupplementLinkRecord[];
    readonly substitutions?: OrderSubstitutionsReader;
    readonly corrections?: readonly OrderCorrectionRecord[];
    readonly approvals?: readonly ApprovedProposalRecord[];
    readonly gestures?: readonly PastGestureSupplement[];
  } = {},
): OrderAdjustmentsReading {
  return new OrderAdjustmentsReading(
    new FixedSupplementLinks(doubles.links),
    doubles.substitutions ?? new FixedSubstitutions(),
    new FixedCorrections(doubles.corrections),
    new FixedApprovals(doubles.approvals),
    new FixedGestureHistory(doubles.gestures),
  );
}

const RECORDED_AT = new Date("2026-11-30T10:00:00.000Z");

/** Un lien de complément : `supp` complète `origin`, d'un article en plus par défaut. */
export function supplementLink(
  overrides: Partial<OrderSupplementLinkRecord> = {},
): OrderSupplementLinkRecord {
  return {
    supplementOrderId: "supp",
    supplementOrderNumber: "ORD-101",
    originOrderId: "origin",
    originOrderNumber: "ORD-48",
    originReceivedOn: "2026-11-28",
    gesture: "supplement",
    reason: "Article en plus non saisi — deux de plus",
    recordedAt: RECORDED_AT,
    recordedByStaffId: "staff_author",
    proposalId: "prop_1",
    ...overrides,
  };
}

/** La proposition validée `proposalId` : proposée par l'auteur, validée par un second. */
export function approvedProposal(
  overrides: Partial<ApprovedProposalRecord> = {},
): ApprovedProposalRecord {
  return {
    proposalId: "prop_1",
    proposedByStaffId: "staff_author",
    proposedAt: new Date("2026-11-30T09:00:00.000Z"),
    approvedByStaffId: "staff_approver",
    approvedAt: RECORDED_AT,
    pricing: null,
    ...overrides,
  };
}

/** Une correction du livré de `origin`, vivante par défaut. */
export function correctionRecord(
  overrides: Partial<OrderCorrectionRecord> = {},
): OrderCorrectionRecord {
  return {
    orderId: "origin",
    reason: "Article remplacé non saisi",
    recordedAt: RECORDED_AT,
    recordedByStaffId: "staff_author",
    proposalId: "prop_1",
    current: true,
    departing: [],
    ...overrides,
  };
}
