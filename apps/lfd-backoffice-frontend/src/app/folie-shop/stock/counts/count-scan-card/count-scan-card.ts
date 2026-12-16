import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { type BinChoice, binByCode } from '../../data/stock-places';
import { ScanField } from '../../scan/scan-field/scan-field';
import { CountDesk } from '../data/count-desk';

/**
 * **Compter au scan** (`plan-stock.md`, § 5.8, § 6) : l'étiquette de
 * l'étagère, ou son choix dans la liste, puis chaque pièce. L'adresse reste
 * d'une lecture à l'autre, et le champ la redit.
 */
@Component({
  selector: 'app-count-scan-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldElementTitleComponent, FoldListboxComponent, ScanField],
  templateUrl: './count-scan-card.html',
  styleUrl: './count-scan-card.scss',
})
export class CountScanCard {
  protected readonly desk = inject(CountDesk);

  /** Les adresses que cet inventaire compte. */
  readonly bins = input.required<readonly BinChoice[]>();

  readonly binId = signal<string | null>(null);
  protected readonly binOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.bins().map(({ id, code }) => ({ value: id, label: code })),
  );
  private readonly bin = computed(() => {
    const bins = this.bins();
    // Une boutique n'a souvent qu'une adresse : la choisir n'apprendrait rien.
    const only = bins.length === 1 ? bins[0] : undefined;
    return bins.find(({ id }) => id === this.binId()) ?? only ?? null;
  });
  protected readonly selectedId = computed(() => this.bin()?.id ?? null);
  protected readonly label = computed(() => {
    const bin = this.bin();
    return bin === null ? 'Scanner une adresse' : `Scanner une pièce rangée en ${bin.code}`;
  });

  async scan(code: string): Promise<void> {
    const scanned = binByCode(this.bins(), code);
    if (scanned !== null) {
      this.binId.set(scanned.id);
      this.desk.say({ tone: 'accepted', message: `Adresse ${scanned.code}. Scannez les pièces.` });
      return;
    }
    const bin = this.bin();
    if (bin === null) {
      this.desk.say({
        tone: 'refused',
        message: `${code} n’est pas compté : scannez ou choisissez d’abord une adresse de cet inventaire.`,
      });
      return;
    }
    await this.desk.scan(code, bin);
  }
}
