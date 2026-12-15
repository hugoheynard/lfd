import {
  NOT_RECEIVED,
  SHIPMENT_STATUS_WORDS,
  type ShipmentStatus,
} from "../../../shipment/domain/entities/shipment.js";
import { reversalReason } from "../../../shared/domain/reversal-reason.js";
import {
  CostAlreadyReversedError,
  CostNotLateError,
  InvalidCostInvoiceReferenceError,
  InvalidLandedCostAmountError,
  LandedCostNotFoundError,
  LandedCostsClosedError,
  LateCostBeforeReceiptError,
  TooManyLandedCostsError,
} from "../errors/landed-cost-errors.js";

/** La nature d'un frais (`plan-stock.md`, § 4.5) : des valeurs écrites. */
export const LANDED_COST_KINDS = [
  "freight",
  "customs_duty",
  "forwarding",
  "insurance",
  "other",
] as const;
export type LandedCostKind = (typeof LANDED_COST_KINDS)[number];

/** Comment le frais se répartira à la réception : à la valeur, ou au nombre de pièces. */
export const LANDED_COST_ALLOCATIONS = ["value", "pieces"] as const;
export type LandedCostAllocation = (typeof LANDED_COST_ALLOCATIONS)[number];

/** Un million d'euros : la somme des frais d'un conteneur reste un entier sûr. */
export const LANDED_COST_MAX_CENTS = 100_000_000;
const COSTS_MAX = 50;
const INVOICE_REFERENCE_MAX_LENGTH = 64;

export interface LandedCost {
  readonly id: string;
  readonly kind: LandedCostKind;
  /** Ce qui a été réellement payé, en centimes d'euro. */
  readonly amountCents: number;
  readonly invoiceReference: string | null;
  readonly allocation: LandedCostAllocation;
  readonly addedAt: Date;
  /** L'instant du retrait ; `null` : le frais compte. */
  readonly withdrawnAt: Date | null;
  /** Connu après la réception : il a revalorisé le stock. */
  readonly late: boolean;
  /** Sa contre-passation, une seule ; `null` : le frais compte. Seulement pour un frais tardif. */
  readonly reversal: CostReversal | null;
}

export interface CostReversal {
  readonly at: Date;
  readonly reason: string;
}

export type LandedCostInput = Omit<LandedCost, "withdrawnAt" | "late" | "reversal">;

export interface LandedCostsSnapshot {
  readonly shipmentId: string;
  readonly shipmentReference: string;
  readonly shipmentStatus: ShipmentStatus;
  readonly costs: readonly LandedCost[];
}

/**
 * **Les frais d'approche d'un conteneur** (`plan-stock.md`, § 4.5) : ce qui
 * s'ajoute au prix fournisseur. À part du conteneur parce que le montant est
 * sous le droit de la valeur : aucune lecture des achats ne les charge.
 *
 * Un frais retiré reste écrit, avec l'instant de son retrait : le journal ne
 * porte aucun montant, lui seul dit ce qui avait été saisi. Un frais saisi
 * avant la réception se répartit avec elle ; un frais connu après elle est un
 * autre geste ({@link LandedCosts.addLate}), qui revalorise aussitôt le stock :
 * il ne se retire plus, il se contre-passe ({@link LandedCosts.reverseLate}).
 */
export class LandedCosts {
  private constructor(private state: LandedCostsSnapshot) {}

  static rehydrate(snapshot: LandedCostsSnapshot): LandedCosts {
    return new LandedCosts(snapshot);
  }

  get shipmentId(): string {
    return this.state.shipmentId;
  }

  get shipmentReference(): string {
    return this.state.shipmentReference;
  }

  /**
   * @throws {LandedCostsClosedError} le conteneur est réceptionné, annulé ou perdu.
   * @throws {InvalidLandedCostAmountError | InvalidCostInvoiceReferenceError | TooManyLandedCostsError}
   */
  add(input: LandedCostInput): LandedCost {
    this.assertOpen();
    return this.append(input, false);
  }

