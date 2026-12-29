import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { ManualInvoiceArticleView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
} from 'fold-ng';

import type { BillableBuyer } from '../billable-articles.service';
import {
  blankLine,
  NO_DISCOUNT,
  type DraftDiscountKind,
  type DraftEntry,
  type DraftGroup,
  type DraftLine,
} from '../manual-invoice-draft';
import { DOCUMENT_DISCOUNT_OPTIONS } from '../manual-invoice-format';
import { ManualInvoiceLine } from '../manual-invoice-line/manual-invoice-line';

/** Une entrée et le rang de sa première ligne, pour nommer chaque ligne. */
interface RankedEntry {
  readonly entry: DraftEntry;
  readonly index: number;
  readonly firstRank: number;
}

/**
 * **Les lignes d'une facture libre**, seules ou rangées en groupes
 * (`plan-facture-libre.md`, § 2.9) : un groupe a un intitulé, ses lignes, et
 * une remise facultative, que le serveur répartit sur ses lignes. L'ordre de
 * saisie est l'ordre imprimé.
 */
@Component({
  selector: 'app-manual-invoice-entries',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    ManualInvoiceLine,
  ],
  templateUrl: './manual-invoice-entries.html',
  styleUrl: './manual-invoice-entries.scss',
})
export class ManualInvoiceEntries {
  readonly entries = model.required<readonly DraftEntry[]>();
  readonly articles = input<readonly ManualInvoiceArticleView[]>([]);
  readonly rates = input<readonly number[]>([]);
  /** L'acheteur dont les lignes proposent le catalogue. */
  readonly buyer = input<BillableBuyer | null>(null);

  protected readonly discountKinds = DOCUMENT_DISCOUNT_OPTIONS;

  private sequence = 0;

  protected readonly ranked = computed<readonly RankedEntry[]>(() => {
    let rank = 1;
    return this.entries().map((entry, index) => {
      const ranked = { entry, index, firstRank: rank };
      rank += entry.kind === 'line' ? 1 : entry.group.lines.length;
      return ranked;
    });
  });

  protected keyOf(entry: DraftEntry): string {
    return entry.kind === 'line' ? entry.line.key : entry.group.key;
  }

  protected addLine(): void {
    this.entries.update((entries) => [
      ...entries,
      { kind: 'line', line: blankLine(this.nextKey()) },
    ]);
  }

  protected addGroup(): void {
    const group: DraftGroup = {
      key: this.nextKey(),
      heading: '',
      lines: [blankLine(this.nextKey())],
      discount: NO_DISCOUNT,
    };
    this.entries.update((entries) => [...entries, { kind: 'group', group }]);
  }

  protected removeEntry(index: number): void {
    this.entries.update((entries) => entries.filter((_, at) => at !== index));
  }

  protected setLine(index: number, line: DraftLine): void {
    this.replace(index, { kind: 'line', line });
  }

  protected setGroup(index: number, group: DraftGroup): void {
    this.replace(index, { kind: 'group', group });
  }

  protected setHeading(index: number, group: DraftGroup, heading: string): void {
    this.setGroup(index, { ...group, heading });
  }

  protected setGroupDiscountKind(index: number, group: DraftGroup, kind: DraftDiscountKind): void {
    this.setGroup(index, {
      ...group,
      discount: { kind, value: kind === 'none' ? '' : group.discount.value },
    });
  }

  protected setGroupDiscountValue(index: number, group: DraftGroup, value: string): void {
    this.setGroup(index, { ...group, discount: { ...group.discount, value } });
  }

  protected setGroupLine(index: number, group: DraftGroup, at: number, line: DraftLine): void {
    this.setGroup(index, {
      ...group,
      lines: group.lines.map((current, position) => (position === at ? line : current)),
    });
  }

  protected addGroupLine(index: number, group: DraftGroup): void {
    this.setGroup(index, { ...group, lines: [...group.lines, blankLine(this.nextKey())] });
  }

  protected removeGroupLine(index: number, group: DraftGroup, at: number): void {
    this.setGroup(index, { ...group, lines: group.lines.filter((_, position) => position !== at) });
  }

  protected lineName(rank: number): string {
    return `Ligne ${String(rank)}`;
  }

  private replace(index: number, entry: DraftEntry): void {
    this.entries.update((entries) =>
      entries.map((current, position) => (position === index ? entry : current)),
    );
  }

  private nextKey(): string {
    this.sequence += 1;
    return `e${String(this.sequence)}-${String(this.entries().length)}`;
  }
}
