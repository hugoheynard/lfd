import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import {
  EXTERNAL_ORDER_NUMBER_HINT,
  EXTERNAL_ORDER_NUMBER_LABEL,
  externalOrderNumberLengthIssue,
  externalOrderNumberRefusalOf,
} from '../external-order-number';
import { AdminOrdersService } from '../orders.service';

/** Ce que la fiche commande confie au dialogue. */
export interface ExternalOrderNumberDialogData {
  readonly orderId: string;
  readonly orderNumber: string;
  /** La référence que porte la commande, absente sans référence. */
  readonly current: string | undefined;
  /**
   * La société de la commande donne-t-elle une référence ? `false` : on ne
   * peut plus qu'effacer ; `null` : le réglage n'est pas lu, le serveur juge.
   */
  readonly accepted: boolean | null;
}

/**
 * **Corriger la référence de commande donnée par le client** (plan du numéro
 * externe, § 3) — un geste à part de la modification, comme l'engagement
 * budgétaire : un numéro manquant se découvre souvent à la livraison. Poser,
 * changer ou effacer, tant que la comptabilité n'a pas pris la commande.
 *
 * Effacer est toujours permis ; poser demande le réglage coché pour la société
 * de la commande. Quand il ne l'est pas, le dialogue ne propose qu'effacer. Les
 * refus du serveur (facturée, dans un devis de période, réglage décoché) se
 * disent sous le champ, et le dialogue reste ouvert. Se ferme sur `true` quand
 * la correction est enregistrée.
 */
@Component({
  selector: 'app-external-order-number-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './external-order-number-dialog.html',
})
export class ExternalOrderNumberDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<ExternalOrderNumberDialogData>();

  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly orders = inject(AdminOrdersService);
  private readonly notify = inject(NotifyService);

  protected readonly label = EXTERNAL_ORDER_NUMBER_LABEL;
  protected readonly hint = EXTERNAL_ORDER_NUMBER_HINT;

  protected readonly value = linkedSignal(() => this.data().current ?? '');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Le réglage est décoché : la référence ne se pose plus, elle s'efface seulement. */
  protected readonly clearOnly = computed(() => this.data().accepted === false);

  protected readonly lengthIssue = computed(() => externalOrderNumberLengthIssue(this.value()));

  /** Enregistrer n'est cliquable que si la référence a changé et tient dans sa borne. */
  protected readonly canSave = computed(
    () =>
      !this.clearOnly() &&
      !this.saving() &&
      this.lengthIssue() === null &&
      this.value().trim() !== (this.data().current ?? ''),
  );

  protected cancel(): void {
    this.ref.close();
  }

  protected save(): Promise<void> {
    return this.send(this.value().trim());
  }

  protected clear(): Promise<void> {
    return this.send('');
  }

  private async send(value: string): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    const { orderId, orderNumber } = this.data();
    try {
      await this.orders.correctExternalOrderNumber(orderId, {
        externalOrderNumber: value === '' ? null : value,
      });
      this.notify.success(
        value === ''
          ? `Référence de commande effacée de la commande ${orderNumber}.`
          : `Référence de commande de la commande ${orderNumber} enregistrée.`,
      );
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(externalOrderNumberRefusalOf(error));
    } finally {
      this.saving.set(false);
    }
  }
}
