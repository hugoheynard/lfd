import { Component, computed, inject, input, signal } from '@angular/core';
import type { InvoiceRecapRowView, InvoiceUnpaidMotive } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents } from '../../../shared/gesture-intents';
import { euros } from '../../invoice-dossier-format';
import { IssuedInvoicesService } from '../../issued-invoices.service';
import { MOTIVE_OPTIONS } from '../recap-gestures';

/** La pièce à déclarer. */
export interface DeclareUnpaidData {
  readonly row: InvoiceRecapRowView;
}

/**
 * **Déclarer une facture impayée** : la pièce, le motif, puis la confirmation.
 * Un refus du serveur reste dans le dialogue, avec le motif choisi ; le succès
 * le ferme sur `true`, et la page relit la pièce.
 */
@Component({
  selector: 'app-declare-unpaid-dialog',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './declare-unpaid-dialog.html',
  styleUrl: './declare-unpaid-dialog.scss',
})
export class DeclareUnpaidDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  private readonly api = inject(IssuedInvoicesService);
  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);
  private readonly intents = new GestureIntents();

  readonly data = input.required<DeclareUnpaidData>();

  protected readonly motives = MOTIVE_OPTIONS;
  protected readonly motive = signal<InvoiceUnpaidMotive>('bank_rejection');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);
  protected readonly title = computed(() => `Déclarer ${this.data().row.number} impayée ?`);
  protected readonly summary = computed(() => {
    const { clientName, legalName, totalTtcCents } = this.data().row;
    return `${clientName ?? legalName} · ${euros(totalTtcCents)}`;
  });

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    const { invoiceId, number } = this.data().row;
    const motive = this.motive();
    // Un autre motif est une autre intention : sous la même clé, le serveur le refuserait.
    const subject = `unpaid:${invoiceId}:${motive}`;
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.api.declarePayment(
        invoiceId,
        { state: 'unpaid', reason: motive },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, `${number} n’a pas pu être déclarée impayée.`));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
