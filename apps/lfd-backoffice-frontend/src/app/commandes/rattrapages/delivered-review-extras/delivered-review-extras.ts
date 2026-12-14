import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CatalogItemView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { ExtraInput } from '../delivered-review-input';
import { SALE_UNIT_OPTIONS } from '../delivered-adjustment-wording';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { ReviewReason } from '../review-reason/review-reason';

/**
 * **« Ce qui est parti en plus »** : ce qui est parti sans ligne d'origine.
 * Chaque article se cherche au catalogue et dit ce qu'il ajoute à la
 * facture ; « Retirer » l'enlève. Le dialogue tient la liste et son bouton
 * « Ajouter un article ».
 *
 * Le montant vient de l'aperçu serveur (`amounts`) ; pendant qu'il se
 * recalcule, la phrase attend.
 */
@Component({
  selector: 'app-delivered-review-extras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldComboboxComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    ReviewReason,
  ],
  templateUrl: './delivered-review-extras.html',
  styleUrl: './delivered-review-extras.scss',
})
export class DeliveredReviewExtras {
  readonly extras = input.required<readonly ExtraInput[]>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  readonly disabled = input(false);
  /**
   * Ce que chaque article ajoute, par référence, tel que l'aperçu serveur le
   * chiffre ; une référence absente se dit sans montant.
   */
  readonly amounts = input<ReadonlyMap<string, number>>(new Map());
  /** L'aperçu se recalcule : les montants attendent. */
  readonly pending = input(false);
  readonly extraChange = output<ExtraInput>();
  readonly remove = output<number>();

  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const catalog = this.catalog();
    return Array.isArray(catalog)
      ? catalog.map((item) => ({ value: item.sku, label: `${item.name} (${item.sku})` }))
      : [];
  });

  protected sentence(sku: string): string {
    const cents = this.amounts().get(sku);
    return cents === undefined
      ? 'Ajouté à la facture, au prix du jour de la commande.'
      : `${euros(cents)} ajoutés à la facture.`;
  }

  protected choose(extra: ExtraInput, sku: string): void {
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.extraChange.emit({ ...extra, sku, unit: item?.saleUnit ?? 'piece' });
  }

  protected patch(extra: ExtraInput, change: Partial<ExtraInput>): void {
    this.extraChange.emit({ ...extra, ...change });
  }
}
