import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { requireLocation } from "../../location/application/location-support.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { StockShortageError } from "../domain/errors/ledger-errors.js";
import { CostVariances } from "../domain/ports/cost-variances.js";
import { StockItems } from "../domain/ports/stock-items.js";
import { StockLedger } from "../domain/ports/stock-ledger.js";
import { StockValues } from "../domain/ports/stock-values.js";
import { assertPlacements } from "../domain/services/stock-placement.js";
import { StockPosting } from "../domain/services/stock-posting.js";
import type { StockPostingLine, StockPostingSource } from "../domain/stock-posting-line.js";

export class PostStockMovementsCommand {
  constructor(
    readonly source: StockPostingSource,
    readonly lines: readonly StockPostingLine[],
  ) {}
}

/**
 * **Écrit au stock** : le registre, les soldes par adresse et par
 * emplacement, la valeur des articles et les écarts de coût, dans une seule
 * transaction (`plan-stock.md`, § 5.3, § 9.2 et § 9.3).
 *
 * C'est la porte unique de toute écriture au stock : réception, transfert,
 * inventaire, vente, retour l'appelleront avec leurs lignes, et aucune ne
 * touchera un solde autrement. Aucune route ne l'expose : un mouvement naît
 * d'un geste nommé, jamais d'une saisie libre.
 *
 * L'ordre compte. La valeur de chaque article est verrouillée d'abord, dans
 * l'ordre des SKU : c'est elle qui range l'une derrière l'autre deux
 * écritures sur le même article, la première entrée d'un article neuf
 * comprise. Les lignes se valorisent ensuite dans ce même ordre, puis le
 * registre et les soldes s'écrivent — une sortie au-delà du physique y est
 * refusée par la ligne du solde, et toute l'écriture est annulée.
 *
 * Un kit virtuel n'a ni pièce ni valeur : le refus se lit APRÈS le verrou, que
 * prend aussi la déclaration de sa recette. Aucune pièce n'entre donc sous un
 * SKU qui devient virtuel au même moment.
 *
 * @throws {VirtualKitNotStockedError} une ligne vise un kit virtuel.
 * @throws {StockShortageError} une sortie au-delà du libre d'une adresse ou d'un emplacement.
 *
 * @sans-journal le registre des mouvements EST la trace du stock : daté,
 * signé, jamais réécrit (§ 1, règle 2).
 */
@CommandHandler(PostStockMovementsCommand)
export class PostStockMovementsHandler implements ICommandHandler<PostStockMovementsCommand, void> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly items: StockItems,
    private readonly values: StockValues,
    private readonly ledger: StockLedger,
    private readonly variances: CostVariances,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly kits: VirtualKitsReader,
  ) {}

  async execute(command: PostStockMovementsCommand): Promise<void> {
    const posting = StockPosting.of(command.lines);
    await this.uow.run(async () => {
      const locations = await this.loadLocations(posting.locationIds);
      assertPlacements(posting.lines, locations);
      const values = await this.values.lockMany(posting.itemRefs);
      await refuseVirtualKits(this.kits, piecesOf(posting), "moved");
      const created = posting.newItems(
        await this.items.loadMany(posting.itemRefs),
        this.clock.now(),
      );
      const { movements, variances } = posting.settle(values, () => this.ids.next());
      await this.items.add(created);
      const now = this.clock.now();
      const shortage = await this.ledger.record(command.source, movements, now);
      if (shortage !== null) {
        const location = locations.get(shortage.locationId);
        throw new StockShortageError(
          shortage.itemRef,
          location?.name ?? shortage.locationId,
          shortage.available,
          binCodeOf(locations, shortage.binId),
        );
      }
      await this.values.save([...values.values()]);
      if (variances.length > 0) {
        await this.variances.add(command.source, variances, now);
      }
    });
  }

  /** Les emplacements de l'écriture et les entrepôts qui hébergent ses en-lignes. */
  private async loadLocations(ids: readonly string[]): Promise<ReadonlyMap<string, StockLocation>> {
    const loaded = new Map<string, StockLocation>();
    for (const id of ids) {
      const location = await requireLocation(this.locations, id);
      loaded.set(id, location);
      if (location.hostedInId !== null && !loaded.has(location.hostedInId)) {
        loaded.set(location.hostedInId, await requireLocation(this.locations, location.hostedInId));
      }
    }
    return loaded;
  }
}

/** Les articles dont des pièces bougent ; un coût connu après coup n'en bouge aucune. */
function piecesOf({ lines }: StockPosting): readonly string[] {
  return [
    ...new Set(lines.filter(({ kind }) => kind !== "revaluation").map(({ itemRef }) => itemRef)),
  ];
}

/** Le code d'une adresse, cherché aussi chez l'entrepôt hôte d'un en-ligne. */
function binCodeOf(
  locations: ReadonlyMap<string, StockLocation>,
  binId: string | undefined,
): string | undefined {
  const bins = [...locations.values()].flatMap((location) => location.bins);
  return bins.find((bin) => bin.id === binId)?.code;
}
