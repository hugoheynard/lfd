import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { FolieShopPackingListHeaderChoice } from '@lfd/backoffice-contracts';
import { FoldListboxComponent, type FoldSelectOption } from 'fold-ng';

/**
 * **Où lire la liste dans le fichier** (`plan-stock.md`, § 4.4 bis) : la
 * feuille d'un classeur, et la ligne qui porte les en-têtes quand un logo ou
 * une adresse la précède. L'API propose les deux ; on ne corrige que si elle
 * s'est trompée.
 */
@Component({
  selector: 'app-packing-source-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent],
  templateUrl: './packing-source-form.html',
  styleUrl: './packing-source-form.scss',
})
export class PackingSourceForm {
  /** Les feuilles remplies ; vide pour un CSV, qui n'en a pas. */
  readonly sheets = input.required<readonly string[]>();
  readonly sheet = input<string | null>(null);
  readonly headerChoices = input.required<readonly FolieShopPackingListHeaderChoice[]>();
  readonly headerLine = input<number | null>(null);
  readonly busy = input(false);
  readonly sheetChosen = output<string>();
  readonly headerLineChosen = output<number>();

  protected readonly sheetOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.sheets().map((name) => ({ value: name, label: name })),
  );
  protected readonly lineOptions = computed<readonly FoldSelectOption<number>[]>(() =>
    this.headerChoices().map(({ line, text }) => ({
      value: line,
      label: `Ligne ${String(line)} : ${text}`,
    })),
  );
}
