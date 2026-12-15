import { computed, type Signal, signal } from '@angular/core';
import type { FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { type BinChoice, binByCode } from '../../data/stock-places';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { type BinMoveLine, leftAt, moveKey, withMove } from './bin-move-lines';

/**
 * **Le rangement en cours** (`plan-stock.md`, § 5.2) : d'où, vers où, et les
 * pièces déjà dans la liste. Le serveur n'a pas de brouillon de rangement : la
 * liste ne vit qu'ici.
 *
 * Au scan, une adresse et une **référence** se reconnaissent. Un code-barres de
 * fabricant, non : aucune route ne dit de quel article il est (vérifié le
 * 2026-12-15).
 */
export class BinMoveDraft {
  readonly fromId = signal<string | null>(null);
  readonly toId = signal<string | null>(null);
  private readonly list = signal<readonly BinMoveLine[]>([]);
  private readonly answer = signal<ScanVerdict | null>(null);

  readonly lines = this.list.asReadonly();
  readonly verdict = this.answer.asReadonly();
  readonly from = computed(() => this.bins().find(({ id }) => id === this.fromId()) ?? null);
  readonly to = computed(() => this.bins().find(({ id }) => id === this.toId()) ?? null);

  constructor(
    private readonly bins: Signal<readonly BinChoice[]>,
    private readonly stock: Signal<readonly FolieShopStockWithBinsView[]>,
  ) {}

  /** Une adresse se pose au départ, puis à l'arrivée ; tout autre code est une pièce. */
  scan(code: string): void {
    const bin = binByCode(this.bins(), code);
    if (bin === null) {
      const known = this.stock().find(({ sku }) => sku === code.trim().toUpperCase());
      if (known === undefined) {
        this.refuse(
          `${code} ne se reconnaît pas ici. Scannez l’étiquette de référence, ou choisissez l’article dans la liste.`,
        );
      } else {
        this.put(known.sku, 1);
      }
      return;
    }
    const from = this.from();
    if (from === null) {
      this.fromId.set(bin.id);
      this.accept(
        this.to() === null
          ? `Départ : ${bin.code}. Scannez l’adresse d’arrivée.`
          : `Départ : ${bin.code}. Scannez les pièces.`,
      );
    } else if (bin.id === from.id) {
      this.refuse(`${bin.code} est déjà l’adresse de départ. Scannez l’adresse d’arrivée.`);
    } else {
      this.toId.set(bin.id);
      this.accept(`Arrivée : ${bin.code}. Scannez les pièces.`);
    }
  }

  /** @returns `true` si les pièces sont dans la liste. */
  put(sku: string, quantity: number): boolean {
    const [from, to] = [this.from(), this.to()];
    if (from === null || to === null || from.id === to.id) {
      this.refuse('Donnez d’abord deux adresses différentes : le départ, puis l’arrivée.');
      return false;
    }
    const left = leftAt(this.stock(), this.list(), sku, from.id);
    if (left < quantity) {
      this.refuse(
        left <= 0
          ? `Plus de ${sku} à prendre en ${from.code}, d’après le stock.`
          : `Il ne reste que ${piecesLabel(left)} de ${sku} en ${from.code}, d’après le stock.`,
      );
      return false;
    }
    this.list.update((lines) => withMove(lines, { sku, from, to, quantity }));
    this.accept(`${sku} : ${piecesLabel(quantity)} de ${from.code} vers ${to.code}.`);
    return true;
  }

  remove(line: BinMoveLine): void {
    this.list.update((lines) => lines.filter((other) => moveKey(other) !== moveKey(line)));
  }

  /** La liste est rangée : les adresses restent, on continue souvent au même endroit. */
  emptyList(): void {
    this.list.set([]);
    this.answer.set(null);
  }

  /** Un autre emplacement a d'autres adresses. */
  startOver(): void {
    this.emptyList();
    this.fromId.set(null);
    this.toId.set(null);
  }

  refuse(message: string): void {
    this.answer.set({ tone: 'refused', message });
  }

  private accept(message: string): void {
    this.answer.set({ tone: 'accepted', message });
  }
}
