import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { CreditManualInvoicePayload } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { formatCents } from '@lfd/b2b-ui/order';
import { httpErrorMessage } from '@lfd/endpoints';

import { centsOf } from '../../../comptabilite/cents-field';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { ManualInvoicesService } from '../manual-invoices.service';

/** La facture que l'avoir corrige, et ce qu'un avoir peut encore en reprendre. */
export interface CreditNotePanelData {
  readonly invoiceId: string;
  readonly number: string;
  readonly remainingCreditableCents: number;
}

const SCOPES: readonly FoldViewToggleOption[] = [
  { value: 'total', label: 'Tout le reste' },
  { value: 'amount', label: 'Un montant' },
];

/** Le motif imprimé, comme le contrat le borne. */
const REASON_MAX = 300;

/**
 * **Émettre un avoir sur une facture libre** (`plan-facture-libre.md`,
 * § 2.12 sexies) : tout ce qui reste, ou un montant TTC, et le motif imprimé
 * sur l'avoir. La ventilation par taux est celle du serveur ; un refus — un
 * montant au-delà du reste, une facture offerte — reste dans le panneau, tel
 * que le serveur le dit. Par intention : un double clic n'émet qu'un avoir.
 */
@Component({
  selector: 'app-credit-note-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './credit-note-panel.html',
  styleUrl: './credit-note-panel.scss',
})
export class CreditNotePanel {
  private readonly api = inject(ManualInvoicesService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  readonly data = input<CreditNotePanelData | undefined>(undefined);

  protected readonly scopes = SCOPES;
  protected readonly scope = signal<string>('total');
  protected readonly amount = signal('');
  protected readonly reason = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly remaining = computed(() =>
    formatCents(this.data()?.remainingCreditableCents ?? 0),
  );
  protected readonly amountCents = computed(() => centsOf(this.amount()));
  protected readonly amountInvalid = computed(
    () => this.amount().trim() !== '' && this.amountCents() === null,
  );
  protected readonly reasonTooLong = computed(() => this.reason().trim().length > REASON_MAX);

  protected readonly payload = computed<CreditManualInvoicePayload | null>(() => {
    const reason = this.reason().trim();
    if (reason === '' || this.reasonTooLong()) {
      return null;
    }
    if (this.scope() === 'total') {
      return { total: true, reason };
    }
    const amountCents = this.amountCents();
    return amountCents === null ? null : { amountCents, reason };
  });

  protected async submit(): Promise<void> {
    const data = this.data();
    const payload = this.payload();
    if (data === undefined || payload === null || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.credit(data.invoiceId, payload, this.intents.keyFor(data.invoiceId));
      this.intents.done(data.invoiceId);
      this.notify.success(`Avoir émis sur la facture ${data.number}.`);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, "L'avoir n'a pas pu être émis."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close(false);
  }
}
