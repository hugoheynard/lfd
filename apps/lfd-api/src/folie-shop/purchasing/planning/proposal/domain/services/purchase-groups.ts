import type { PackOffer } from "../ports/sourcing.reader.js";
import type { ArticleSource, KnownSupplier, KnownWarehouse } from "./article-source.js";
import { roundToPacks, type RoundedPack } from "./pack-rounding.js";

/** D'où vient le besoin d'un article permanent. */
export interface PermanentBasis {
  readonly kind: "permanent";
  readonly piecesPerWeek: number;
  readonly observedWeeks: number;
  /** `null` : pas de fournisseur connu, le délai n'est pas compté. */
  readonly leadDays: number | null;
  readonly coverageWeeks: number;
  /** 1 : pas encore d'historique d'un an. */
  readonly seasonality: number;
  /** Ce qui se vendrait d'ici la fin de la couverture. */
  readonly demand: number;
  readonly available: number;
  readonly incoming: number;
  readonly drafted: number;
}

/** D'où vient le besoin d'un article de saison. */
export interface SeasonBasis {
  readonly kind: "season";
  readonly planned: number;
  readonly sold: number;
  readonly available: number;
  readonly incoming: number;
  readonly drafted: number;
}

export interface PurchaseNeed {
  readonly sku: string;
  /** En pièces, positif. */
  readonly need: number;
  readonly basis: PermanentBasis | SeasonBasis;
  readonly source: ArticleSource;
}

/** Un article d'une commande proposée. */
export interface ProposedOrderLine {
  readonly sku: string;
  /** Zéro : il vient seulement avec un assortiment. */
  readonly need: number;
  readonly orderedPieces: number;
  /** Ce que les cartons ajoutent au besoin. */
  readonly roundingPieces: number;
  readonly basis: PurchaseNeed["basis"] | null;
}

/** Une commande proposée : un fournisseur, un entrepôt. `null` : à choisir. */
export interface ProposedOrder {
  readonly supplier: KnownSupplier | null;
  readonly warehouse: KnownWarehouse | null;
  readonly packs: readonly RoundedPack[];
  readonly loose: readonly { readonly sku: string; readonly pieces: number }[];
  readonly lines: readonly ProposedOrderLine[];
}

/**
 * **Regroupe les besoins en commandes** (`plan-stock.md`, § 10.3), une par
 * fournisseur et par entrepôt, ramenées à ses cartons. Ce qui n'a pas de
 * fournisseur connu reste à la pièce, dans un groupe à part, à la fin.
 *
 * @param packs les cartons commandables, tous fournisseurs confondus.
 */
export function purchaseGroups(
  needs: readonly PurchaseNeed[],
  packs: readonly PackOffer[],
): readonly ProposedOrder[] {
  const groups = new Map<string, PurchaseNeed[]>();
  for (const need of needs) {
    const key = `${need.source.supplier?.id ?? ""}\u0000${need.source.warehouse?.id ?? ""}`;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [need]);
    } else {
      group.push(need);
    }
  }
  return [...groups.values()].map((group) => orderOf(group, packs)).sort(bySupplier);
}

function orderOf(group: readonly PurchaseNeed[], packs: readonly PackOffer[]): ProposedOrder {
  const { supplier, warehouse } = group[0]?.source ?? { supplier: null, warehouse: null };
  const bySku = new Map(group.map((need) => [need.sku, need]));
  const rounded = roundToPacks(
    new Map(group.map(({ sku, need }) => [sku, need])),
    packs.filter(({ supplierId }) => supplierId === supplier?.id),
  );
  const lines = [...rounded.ordered].map(([sku, orderedPieces]): ProposedOrderLine => {
    const asked = bySku.get(sku);
    const need = asked?.need ?? 0;
    const basis = asked?.basis ?? null;
    return { sku, need, orderedPieces, roundingPieces: orderedPieces - need, basis };
  });
  return {
    ...{ supplier, warehouse, packs: rounded.packs, loose: rounded.loose },
    lines: lines.sort((a, b) => (a.sku < b.sku ? -1 : 1)),
  };
}

function bySupplier(a: ProposedOrder, b: ProposedOrder): number {
  return (
    Number(a.supplier === null) - Number(b.supplier === null) ||
    (a.supplier?.name ?? "").localeCompare(b.supplier?.name ?? "", "fr") ||
    Number(a.warehouse === null) - Number(b.warehouse === null) ||
    (a.warehouse?.name ?? "").localeCompare(b.warehouse?.name ?? "", "fr")
  );
}
