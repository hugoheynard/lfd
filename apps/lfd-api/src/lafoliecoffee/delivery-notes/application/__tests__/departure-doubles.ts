import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { OrderBasketDiscountsReader } from "../../../orders/domain/ports/order-basket-discounts.reader.js";
import { OrderFrozenAdjustmentsReader } from "../../../orders/domain/ports/order-frozen-adjustments.reader.js";
import type {
  FrozenOrderAdjustments,
  ShortfallDecisionReader,
} from "../../../orders/domain/ports/shortfall-decision.reader.js";
import type { FrozenBasketDiscount } from "../../../orders/domain/services/frozen-basket-discounts.js";
import { DeliveredCorrectionsReader } from "../../domain/ports/delivered-corrections.reader.js";
import { DeliveryNoteDiscountPartsReader } from "../../domain/ports/delivery-note-discount-parts.reader.js";
import { DeliveryNoteDiscountWriter } from "../../domain/ports/delivery-note-discount.writer.js";
import type { DeliveryNoteDiscountPart } from "../../domain/services/delivery-note-discount-parts.js";
import type { NoteDiscountPartView } from "../../domain/services/delivery-note-sheet.js";
import { DeliveryNoteDepartureRecorder } from "../services/delivery-note-departure-recorder.js";
import { DepartureSources } from "../services/departure-sources.js";

/** Les remises figées d'une commande, par identifiant ; vide si on n'en dit rien. */
export class FixedBasketDiscounts extends OrderBasketDiscountsReader {
  constructor(
    private readonly byOrder: ReadonlyMap<string, readonly FrozenBasketDiscount[]> = new Map(),
  ) {
    super();
  }

  discountsOf(orderId: string): Promise<readonly FrozenBasketDiscount[]> {
    return Promise.resolve(this.byOrder.get(orderId) ?? []);
  }
}

/** Les parts écrites, par bon — l'unicité `(note_id, order_discount_id)` de la base comprise. */
export class RecordingNoteDiscounts extends DeliveryNoteDiscountWriter {
  readonly byNote = new Map<string, DeliveryNoteDiscountPart[]>();

  record(noteId: string, parts: readonly DeliveryNoteDiscountPart[]): Promise<void> {
    const kept = this.byNote.get(noteId) ?? [];
    for (const part of parts) {
      if (!kept.some((one) => one.orderDiscountId === part.orderDiscountId)) {
        kept.push(part);
      }
    }
    if (kept.length > 0) {
      this.byNote.set(noteId, kept);
    }
    return Promise.resolve();
  }

  replaceForNote(noteId: string, parts: readonly DeliveryNoteDiscountPart[]): Promise<void> {
    this.byNote.delete(noteId);
    return this.record(noteId, parts);
  }
}

/** Aucune commande n'a de livré corrigé : les écrivains du bon ne lisent que la décision. */
export class NoDeliveredCorrections extends DeliveredCorrectionsReader {
  readonly live = new Map<string, readonly DepartingQuantity[]>();

  liveDepartingFor(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DepartingQuantity[]>> {
    return Promise.resolve(new Map([...this.live].filter(([id]) => orderIds.includes(id))));
  }
}

/** Les règles d'argent figées des commandes, posées par le test. */
export class FixedFrozenAdjustments extends OrderFrozenAdjustmentsReader {
  readonly byOrder = new Map<string, FrozenOrderAdjustments>();

  adjustmentsFor(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, FrozenOrderAdjustments>> {
    return Promise.resolve(new Map([...this.byOrder].filter(([id]) => orderIds.includes(id))));
  }
}

/** L'entrée des écrivains du bon sur ces doubles : la décision seule par défaut. */
export function departureSourcesOf(
  decisions: ShortfallDecisionReader,
  corrections: DeliveredCorrectionsReader = new NoDeliveredCorrections(),
  adjustments: OrderFrozenAdjustmentsReader = new FixedFrozenAdjustments(),
): DepartureSources {
  return new DepartureSources(decisions, corrections, adjustments);
}

/** Un enregistreur de départ sur ces doubles. */
export function departureRecorderOf(
  discounts: OrderBasketDiscountsReader = new FixedBasketDiscounts(),
  writer: DeliveryNoteDiscountWriter = new RecordingNoteDiscounts(),
): DeliveryNoteDepartureRecorder {
  return new DeliveryNoteDepartureRecorder(discounts, writer);
}

/** Les parts par remise des bons, par identifiant de bon ; aucune si on n'en dit rien. */
export class FixedNoteDiscountParts extends DeliveryNoteDiscountPartsReader {
  constructor(
    private readonly byNote: ReadonlyMap<string, readonly NoteDiscountPartView[]> = new Map(),
  ) {
    super();
  }

  partsOf(
    noteIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly NoteDiscountPartView[]>> {
    return Promise.resolve(
      new Map([...this.byNote].filter(([noteId]) => noteIds.includes(noteId))),
    );
  }
}
