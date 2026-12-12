import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { ManualInvoiceDetailView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { parisDateTime } from '../manual-invoice-format';
import { ManualInvoicesService } from '../manual-invoices.service';

/** La phrase de l'acheteur à qui rien ne peut partir, sur la carte et sous le bouton. */
const NO_ADDRESS = 'Pas d’adresse e-mail : télécharger le PDF et le remettre à l’acheteur.';
const NO_CONTACT =
  'Personne à prévenir : renseigner un contact de facturation sur la fiche du client, ou télécharger le PDF.';

/**
 * **L'e-mail « Votre facture » d'une facture libre** (`plan-facture-libre.md`,
 * § 2.12 nonies) : envoyé (quand, à qui), retenu, impossible faute d'adresse,
 * ou en cours. Une facture retenue porte « Envoyer la facture » sous
 * `manual_invoices:write`, par intention ; sans adresse, le bouton reste
 * désactivé et la carte dit de remettre le PDF. Le refus du serveur
 * s'affiche tel qu'il le nomme.
 */
@Component({
  selector: 'app-manual-invoice-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './manual-invoice-notice.html',
  styleUrl: './manual-invoice-notice.scss',
})
export class ManualInvoiceNotice {
  private readonly api = inject(ManualInvoicesService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  readonly invoice = input.required<ManualInvoiceDetailView>();
  /** Envoyer (`manual_invoices:write`). */
  readonly canSend = input(false);
  /** L'envoi est demandé : relire la facture. */
  readonly sent = output();

  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly notice = computed(() => this.invoice().notice);

  protected readonly stateLabel = computed(() => {
    const notice = this.notice();
    switch (notice.state) {
      case 'sent':
        return notice.sentAt === null ? 'Envoyée' : `Envoyée le ${parisDateTime(notice.sentAt)}`;
      case 'held':
        return 'Retenue — elle part au bouton « Envoyer la facture »';
      case 'pending':
        return 'Envoi automatique en cours';
      case 'no_recipient':
        return 'Impossible : personne à qui l’envoyer';
    }
  });

  /** Pourquoi rien ne peut partir ; `null` quand quelqu'un est joignable. */
  protected readonly unreachable = computed(() => {
    if (this.notice().state !== 'no_recipient') {
      return null;
    }
    return this.invoice().buyerKind === 'company' ? NO_CONTACT : NO_ADDRESS;
  });

  /** Le bouton s'offre à une facture retenue, ou à qui ne peut rien recevoir (désactivé). */
  protected readonly offersSend = computed(() => {
    const state = this.notice().state;
    return this.canSend() && (state === 'held' || state === 'no_recipient');
  });

  protected async send(): Promise<void> {
    const invoice = this.invoice();
    if (this.notice().state !== 'held' || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.api.sendNotice(invoice.id, this.intents.keyFor(invoice.id));
      this.intents.done(invoice.id);
      this.notify.success(`La facture ${invoice.number} part par e-mail.`);
      this.sent.emit();
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, `La facture ${invoice.number} n’est pas partie.`));
    } finally {
      this.sending.set(false);
    }
  }
}
