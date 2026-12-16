import {
  PackingListEmptyError,
  PackingListUnresolvedError,
} from "../errors/packing-list-errors.js";
import type { Allocation, MatchedRow } from "../services/match-packing-list.js";
import type { PackingListFormat } from "../value-objects/packing-list-format.js";

/** Un carton annoncé : son numéro chez le fournisseur, et ses pièces par article de commande. */
export interface AnnouncedCarton {
  readonly number: string;
  readonly contents: readonly { readonly orderItemId: string; readonly pieces: number }[];
}

export interface PackingListSnapshot {
  readonly id: string;
  readonly shipmentId: string;
  readonly supplierId: string;
  readonly fileName: string;
  /** La clé du fichier d'origine au stockage. */
  readonly storageKey: string;
  readonly importedAt: Date;
  readonly cartons: readonly AnnouncedCarton[];
}

export interface PackingListImport {
  readonly id: string;
  readonly shipmentId: string;
  readonly supplierId: string;
  readonly fileName: string;
  readonly importedAt: Date;
  readonly rows: readonly MatchedRow[];
  /** Le format du fichier d'origine, gardé tel quel. */
  readonly format: PackingListFormat;
}

/**
 * **La liste de colisage confirmée** (`plan-stock.md`, § 4.4 bis) : ce que le
 * fournisseur annonce, carton par carton. Elle ne change plus ; une liste
 * corrigée est un autre import, qui remplace celle-ci dans le conteneur.
 */
export class PackingList {
  private constructor(
    private readonly state: PackingListSnapshot,
    /** Les pièces par article de commande, tous cartons confondus : les lignes du conteneur. */
    readonly contents: readonly Allocation[],
  ) {}

  /**
   * @throws {PackingListUnresolvedError} une ligne ne se rattache pas encore.
   * @throws {PackingListEmptyError} toutes les lignes sont écartées.
   */
  static confirm(input: PackingListImport): PackingList {
    const { rows, format, ...identity } = input;
    const unresolved = rows.filter((row) => row.outcome === "problem");
    if (unresolved.length > 0) {
      throw new PackingListUnresolvedError(unresolved.map(({ row }) => row.line));
    }
    const matched = rows.filter((row) => row.outcome === "matched");
    if (matched.length === 0) {
      throw new PackingListEmptyError();
    }
    return new PackingList(
      {
        ...identity,
        storageKey: `folie-shop/packing-lists/${input.id}.${format}`,
        cartons: cartonsOf(matched),
      },
      summed(matched.flatMap((row) => row.allocations)),
    );
  }

  get id(): string {
    return this.state.id;
  }

  get storageKey(): string {
    return this.state.storageKey;
  }

  get pieces(): number {
    return this.contents.reduce((sum, { pieces }) => sum + pieces, 0);
  }

  toPersistence(): PackingListSnapshot {
    return this.state;
  }
}

/** Les cartons dans l'ordre du fichier ; un carton de plusieurs lignes les réunit. */
function cartonsOf(rows: readonly MatchedRow[]): readonly AnnouncedCarton[] {
  const byNumber = new Map<string, Allocation[]>();
  for (const { carton, allocations } of rows) {
    byNumber.set(carton, [...(byNumber.get(carton) ?? []), ...allocations]);
  }
  return [...byNumber].map(([number, allocations]) => ({
    number,
    contents: summed(allocations).map(({ item, pieces }) => ({
      orderItemId: item.orderItemId,
      pieces,
    })),
  }));
}

function summed(allocations: readonly Allocation[]): readonly Allocation[] {
  const byItem = new Map<string, Allocation>();
  for (const { item, pieces } of allocations) {
    const before = byItem.get(item.orderItemId)?.pieces ?? 0;
    byItem.set(item.orderItemId, { item, pieces: before + pieces });
  }
  return [...byItem.values()];
}
