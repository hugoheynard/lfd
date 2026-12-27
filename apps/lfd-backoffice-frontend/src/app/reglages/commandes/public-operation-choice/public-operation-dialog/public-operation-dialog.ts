import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { OrderOpeningView } from '@lfd/contracts';
import type { CommerceOperationView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
  type FoldSelectOption,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { OrderOpeningService } from '../../order-opening.service';
import {
  operationAloneEffect,
  SIDE_ARTICLE_HINT,
  wholeCatalogueEffect,
} from '../../public-operation-words';

/** La valeur « tout le catalogue » : aucune clé d'opération n'est vide. */
const WHOLE_CATALOGUE = '';

/** Charge d'ouverture : ce qui peut être montré, ce qui l'est, et si l'on commande. */
export interface PublicOperationDialogData {
  /** Les opérations qu'on peut montrer seules aux particuliers. */
  readonly operations: readonly CommerceOperationView[];
  /** La clé servie ; `null` = tout le catalogue. */
  readonly operationKey: string | null;
  readonly ordersOpen: boolean;
}

/**
 * **Tout le catalogue, ou une opération seule** : le dialogue dit l'effet du
 * choix avant de l'enregistrer. Remettre tout le catalogue en vente, commandes
 * ouvertes, s'annonce en alerte.
 */
@Component({
  selector: 'app-public-operation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './public-operation-dialog.html',
  styleUrl: './public-operation-dialog.scss',
})
export class PublicOperationDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'sm', surface: 'solid' };

  private readonly api = inject(OrderOpeningService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<OrderOpeningView>>(FoldPanelRef);

  readonly data = input.required<PublicOperationDialogData>();

  protected readonly sideArticleHint = SIDE_ARTICLE_HINT;
  protected readonly choice = linkedSignal(() => this.data().operationKey ?? WHOLE_CATALOGUE);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly subtitle = computed(() =>
    this.data().ordersOpen ? 'Leurs commandes sont ouvertes' : 'Leurs commandes sont fermées',
  );

  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => [
    { value: WHOLE_CATALOGUE, label: 'Tout le catalogue' },
    ...this.data().operations.map(({ key, name }) => ({
      value: key,
      label: `Une opération : ${name.fr}`,
    })),
  ]);

  protected readonly changes = computed(
    () => this.choice() !== (this.data().operationKey ?? WHOLE_CATALOGUE),
  );
  protected readonly canSubmit = computed(() => this.changes() && !this.saving());

  protected readonly effect = computed(() => {
    const { operations, ordersOpen } = this.data();
    const operation = operations.find(({ key }) => key === this.choice());
    return operation === undefined
      ? wholeCatalogueEffect(ordersOpen)
      : operationAloneEffect(operation, ordersOpen);
  });

  protected readonly warns = computed(
    () => this.changes() && this.choice() === WHOLE_CATALOGUE && this.data().ordersOpen,
  );

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const key = this.choice();
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.api.update({ b2cOperationKey: key === WHOLE_CATALOGUE ? null : key });
      const view = await this.api.read();
      this.notify.success('Boutique des particuliers mise à jour.');
      this.ref.close(view);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "Le choix n'a pas pu être enregistré."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
