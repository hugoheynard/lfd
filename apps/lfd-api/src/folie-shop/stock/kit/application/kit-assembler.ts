import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { requireLocation } from "../../location/application/location-support.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockDocumentNumbering } from "../../numbering/domain/ports/stock-document-numbering.js";
import { stockDocumentReference } from "../../numbering/domain/stock-document-reference.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { FreeStock } from "../../write-off/application/write-off-support.js";
import { KitOrder, type KitOperation, type KitOrderInput } from "../domain/entities/kit-order.js";
import { KitRecipeNotFoundError } from "../domain/errors/kit-errors.js";
import { KIT_FACTS, KIT_ORDER_SOURCE_TYPE, KIT_ORDER_SUBJECT } from "../domain/kit-facts.js";
import { KitOrderRepository } from "../domain/ports/kit-order.repository.js";
import { KitRecipeRepository } from "../domain/ports/kit-recipe.repository.js";
import { kitPosting } from "../domain/services/kit-posting.js";

export interface KitOrderPayload {
  readonly recipeId: string;
  readonly locationId: string;
  readonly binId: string;
  /** Combien de kits. */
  readonly quantity: number;
}

const FACT_OF = {
  assemble: KIT_FACTS.assembled,
  disassemble: KIT_FACTS.disassembled,
} as const satisfies Readonly<Record<KitOperation, string>>;

/**
 * **Écrit un assemblage, ou son inverse** (`plan-stock.md`, § 7.5). Hors des
 * handlers : les deux gestes ne diffèrent que par le sens, que l'agrégat porte.
 *
 * Toutes les valeurs se verrouillent ensemble, kit compris, dans l'ordre des
 * SKU — l'ordre de toute écriture au stock — et avant qu'on en lise une : ce
 * qui entre vaut alors exactement ce que le registre fera sortir. Les pièces
 * promises, ou déjà dans un carton, ne se consomment pas.
 */
@Injectable()
export class KitAssembler {
  constructor(
    private readonly recipes: KitRecipeRepository,
    private readonly orders: KitOrderRepository,
    private readonly locations: StockLocationRepository,
    private readonly numbering: StockDocumentNumbering,
    private readonly values: StockValues,
    private readonly stock: FreeStock,
    private readonly postings: StockPostings,
    private readonly journal: Journal,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /**
   * À appeler dans une unité de travail ; rend l'identifiant du document.
   *
   * @throws {StockShortageError} une pièce manque, est promise, ou est dans un carton.
   */
  async write(
    payload: KitOrderPayload,
    by: string,
    build: (input: KitOrderInput) => KitOrder,
  ): Promise<string> {
    const recipe = await this.recipes.load(payload.recipeId);
    if (recipe === null) {
      throw new KitRecipeNotFoundError(payload.recipeId);
    }
    const location = await requireLocation(this.locations, payload.locationId);
    const at = this.clock.now();
    const { binId, quantity } = payload;
    const draft = { id: this.ids.next(), recipe, location, binId, quantity, by, at };
    // Refuse un geste mal formé avant de rien verrouiller ni numéroter.
    const { leaving, entering } = build({ ...draft, reference: "" });
    const skus = [...leaving, ...entering].map(({ sku }) => sku).sort(compareCodes);
    const values = await this.values.lockMany(skus);
    await this.stock.claim(
      location,
      leaving.map((line) => ({ ...line, binId })),
    );
    const year = Number(instantToLocal(at).day.slice(0, 4));
    const sequence = await this.numbering.next("kit_order", year);
    const order = build({
      ...draft,
      reference: stockDocumentReference("kit_order", year, sequence),
    });
    await this.postings.post(
      { type: KIT_ORDER_SOURCE_TYPE, id: order.id },
      kitPosting(order, values),
    );
    await this.orders.add(order);
    await this.inscribe(order, location);
    return order.id;
  }

  private inscribe(order: KitOrder, location: StockLocation): Promise<void> {
    const { binId } = order.toPersistence();
    return this.journal.append({
      type: FACT_OF[order.operation],
      subjectType: KIT_ORDER_SUBJECT,
      subjectId: order.id,
      payload: {
        subjectLabel: order.reference,
        locationId: location.id,
        location: location.name,
        binId,
        kitSku: order.kitSku,
        kits: order.quantity,
        components: order.lines.map(({ sku, quantity }) => ({ sku, quantity })),
      },
    });
  }
}
