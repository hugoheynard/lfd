import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { DeliveredCorrectionAlreadyReplacedError } from "../errors/delivered-correction-errors.js";

/** L'état complet d'une correction, tel que l'adaptateur l'écrit et le relit. */
export interface DeliveredCorrectionState {
  readonly id: string;
  readonly orderId: string;
  /** Ce qui est vraiment parti, chaque article de la commande une fois. */
  readonly departing: readonly DepartingQuantity[];
  readonly reasonCode: string;
  /** Le motif en toutes lettres. */
  readonly reason: string;
  /** L'auteur de la proposition validée. */
  readonly recordedByStaffId: string;
  readonly recordedAt: Date;
  readonly proposalId: string;
  /** La correction qu'elle remplace, `null` pour la première. */
  readonly replacesId: string | null;
  /** `null` tant qu'elle vaut. */
  readonly replacedAt: Date | null;
}

/** Ce que l'on enregistre : tout sauf le remplacement, que l'agrégat déduit. */
export type DeliveredCorrectionRecord = Omit<DeliveredCorrectionState, "replacesId" | "replacedAt">;

/**
 * **Le livré d'un bon remis, corrigé après coup** (`plan-pointage-avant-facture.md`,
 * §§ 33 et 34) — ce qui est vraiment parti, quand personne ne l'a saisi au
 * départ. Elle produit la même forme qu'une décision de départ (les quantités
 * qui sont parties), et les écrivains du bon l'appliquent sans le savoir ;
 * mais elle n'en est pas une : aucun signal du colisage, aucun reste à livrer.
 *
 * Une seule vit par commande. La refaire en écrit une neuve qui nomme
 * l'ancienne, et l'ancienne ne reçoit que l'instant de son remplacement :
 * on ne défait pas, on remplace — tant que rien n'est engagé, ce que le
 * guichet juge avant.
 *
 * Les quantités ont été jugées contre la commande avant d'arriver ici
 * (`deliveredQuantitiesOf`).
 */
export class DeliveredCorrection {
  private constructor(private state: DeliveredCorrectionState) {}

  /**
   * La correction neuve ; `live`, s'il y en a une, est marquée remplacée à
   * l'instant de celle-ci.
   *
   * @throws {DeliveredCorrectionAlreadyReplacedError} `live` ne vit plus.
   */
  static record(
    record: DeliveredCorrectionRecord,
    live: DeliveredCorrection | null,
  ): DeliveredCorrection {
    live?.replaceAt(record.recordedAt);
    return new DeliveredCorrection({
      ...record,
      departing: record.departing.map(({ sku, quantity }) => ({ sku, quantity })),
      replacesId: live?.id ?? null,
      replacedAt: null,
    });
  }

  static rehydrate(state: DeliveredCorrectionState): DeliveredCorrection {
    return new DeliveredCorrection(state);
  }

  get id(): string {
    return this.state.id;
  }

  get departing(): readonly DepartingQuantity[] {
    return this.state.departing;
  }

  get isLive(): boolean {
    return this.state.replacedAt === null;
  }

  toState(): DeliveredCorrectionState {
    return this.state;
  }

  private replaceAt(at: Date): void {
    if (!this.isLive) {
      throw new DeliveredCorrectionAlreadyReplacedError(this.state.orderId);
    }
    this.state = { ...this.state, replacedAt: at };
  }
}
