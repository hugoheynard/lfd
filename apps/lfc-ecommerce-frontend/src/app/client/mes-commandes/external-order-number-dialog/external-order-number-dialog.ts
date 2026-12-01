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
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelHostService,
  FoldPanelRef,
} from 'fold-ng';

import { EXTERNAL_ORDER_NUMBER_MAX } from '../../cart/external-order-number.service';
import { ClientCopyService, fill } from '../../copy/client-copy.service';
import type { OrdersCopy } from '../../copy/screens/orders.copy';
import { dialogSide } from '../../panel-side';
import {
  ExternalOrderNumberGateway,
  type ExternalOrderNumberOutcome,
} from '../external-order-number.gateway';

/** La commande visée, et ce qu'on sait de sa référence. */
export interface ExternalOrderNumberDialogData {
  readonly orderId: string;
  /** Notre numéro de commande, pour l'en-tête. */
  readonly reference: string;
  /** La référence que porte la commande, absente sans référence. */
  readonly current: string | undefined;
  /** Sa société donne une référence ; faux : celle de la commande ne peut que s'effacer. */
  readonly accepted: boolean;
}

/**
 * Comment le dialogue se ferme : `saved` — la référence est corrigée, l'hôte
 * relit la liste ; `frozen` — la comptabilité a pris la commande, l'hôte ne
 * propose plus de la corriger ; `undefined` — rien n'a changé.
 */
export type ExternalOrderNumberDialogResult = 'saved' | 'frozen' | undefined;

type Refusal = Extract<ExternalOrderNumberOutcome, { kind: 'refused' }>['reason'];

/**
 * **« Votre référence de commande »**, corrigée depuis « Mes commandes »
 * (`reference-de-commande-du-client.md`, § 3) : poser, changer ou effacer le numéro du bon
 * de commande du client, tant que la comptabilité n'a pas pris la commande.
 *
 * Un dialogue fold par {@link dialogSide}. Il ne propose pas ce que le
 * serveur refusera : une société qui ne donne plus de référence ne peut que
 * l'effacer, et une commande déjà prise par la comptabilité ne garde que son
 * refus, sans champ. Le refus se dit dans les mots de l'écran, d'après son
 * code.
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

  /** Ouvre la correction ; rend l'issue (cf. {@link ExternalOrderNumberDialogResult}). */
  static open(
    panels: FoldPanelHostService,
    data: ExternalOrderNumberDialogData,
  ): FoldPanelRef<ExternalOrderNumberDialogResult> {
    return panels.open<ExternalOrderNumberDialogData, ExternalOrderNumberDialogResult>(
      ExternalOrderNumberDialog,
      { side: dialogSide(), data },
    );
  }

  readonly data = input.required<ExternalOrderNumberDialogData>();

  private readonly ref = inject(FoldPanelRef<ExternalOrderNumberDialogResult>);
  private readonly gateway = inject(ExternalOrderNumberGateway);
  protected readonly t = inject(ClientCopyService).t;

  protected readonly value = linkedSignal(() => this.data().current ?? '');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<Refusal | null>(null);

  /** La comptabilité a pris la commande : plus rien ne se propose. */
  protected readonly frozen = computed(() => {
    const refusal = this.refusal();
    return refusal === 'invoiced' || refusal === 'inPeriodQuote';
  });

  /** Sa société ne donne pas (ou plus) de référence : effacer seulement. */
  protected readonly clearOnly = computed(
    () => !this.data().accepted || this.refusal() === 'notAccepted',
  );

  protected readonly tooLong = computed(
    () => this.value().trim().length > EXTERNAL_ORDER_NUMBER_MAX,
  );

  protected readonly canSave = computed(
    () =>
      !this.clearOnly() &&
      !this.frozen() &&
      !this.saving() &&
      !this.tooLong() &&
      this.value().trim() !== (this.data().current ?? ''),
  );

  protected readonly subtitle = computed(() =>
    fill(this.t().orders.externalOrderNumberSubtitle, { reference: this.data().reference }),
  );

  protected readonly refusalText = computed(() => {
    const refusal = this.refusal();
    return refusal === null ? null : refusalTextOf(refusal, this.t().orders);
  });

  protected cancel(): void {
    this.ref.close(this.frozen() ? 'frozen' : undefined);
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
    const outcome = await this.gateway.correct(this.data().orderId, value === '' ? null : value);
    this.saving.set(false);
    if (outcome.kind === 'done') {
      this.ref.close('saved');
      return;
    }
    this.refusal.set(outcome.reason);
  }
}

/** Le refus, dans les mots de l'écran. */
function refusalTextOf(refusal: Refusal, copy: OrdersCopy): string {
  switch (refusal) {
    case 'invoiced':
      return copy.externalOrderNumberRefusedInvoiced;
    case 'inPeriodQuote':
      return copy.externalOrderNumberRefusedQuote;
    case 'notAccepted':
      return copy.externalOrderNumberRefusedNotAccepted;
    case 'invalid':
      return copy.externalOrderNumberRefusedInvalid;
    case 'other':
      return copy.externalOrderNumberRefused;
  }
}
