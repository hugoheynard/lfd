import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import { DeliveredCorrectionAlreadyReplacedError } from "../errors/delivered-correction-errors.js";
import { ensureGesturesHold } from "../services/departing-gestures.js";

/** L'état complet d'une correction, tel que l'adaptateur l'écrit et le relit. */
export interface DeliveredCorrectionState {
  readonly id: string;
  readonly orderId: string;
  /** Ce qui est vraiment parti, chaque article de la commande une fois. */
  readonly departing: readonly DepartingQuantity[];
  /** Les gestes commerciaux sur ce livré, dans l'ordre de leurs rangs ; vide sans geste. */
  readonly gestures: readonly DepartingGesture[];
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

/**
 * Ce que l'on enregistre : tout sauf le remplacement, que l'agrégat déduit.
 * `gestures` dit l'état voulu en entier : une liste, même vide, remplace ceux
 * de la correction vivante ; absent, ils restent.
 */
export type DeliveredCorrectionRecord = Omit<
  DeliveredCorrectionState,
  "replacesId" | "replacedAt" | "gestures"
> & { readonly gestures?: readonly DepartingGesture[] };

/**
 * **Le livré d'un bon remis, corrigé après coup** (`le-pointage-et-les-rattrapages.md`) — ce qui est vraiment parti, quand personne ne l'a saisi au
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
 *
 * Les gestes commerciaux vivent ici (`le-geste-commercial.md`, § 2.1), et le
 * bon en est l'image : par article, ils ne dépassent jamais le livré, au plus
 * cinq, jamais deux fois le même (`ensureGesturesHold`). Une correction qui ne
 * les dit pas les GARDE : corriger une quantité n'efface pas ce qu'on a
 * consenti au client.
 */
export class DeliveredCorrection {
  private constructor(private state: DeliveredCorrectionState) {}

  /**
   * La correction neuve ; `live`, s'il y en a une, est marquée remplacée à
   * l'instant de celle-ci.
   *
   * @throws {DeliveredCorrectionAlreadyReplacedError} `live` ne vit plus.
   * @throws {DepartingGestureInvalidError} un geste mal formé, ou dit deux fois.
   * @throws {DeliveredBelowGesturesError} le livré ne couvre plus les gestes d'un article.
   */
  static record(
    record: DeliveredCorrectionRecord,
    live: DeliveredCorrection | null,
  ): DeliveredCorrection {
    const gestures = record.gestures ?? live?.gestures ?? [];
    ensureGesturesHold(record.orderId, record.departing, gestures);
    live?.replaceAt(record.recordedAt);
    return new DeliveredCorrection({
      ...record,
      // La part offerte avec la quantité : sans elle, le bon réaligné facturerait un cadeau.
      departing: record.departing.map(({ sku, quantity, offered }) => ({
        sku,
        quantity,
        ...(offered === undefined ? {} : { offered }),
      })),
      gestures: [...gestures]
        .sort((left, right) => left.rank - right.rank)
        .map((gesture) => ({ ...gesture })),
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

  get gestures(): readonly DepartingGesture[] {
    return this.state.gestures;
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
