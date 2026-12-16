import { computed, type Signal, signal } from '@angular/core';
import type { FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { skuFrom } from '../../data/article-name';
import { type BinChoice, binByCode } from '../../data/stock-places';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { type BinMoveLine, leftAt, moveKey, withMove } from './bin-move-lines';

/** D'où, et vers où. */
export interface BinTrip {
  readonly from: BinChoice | null;
  readonly to: BinChoice | null;
}

/**
 * **Le rangement en cours** (`plan-stock.md`, § 5.2) : d'où, vers où, et les
 * pièces déjà dans la liste. Le serveur n'a pas de brouillon de rangement : la
 * liste ne vit qu'ici.
 *
 * Au scan, une adresse et une **référence** se reconnaissent ici. Un code-barres
 * de fabricant se cherche au serveur : la page s'en charge.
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

  readonly trip = computed<BinTrip>(() => ({ from: this.from(), to: this.to() }));

  constructor(
    private readonly bins: Signal<readonly BinChoice[]>,
    private readonly stock: Signal<readonly FolieShopStockWithBinsView[]>,
  ) {}

  /**
   * Une adresse se pose au départ, puis à l'arrivée ; une référence est une pièce.
   *
   * @returns `false` si ce code n'est ni l'une ni l'autre : il reste à chercher.
   */
  scan(code: string): boolean {
    const bin = binByCode(this.bins(), code);
    if (bin !== null) {
      this.placeAt(bin);
      return true;
    }
    const sku = skuFrom(code);
    if (sku === null) {
      return false;
    }
    this.put(sku, 1);
    return true;
  }

  private placeAt(bin: BinChoice): void {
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

  /**
   * @param trip les adresses au moment de la lecture : elles ont pu changer
   * pendant qu'un code se cherchait.
   * @returns `true` si les pièces sont dans la liste.
   */
  put(sku: string, quantity: number, trip: BinTrip = this.trip()): boolean {
    const { from, to } = trip;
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
    const article = this.stock().find((row) => row.sku === sku)?.article;
    this.list.update((lines) => withMove(lines, { sku, article, from, to, quantity }));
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
