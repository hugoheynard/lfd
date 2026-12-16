import { computed, type Signal, signal } from '@angular/core';
import type { FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName, skuFrom } from '../../data/article-name';
import { isPieceCount } from '../../data/stock-pieces';
import type { ScanVerdict } from '../../scan/data/scan-verdict';

/** Le plus d'articles par lot (`LINES_MAX` du serveur, vérifié le 2026-12-15). */
export const SALES_LINES_MAX = 1000;

export interface SoldLine {
  readonly sku: string;
  readonly quantity: number;
}

/** Une vente saisie, face à ce que le stock de la boutique connaît. */
export interface SoldRow extends SoldLine {
  /** Le nom de l'article, quand la boutique en a au stock ; sinon un tiret. */
  readonly name: string;
  /** `null` : le stock ne s'est pas chargé, on n'en dit rien. */
  readonly onHand: number | null;
  /** Un kit virtuel : `onHand` est ce que ses composants permettent. */
  readonly computed: boolean;
  /** Les pièces qui ouvriront un écart. */
  readonly beyond: number;
}

/**
 * **Les ventes en cours de saisie** (`plan-stock.md`, § 8). Une vente a déjà eu
 * lieu : ce qui dépasse le stock se garde et s'annonce comme un écart, il ne se
 * refuse pas. La liste ne vit qu'ici jusqu'au geste.
 *
 * Seule une **référence** se reconnaît ici. Un code-barres de fabricant se
 * cherche au serveur : la page s'en charge.
 */
export class SalesDraft {
  private readonly list = signal<readonly SoldLine[]>([]);
  private readonly answer = signal<ScanVerdict | null>(null);

  readonly lines = this.list.asReadonly();
  readonly verdict = this.answer.asReadonly();
  readonly pieces = computed(() => this.list().reduce((sum, { quantity }) => sum + quantity, 0));
  readonly rows = computed<readonly SoldRow[]>(() => {
    const stock = this.stock();
    const held = new Map(stock?.map((row) => [row.sku, row]));
    return this.list().map((line) => {
      const row = held.get(line.sku);
      const computed = row?.computed ?? false;
      const pieces = computed ? row?.available : row?.onHand;
      const onHand = stock === null ? null : (pieces ?? 0);
      const beyond = onHand === null ? 0 : Math.max(line.quantity - Math.max(onHand, 0), 0);
      const name = row === undefined ? '—' : articleName(row.article);
      return { ...line, name, onHand, computed, beyond };
    });
  });
  readonly beyond = computed(() => this.rows().reduce((sum, { beyond }) => sum + beyond, 0));

  /** @param stock celui de la boutique ; `null` : pas chargé. */
  constructor(private readonly stock: Signal<readonly FolieShopStockWithBinsView[] | null>) {}

  /** @returns `false` si ce code n'est pas une référence : il reste à chercher. */
  scan(code: string): boolean {
    const sku = skuFrom(code);
    if (sku === null) {
      return false;
    }
    this.add([{ sku, quantity: 1 }]);
    return true;
  }

  /** Ajoute à ce qui est déjà dans la liste : un article n'a qu'une ligne. */
  add(added: readonly SoldLine[]): void {
    const sold = new Map(this.list().map(({ sku, quantity }) => [sku, quantity]));
    for (const { sku, quantity } of added) {
      sold.set(sku, (sold.get(sku) ?? 0) + quantity);
    }
    this.list.set([...sold].map(([sku, quantity]) => ({ sku, quantity })));
    const [only] = added;
    this.answer.set(
      only === undefined
        ? null
        : {
            tone: 'accepted',
            message:
              added.length === 1
                ? `${only.sku} : ${piecesLabel(sold.get(only.sku) ?? 0)} en tout.`
                : `${String(added.length)} articles ajoutés à la liste.`,
          },
    );
  }

  remove(sku: string): void {
    this.list.update((lines) => lines.filter((line) => line.sku !== sku));
  }

  refuse(message: string): void {
    this.answer.set({ tone: 'refused', message });
  }

  /** Ce qui empêche d'enregistrer la liste elle-même. */
  readonly blocker = computed<string | null>(() => {
    const lines = this.list();
    if (lines.length === 0) {
      return 'Ajoutez au moins une vente.';
    }
    if (lines.length > SALES_LINES_MAX) {
      return `${String(SALES_LINES_MAX)} articles au plus par saisie : enregistrez le reste comme un complément.`;
    }
    const wrong = lines.find(({ quantity }) => !isPieceCount(quantity));
    return wrong === undefined ? null : `La quantité de ${wrong.sku} est trop grande.`;
  });
}
