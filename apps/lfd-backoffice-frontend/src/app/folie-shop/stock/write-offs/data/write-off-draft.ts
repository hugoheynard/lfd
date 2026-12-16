import { computed, type Signal, signal } from '@angular/core';
import type { FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName, namedSku, skuFrom } from '../../data/article-name';
import { type BinChoice, binByCode } from '../../data/stock-places';
import type { ScanVerdict } from '../../scan/data/scan-verdict';

/** Des pièces perdues d'un article, à une adresse. */
export interface LostLine {
  readonly sku: string;
  readonly bin: BinChoice;
  readonly quantity: number;
}

export function lostKey({ sku, bin }: Omit<LostLine, 'quantity'>): string {
  return `${bin.id}/${sku}`;
}

/**
 * **La perte en cours de saisie** (`plan-stock.md`, § 5.8) : une adresse, puis
 * ses pièces, au scan ou à la main. Le serveur n'a pas de brouillon de perte :
 * la liste ne vit qu'ici.
 *
 * Au scan, une adresse et une **référence** se reconnaissent ici. Un code-barres
 * de fabricant se cherche au serveur : la page s'en charge.
 */
export class WriteOffDraft {
  readonly binId = signal<string | null>(null);
  private readonly list = signal<readonly LostLine[]>([]);
  private readonly answer = signal<ScanVerdict | null>(null);

  readonly lines = this.list.asReadonly();
  readonly verdict = this.answer.asReadonly();
  readonly bin = computed(() => this.bins().find(({ id }) => id === this.binId()) ?? null);
  readonly pieces = computed(() => this.list().reduce((sum, { quantity }) => sum + quantity, 0));

  /** Ce qui reste à cette adresse, une fois ôté ce qui est déjà dans la liste. */
  readonly skuOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const bin = this.bin();
    return bin === null
      ? []
      : this.stock()
          .map(({ sku, article }) => ({ sku, article, left: this.leftAt(sku, bin) }))
          .filter(({ left }) => left > 0)
          .map(({ sku, article, left }) => ({
            value: sku,
            label: `${namedSku(sku, article)} — ${piecesLabel(left)}`,
          }))
          .sort((a, b) => a.value.localeCompare(b.value, 'fr'));
  });

  constructor(
    private readonly bins: Signal<readonly BinChoice[]>,
    private readonly stock: Signal<readonly FolieShopStockWithBinsView[]>,
  ) {}

  /** @returns `false` si ce code n'est ni une adresse ni une référence : il reste à chercher. */
  scan(code: string): boolean {
    const bin = binByCode(this.bins(), code);
    if (bin !== null) {
      this.binId.set(bin.id);
      this.accept(`Adresse ${bin.code}. Scannez les pièces perdues.`);
      return true;
    }
    const sku = skuFrom(code);
    if (sku === null) {
      return false;
    }
    this.put(sku, 1);
    return true;
  }

  nameOf(sku: string): string {
    return articleName(this.stock().find((row) => row.sku === sku)?.article ?? null);
  }

  /**
   * @param bin où les pièces étaient au moment de la lecture : l'adresse a pu
   * changer pendant qu'un code se cherchait.
   * @returns `true` si les pièces sont dans la liste.
   */
  put(sku: string, quantity: number, bin: BinChoice | null = this.bin()): boolean {
    if (bin === null) {
      this.refuse('Donnez d’abord l’adresse où ces pièces étaient rangées.');
      return false;
    }
    const left = this.leftAt(sku, bin);
    if (left < quantity) {
      this.refuse(
        left <= 0
          ? `Plus de ${sku} en ${bin.code}, d’après le stock. Si l’étagère dit autre chose, ouvrez un inventaire.`
          : `Il ne reste que ${piecesLabel(left)} de ${sku} en ${bin.code}, d’après le stock.`,
      );
      return false;
    }
    const key = lostKey({ sku, bin });
    this.list.update((lines) =>
      lines.some((line) => lostKey(line) === key)
        ? lines.map((line) =>
            lostKey(line) === key ? { ...line, quantity: line.quantity + quantity } : line,
          )
        : [...lines, { sku, bin, quantity }],
    );
    this.accept(`${sku} : ${piecesLabel(quantity)} en ${bin.code}.`);
    return true;
  }

  remove(line: LostLine): void {
    this.list.update((lines) => lines.filter((other) => lostKey(other) !== lostKey(line)));
  }

  /** Un autre emplacement a d'autres adresses, et d'autres pièces. */
  startOver(): void {
    this.list.set([]);
    this.answer.set(null);
    this.binId.set(null);
  }

  refuse(message: string): void {
    this.answer.set({ tone: 'refused', message });
  }

  private leftAt(sku: string, bin: BinChoice): number {
    const held =
      this.stock()
        .find((row) => row.sku === sku)
        ?.bins.find(({ binId }) => binId === bin.id)?.quantity ?? 0;
    const listed = this.list().find((line) => lostKey(line) === lostKey({ sku, bin }));
    return held - (listed?.quantity ?? 0);
  }

  private accept(message: string): void {
    this.answer.set({ tone: 'accepted', message });
  }
}
