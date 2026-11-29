import type { HandoverQueueEntryView } from '@lfd/contracts';

/** Une ligne de la fiche, telle que la préparation en boutique la lit. */
export interface ShelfLineSource {
  readonly sku: string;
}

/** Où en est un produit pris en vitrine. */
export interface ShelfLineMark {
  readonly prepared: boolean;
  readonly label: string;
}

/**
 * **La préparation en boutique d'une commande prise en vitrine** — l'étape
 * unique qui remplace le four et le bac (plan
 * `documentation/commandes/passation/plan-retrait-du-jour-sur-stock.md`, § 3.4).
 */
export interface ShelfPreparation {
  readonly done: number;
  readonly total: number;
  readonly complete: boolean;
  readonly label: string;
  /** Par SKU : la coche de chaque produit. */
  readonly lines: ReadonlyMap<string, ShelfLineMark>;
}

/** Ce qu'une coche d'office dit, à qui ne voit pas la couleur. */
const PREPARED_AT_PLACEMENT = 'Vitrine : préparé d’office à la saisie';
const AWAITING = 'Vitrine : à préparer';

/**
 * **Chaque produit, préparé ou non** — d'office à la saisie aujourd'hui
 * (Hugo, 2026-11-29 : « all green pour le moment ») : le serveur rend la
 * commande prête dès qu'elle est passée (`counterReadyAtOf`), et chaque
 * produit l'est avec elle. Le jour où la boutique cochera chaque produit, le
 * serveur dira la coche de chaque ligne et cette fonction la lira ; l'écran,
 * lui, a déjà sa forme.
 *
 * `null` pour une commande fabriquée : son sac se suit au four et au bac.
 */
export function shelfPreparationOf(
  entry: HandoverQueueEntryView | null,
  lines: readonly ShelfLineSource[],
): ShelfPreparation | null {
  if (entry?.fromShelf !== true) {
    return null;
  }
  const prepared = entry.readyAt !== null;
  const marks = new Map<string, ShelfLineMark>(
    lines.map((line) => [
      line.sku,
      { prepared, label: prepared ? PREPARED_AT_PLACEMENT : AWAITING },
    ]),
  );
  const total = lines.length;
  const done = prepared ? total : 0;
  return {
    done,
    total,
    complete: done === total,
    label: prepared
      ? 'Vitrine · tout est préparé, d’office à la saisie'
      : `Vitrine · ${String(done)} / ${String(total)} produits préparés`,
    lines: marks,
  };
}
