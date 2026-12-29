import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  DOSSIER_SHEET_ORDERS,
  type DossierPublicPickupLayout,
  type DossierSheetOrder,
  type ProductionDisplayPayload,
  type ProductionDisplayView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
  FoldSelectComponent,
} from 'fold-ng';

import { ProductionSettingsService } from '../production-settings.service';

/** L'ordre des fiches, dans les mots de l'équipe. */
const SHEET_ORDER_LABELS: Readonly<Record<DossierSheetOrder, string>> = {
  reference: 'Par numéro de commande',
  due_time: 'Par heure prévue',
  customer: 'Par ordre alphabétique des clients',
  due_time_customer: 'Par heure prévue, puis par client',
};

/** Le format des retraits particuliers, dans les mots de l'équipe. */
export const PICKUP_LAYOUT_OPTIONS: readonly {
  readonly value: DossierPublicPickupLayout;
  readonly label: string;
}[] = [
  { value: 'sheets', label: 'Un bon par commande' },
  { value: 'table', label: 'Un tableau par point de retrait' },
  { value: 'table_and_notes', label: 'Un tableau par point de retrait, et les BL' },
];

/**
 * **L'ordre du dossier du jour** — celui des produits dans chaque catégorie
 * (Hugo, 2026-12-11) et celui des fiches de commande (Hugo, 2026-12-17) —
 * et le format des retraits particuliers (Hugo, 2026-12-19) : une fiche et
 * son BL par commande, ou une ligne du tableau des retraits — et la
 * procédure de livraison sur les bons et BL (Hugo, 2026-12-20).
 *
 * Chaque réglage s'enregistre d'un geste, comme le rangement des fiches : seul le
 * champ touché part, et un refus remet la case à l'état servi.
 */
@Component({
  selector: 'app-dossier-content-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
    FoldSelectComponent,
  ],
  templateUrl: './dossier-content-card.html',
})
export class DossierContentCard {
  private readonly api = inject(ProductionSettingsService);

  readonly display = input.required<ProductionDisplayView>();
  readonly canWrite = input.required<boolean>();
  /** Après un enregistrement accepté : le parent relit. */
  readonly saved = output();

  /** Par l'identité de la vue : un refus remet une vue neuve, et la case revient à l'état servi. */
  protected readonly shown = linkedSignal<readonly ProductionDisplayView[]>(() => [this.display()]);
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected setAlphabetical(alphabetical: boolean): Promise<void> {
    return this.save({ dossierLineOrder: alphabetical ? 'alphabetical' : 'quantity' });
  }

  protected readonly sheetOrders = DOSSIER_SHEET_ORDERS.map((value) => ({
    value,
    label: SHEET_ORDER_LABELS[value],
  }));

  protected setSheetOrder(value: string): Promise<void> {
    const order = DOSSIER_SHEET_ORDERS.find((known) => known === value);
    return order === undefined ? Promise.resolve() : this.save({ dossierSheetOrder: order });
  }

  protected readonly pickupLayouts = PICKUP_LAYOUT_OPTIONS;

  protected setPickupLayout(layout: DossierPublicPickupLayout): Promise<void> {
    return this.save({ dossierPublicPickupLayout: layout });
  }

  protected setDeliveryProcedure(printed: boolean): Promise<void> {
    return this.save({ dossierDeliveryProcedure: printed });
  }

  private async save(change: Omit<ProductionDisplayPayload, 'showSubcategories'>): Promise<void> {
    if (!this.canWrite() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      const { showSubcategories } = this.display();
      await this.api.saveDisplay({ showSubcategories, ...change });
      this.saved.emit();
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'L’ordre du dossier n’a pas pu être enregistré.'));
      this.shown.set([{ ...this.display() }]);
    } finally {
      this.busy.set(false);
    }
  }
}
