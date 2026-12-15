import { Injectable } from "@nestjs/common";

import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import { OrderFrozenAdjustmentsReader } from "../../../orders/domain/ports/order-frozen-adjustments.reader.js";
import {
  ShortfallDecisionReader,
  type DecidedDeparture,
} from "../../../orders/domain/ports/shortfall-decision.reader.js";
import { DeliveredCorrectionsReader } from "../../domain/ports/delivered-corrections.reader.js";

/** Une commande porte à la fois une décision de départ et un livré corrigé : l'un des deux a été écrit à tort. */
export class DepartureSourcesConflictError extends TechnicalError {
  constructor(orderIds: readonly string[]) {
    super(
      "delivery_notes.departure.both_sources",
      `La commande ${orderIds.join(", ")} porte une décision de départ incomplet ET un livré corrigé : ` +
        "son bon de livraison n'a pas été réécrit. Signalez-le à l'équipe technique avec ce numéro.",
    );
  }
}

/**
 * **Ce qui est parti, pour les trois écrivains du bon** — le suivi, le
 * réconciliateur et la prévision (`le-pointage-et-les-rattrapages.md`) :
 * la décision de départ du rang 1, OU le livré corrigé après la remise, sous
 * la même forme. Une seule entrée : un écrivain qui n'y passerait pas
 * réécrirait un bon corrigé sur la commande entière.
 *
 * Le livré corrigé porte ses quantités et ses gestes commerciaux, à leurs
 * prix figés : sans eux, une réécriture rendrait au client le plein tarif. Ses règles d'argent se
 * relisent sur la commande, comme celles d'une décision. Les lectures sont
 * séquentielles : appelées sous une unité de travail, elles partagent le
 * client de la transaction.
 */
@Injectable()
export class DepartureSources {
  constructor(
    private readonly decisions: ShortfallDecisionReader,
    private readonly corrections: DeliveredCorrectionsReader,
    private readonly adjustments: OrderFrozenAdjustmentsReader,
  ) {}

  /** @throws {DepartureSourcesConflictError} une commande porte les deux. */
  async of(orderIds: readonly string[]): Promise<ReadonlyMap<string, DecidedDeparture>> {
    const decided = await this.decisions.decidedFor(orderIds);
    const corrected = await this.corrections.liveDepartingFor(orderIds);
    if (corrected.size === 0) {
      return decided;
    }
    const both = [...corrected.keys()].filter((orderId) => decided.has(orderId));
    if (both.length > 0) {
      throw new DepartureSourcesConflictError(both);
    }
    const adjustments = await this.adjustments.adjustmentsFor([...corrected.keys()]);
    const sources = new Map(decided);
    for (const [orderId, { departing, gestures }] of corrected) {
      const frozen = adjustments.get(orderId);
      if (frozen !== undefined) {
        sources.set(orderId, {
          departing,
          adjustments: frozen,
          ...(gestures.length === 0 ? {} : { gestures }),
        });
      }
    }
    return sources;
  }
}
