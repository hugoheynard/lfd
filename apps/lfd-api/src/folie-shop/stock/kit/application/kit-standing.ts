import { Injectable } from "@nestjs/common";

import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { IncomingStockReader } from "../../channels/incoming-stock.reader.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import type { KitComponent, KitMode, KitStanding } from "../domain/entities/kit-recipe.js";
import { KitHoldingsReader } from "../domain/ports/kit-holdings.reader.js";
import { KitRecipeReader } from "../domain/ports/kit-recipe.reader.js";

/**
 * **Ce qu'il faut savoir pour déclarer une recette**, lu dans la transaction du
 * geste. Pour un kit virtuel, la valeur de l'article se verrouille d'abord :
 * toute écriture au stock la prend aussi, donc aucune pièce n'entre entre la
 * lecture du stock et l'écriture de la recette.
 */
@Injectable()
export class KitStandings {
  constructor(
    private readonly recipes: KitRecipeReader,
    private readonly catalogue: SellableVariantsReader,
    private readonly holdings: KitHoldingsReader,
    private readonly incoming: IncomingStockReader,
    private readonly values: StockValues,
  ) {}

  /** À appeler sous le verrou des recettes, dans une unité de travail. */
  async of(
    kitSku: string,
    mode: KitMode,
    components: readonly KitComponent[],
  ): Promise<KitStanding> {
    const skus = components.map(({ sku }) => sku);
    const [known, kits, parents] = await Promise.all([
      this.catalogue.sellabilityOf([kitSku, ...skus]),
      this.recipes.list({ status: "active", kitSkus: [kitSku, ...skus] }),
      this.recipes.list({ status: "active", componentSkus: [kitSku] }),
    ]);
    return {
      known: new Set(known.keys()),
      hasActiveRecipe: kits.some((recipe) => recipe.kitSku === kitSku),
      kitsAmongComponents: kits.map((recipe) => recipe.kitSku).filter((sku) => sku !== kitSku),
      componentOf: parents.map((recipe) => recipe.kitSku),
      holdings: mode === "virtual" ? await this.holdingsOf(kitSku) : [],
    };
  }

  /** Ce qui retient l'article au stock, en mots : le refus les lit tels quels. */
  private async holdingsOf(sku: string): Promise<readonly string[]> {
    await this.values.lockMany([sku]);
    const { pieces, replenishedAt, discrepanciesAt, preorderedAt } = await this.holdings.of(sku);
    const coming = (await this.incoming.incomingOf([sku])).get(sku) ?? [];
    return [
      ...pieces.map(({ locationName, onHand, reserved }) => {
        const promised = reserved === 0 ? "" : `, dont ${String(reserved)} réservées`;
        return `${String(onHand)} pièces à « ${locationName} »${promised}`;
      }),
      ...coming.map(
        ({ pieces: count, source }) => `${String(count)} à venir (${source.reference})`,
      ),
      ...replenishedAt.map((name) => `un seuil de réassort à « ${name} »`),
      ...discrepanciesAt.map((name) => `un écart de vente à inventorier à « ${name} »`),
      ...(preorderedAt ?? []).map((name) => `une précommande ouverte à « ${name} »`),
    ];
  }
}