  /**
   * Un frais connu après la réception : la facture du transitaire arrive trois
   * semaines plus tard (§ 4.5).
   *
   * @throws {LateCostBeforeReceiptError} le conteneur n'est pas réceptionné.
   * @throws {InvalidLandedCostAmountError | InvalidCostInvoiceReferenceError | TooManyLandedCostsError}
   */
  addLate(input: LandedCostInput): LandedCost {
    const status = this.state.shipmentStatus;
    if (status !== "received") {
      throw new LateCostBeforeReceiptError(this.shipmentReference, SHIPMENT_STATUS_WORDS[status]);
    }
    return this.append(input, true);
  }

  private append(input: LandedCostInput, late: boolean): LandedCost {
    if (this.counted.length >= COSTS_MAX) {
      throw new TooManyLandedCostsError(this.shipmentReference, COSTS_MAX);
    }
    const cost: LandedCost = {
      ...input,
      amountCents: paidAmount(input.amountCents),
      invoiceReference: invoiceReference(input.invoiceReference),
      withdrawnAt: null,
      late,
      reversal: null,
    };
    this.state = { ...this.state, costs: [...this.state.costs, cost] };
    return cost;
  }

  /**
   * @returns le frais retiré, ou `null` s'il l'était déjà.
   * @throws {LandedCostNotFoundError | LandedCostsClosedError}
   */
  withdraw(costId: string, at: Date): LandedCost | null {
    const cost = this.state.costs.find((candidate) => candidate.id === costId);
    if (cost === undefined) {
      throw new LandedCostNotFoundError(this.shipmentReference);
    }
    if (cost.withdrawnAt !== null) {
      return null;
    }
    this.assertOpen();
    const costs = this.state.costs.map((candidate) =>
      candidate.id === costId ? { ...candidate, withdrawnAt: at } : candidate,
    );
    this.state = { ...this.state, costs };
    return cost;
  }

  /**
   * Contre-passe un frais tardif saisi par erreur : il reste écrit, et ne
   * compte plus.
   *
   * @throws {LandedCostNotFoundError | CostNotLateError | CostAlreadyReversedError}
   * @throws {InvalidReversalReasonError}
   */
  reverseLate(costId: string, input: { readonly reason: string; readonly at: Date }): LandedCost {
    const cost = this.state.costs.find((candidate) => candidate.id === costId);
    if (cost === undefined) {
      throw new LandedCostNotFoundError(this.shipmentReference);
    }
    if (!cost.late) {
      throw new CostNotLateError(this.shipmentReference);
    }
    if (cost.reversal !== null) {
      throw new CostAlreadyReversedError(this.shipmentReference);
    }
    const reversed = { ...cost, reversal: { at: input.at, reason: reversalReason(input.reason) } };
    const costs = this.state.costs.map((other) => (other === cost ? reversed : other));
    this.state = { ...this.state, costs };
    return reversed;
  }

  toPersistence(): LandedCostsSnapshot {
    return this.state;
  }

  private get counted(): readonly LandedCost[] {
    return this.state.costs.filter((cost) => cost.withdrawnAt === null && cost.reversal === null);
  }

  private assertOpen(): void {
    const status = this.state.shipmentStatus;
    if (!NOT_RECEIVED.includes(status)) {
      throw new LandedCostsClosedError(this.shipmentReference, SHIPMENT_STATUS_WORDS[status]);
    }
  }
}

function paidAmount(cents: number): number {
  if (!Number.isInteger(cents) || cents < 1 || cents > LANDED_COST_MAX_CENTS) {
    throw new InvalidLandedCostAmountError(cents, LANDED_COST_MAX_CENTS);
  }
  return cents;
}

function invoiceReference(value: string | null): string | null {
  const reference = value?.trim() ?? "";
  if (reference.length > INVOICE_REFERENCE_MAX_LENGTH) {
    throw new InvalidCostInvoiceReferenceError(INVOICE_REFERENCE_MAX_LENGTH);
  }
  return reference.length === 0 ? null : reference;
}
