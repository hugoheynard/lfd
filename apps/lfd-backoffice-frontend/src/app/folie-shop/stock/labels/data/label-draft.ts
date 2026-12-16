import { computed, signal } from '@angular/core';
import type {
  FolieShopArticlePrintLabelView,
  FolieShopReceiptView,
} from '@lfd/backoffice-contracts';

import { namedSku } from '../../data/article-name';
import type { ScanVerdict } from '../../scan/data/scan-verdict';

/** Le plus d'étiquettes d'un coup : une quarantaine de grandes planches, que le navigateur dessine sans peiner. */
export const LABELS_MAX = 1000;

export interface LabelLine {
  readonly label: FolieShopArticlePrintLabelView;
  /** `null` : le champ est vide. */
  readonly quantity: number | null;
}

/**
 * **Les étiquettes à imprimer** (`plan-stock.md`, § 6) : des articles, et combien
 * de chacun. Relire un article en ajoute une. La liste ne vit qu'ici : rien
 * n'est enregistré.
 */
export class LabelDraft {
  private readonly list = signal<readonly LabelLine[]>([]);
  private readonly answer = signal<ScanVerdict | null>(null);

  readonly lines = this.list.asReadonly();
  readonly verdict = this.answer.asReadonly();
  readonly total = computed(() =>
    this.list().reduce((sum, { quantity }) => sum + (quantity ?? 0), 0),
  );

  /** Ce qui retient l'impression, dans les mots de l'écran. */
  readonly blockers = computed<readonly string[]>(() => {
    const lines = this.list();
    const wrong = lines.find(({ quantity }) => !isLabelCount(quantity));
    const unknown = lines.filter(({ label }) => label.article === null);
    return [
      ...(lines.length === 0 ? ['Ajoutez au moins un article.'] : []),
      ...(wrong === undefined
        ? []
        : [`Écrivez combien d’étiquettes il faut pour ${wrong.label.sku}.`]),
      ...unknown.map(({ label }) => `Le catalogue ne connaît pas ${label.sku} : retirez-le.`),
      ...(this.total() > LABELS_MAX
        ? [
            `${String(this.total())} étiquettes : imprimez-les en plusieurs fois, ${String(LABELS_MAX)} au plus à chaque fois.`,
          ]
        : []),
    ];
  });

  /** Une étiquette de plus pour cet article. */
  add(label: FolieShopArticlePrintLabelView): void {
    const known = this.list().find((line) => line.label.sku === label.sku);
    const quantity = (known?.quantity ?? 0) + 1;
    this.list.update((lines) =>
      known === undefined
        ? [...lines, { label, quantity }]
        : lines.map((line) => (line === known ? { ...line, quantity } : line)),
    );
    this.answer.set({
      tone: 'accepted',
      message: `${namedSku(label.sku, label.article)} : ${labelsLabel(quantity)}.`,
    });
  }

  /** Remplace la liste. */
  fill(lines: readonly LabelLine[]): void {
    this.list.set(lines);
    this.answer.set(null);
  }

  setQuantity(sku: string, quantity: number | null): void {
    this.list.update((lines) =>
      lines.map((line) => (line.label.sku === sku ? { ...line, quantity } : line)),
    );
  }

  remove(sku: string): void {
    this.list.update((lines) => lines.filter(({ label }) => label.sku !== sku));
  }

  refuse(message: string): void {
    this.answer.set({ tone: 'refused', message });
  }
}

/** « 1 étiquette », « 12 étiquettes ». */
export function labelsLabel(count: number): string {
  return `${String(count)} ${count > 1 ? 'étiquettes' : 'étiquette'}`;
}

/** Les pièces bonnes d'une réception, par article ; les abîmées partent en quarantaine, sans étiquette. */
export function goodPieces({
  lines,
  unexpected,
}: FolieShopReceiptView): ReadonlyMap<string, number> {
  const pieces = new Map<string, number>();
  for (const { sku, good } of [...lines, ...unexpected]) {
    if (good > 0) {
      pieces.set(sku, (pieces.get(sku) ?? 0) + good);
    }
  }
  return pieces;
}

function isLabelCount(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 1;
}
