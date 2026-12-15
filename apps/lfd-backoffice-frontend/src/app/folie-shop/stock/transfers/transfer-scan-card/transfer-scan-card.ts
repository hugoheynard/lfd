import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieShopTransferScanPhase } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { type BinChoice, binByCode } from '../../data/stock-places';
import { ScanField } from '../../scan/scan-field/scan-field';
import { TransferDesk } from '../data/transfer-desk';

/**
 * **Scanner un transfert** (`plan-stock.md`, § 5.7, § 6). Au départ, une pièce
 * se prend à une adresse : on scanne l'étiquette de l'étagère, ou on la
 * choisit, puis les pièces ; l'adresse reste d'une lecture à l'autre. À
 * l'arrivée, les pièces seulement.
 */
@Component({
  selector: 'app-transfer-scan-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldElementTitleComponent, FoldListboxComponent, ScanField],
  templateUrl: './transfer-scan-card.html',
  styleUrl: './transfer-scan-card.scss',
})
export class TransferScanCard {
  protected readonly desk = inject(TransferDesk);

  readonly phase = input.required<FolieShopTransferScanPhase>();
  /** Les adresses de l'origine ; l'arrivée n'en a pas besoin. */
  readonly bins = input<readonly BinChoice[]>([]);

  readonly binId = signal<string | null>(null);
  protected readonly picking = computed(() => this.phase() === 'picking');
  protected readonly binOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.bins().map(({ id, code }) => ({ value: id, label: code })),
  );
  private readonly bin = computed(() => this.bins().find(({ id }) => id === this.binId()) ?? null);
  protected readonly label = computed(() => {
    if (!this.picking()) {
      return 'Scanner une pièce arrivée';
    }
    const bin = this.bin();
    return bin === null ? 'Scanner une adresse' : `Scanner une pièce prise en ${bin.code}`;
  });

  async scan(code: string): Promise<void> {
    if (!this.picking()) {
      await this.desk.scan(code, null);
      return;
    }
    const scanned = binByCode(this.bins(), code);
    if (scanned !== null) {
      this.binId.set(scanned.id);
      this.desk.say({ tone: 'accepted', message: `Adresse ${scanned.code}. Scannez les pièces.` });
      return;
    }
    const binId = this.binId();
    if (binId === null) {
      this.desk.say({
        tone: 'refused',
        message: `${code} n’est pas compté : scannez ou choisissez d’abord l’adresse où vous prenez la pièce.`,
      });
      return;
    }
    await this.desk.scan(code, binId);
  }
}
