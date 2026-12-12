import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { ManualInvoiceNoticeView, ManualInvoiceSummaryView } from '@lfd/backoffice-contracts';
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
 * **L'e-mail « Votre facture » d'une facture libre, ou « Votre avoir » d'un
 * de ses avoirs** (`plan-facture-libre.md`, § 2.12 nonies) : envoyé (quand,
 * à qui), retenu, impossible faute d'adresse, ou en cours. Une pièce retenue
 * porte « Envoyer la facture » (ou « Envoyer l'avoir ») sous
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

  /** La pièce : la facture libre, ou un de ses avoirs. */
  readonly piece = input.required<{ readonly id: string; readonly number: string }>();
  readonly kind = input<'invoice' | 'credit_note'>('invoice');
  readonly buyerKind = input.required<ManualInvoiceSummaryView['buyerKind']>();
  readonly notice = input.required<ManualInvoiceNoticeView>();
  /** Envoyer (`manual_invoices:write`). */
  readonly canSend = input(false);
  /** L'envoi est demandé : relire la facture et ses avoirs. */
  readonly sent = output();

  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly title = computed(() =>
    this.kind() === 'invoice'
      ? 'L’e-mail « Votre facture »'
      : `L’e-mail « Votre avoir » — ${this.piece().number}`,
  );
  protected readonly sendLabel = computed(() =>
    this.kind() === 'invoice' ? 'Envoyer la facture' : 'Envoyer l’avoir',
  );

  protected readonly stateLabel = computed(() => {
    const notice = this.notice();
    switch (notice.state) {
      case 'sent':
        return notice.sentAt === null ? 'Envoyée' : `Envoyée le ${parisDateTime(notice.sentAt)}`;
      case 'held':
        return `Retenu — il part au bouton « ${this.sendLabel()} »`;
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
    return this.buyerKind() === 'company' ? NO_CONTACT : NO_ADDRESS;
  });

  /** Le bouton s'offre à une facture retenue, ou à qui ne peut rien recevoir (désactivé). */
  protected readonly offersSend = computed(() => {
    const state = this.notice().state;
    return this.canSend() && (state === 'held' || state === 'no_recipient');
  });

  protected async send(): Promise<void> {
    const invoice = this.piece();
    if (this.notice().state !== 'held' || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.api.sendNotice(invoice.id, this.intents.keyFor(invoice.id));
      this.intents.done(invoice.id);
      this.notify.success(`${invoice.number} part par e-mail.`);
      this.sent.emit();
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, `${invoice.number} n’est pas parti par e-mail.`));
    } finally {
      this.sending.set(false);
    }
  }
}
