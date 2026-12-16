import { computed, signal } from '@angular/core';
import type { FolieShopArticleLabelView, FolieShopReturnVerdict } from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { VERDICT_LABELS } from './return-verdicts';

/** Le plus de lignes par retour (`LINES_MAX` du serveur, vérifié le 2026-12-16). */
export const RETURN_LINES_MAX = 200;

export interface ReturnedLine {
  readonly sku: string;
  readonly verdict: FolieShopReturnVerdict;
  readonly quantity: number;
  readonly article: FolieShopArticleLabelView | null;
}

export function returnedKey({ sku, verdict }: Pick<ReturnedLine, 'sku' | 'verdict'>): string {
  return `${sku}/${verdict}`;
}

/**
 * **Le contrôle d'un colis qui revient** (`plan-stock.md`, § 7.3) : des pièces,
 * chacune avec son verdict. Un article n'a qu'une ligne par verdict. La liste
 * ne vit qu'ici jusqu'au geste : ce qui a été vendu, seul le serveur le sait.
 */
export class ReturnDraft {
  private readonly list = signal<readonly ReturnedLine[]>([]);
  private readonly answer = signal<ScanVerdict | null>(null);

  readonly lines = this.list.asReadonly();
  readonly verdict = this.answer.asReadonly();
  readonly pieces = computed(() => this.list().reduce((sum, { quantity }) => sum + quantity, 0));

  put(added: ReturnedLine): void {
    const key = returnedKey(added);
    const known = this.list().find((line) => returnedKey(line) === key);
    const line = { ...added, quantity: (known?.quantity ?? 0) + added.quantity };
    this.list.update((lines) =>
      known === undefined
        ? [...lines, line]
        : lines.map((other) => (returnedKey(other) === key ? line : other)),
    );
    this.answer.set({
      tone: 'accepted',
      message: `${line.sku}, ${VERDICT_LABELS[line.verdict].toLowerCase()} : ${piecesLabel(line.quantity)} en tout.`,
    });
  }

  remove(removed: ReturnedLine): void {
    this.list.update((lines) => lines.filter((line) => returnedKey(line) !== returnedKey(removed)));
  }

  refuse(message: string): void {
    this.answer.set({ tone: 'refused', message });
  }
}
