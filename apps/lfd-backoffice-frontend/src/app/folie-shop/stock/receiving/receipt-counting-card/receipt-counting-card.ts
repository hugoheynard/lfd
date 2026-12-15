import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { FolieShopScanCondition } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { ScanField } from '../../scan/scan-field/scan-field';
import { ReceiptDesk } from '../data/receipt-desk';

/**
 * **Compter au scan** (`plan-stock.md`, § 5.6, § 6) : l'état de la pièce, puis
 * son code. L'état reste choisi d'une lecture à l'autre, et le champ le redit.
 */
@Component({
  selector: 'app-receipt-counting-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldElementTitleComponent,
    ScanField,
  ],
  templateUrl: './receipt-counting-card.html',
  styleUrl: './receipt-counting-card.scss',
})
export class ReceiptCountingCard {
  protected readonly desk = inject(ReceiptDesk);

  readonly condition = signal<FolieShopScanCondition>('good');
  protected readonly label = computed(() =>
    this.condition() === 'damaged' ? 'Scanner une pièce ABÎMÉE' : 'Scanner une pièce bonne',
  );

  choose(value: string | null): void {
    this.condition.set(value === 'damaged' ? 'damaged' : 'good');
  }

  async scan(code: string): Promise<void> {
    await this.desk.scan(code, this.condition());
  }
}
