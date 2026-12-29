import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ManualQuoteDetailView } from '@lfd/backoffice-contracts';
import {
  FoldAsideLayoutComponent,
  FoldBackLinkComponent,
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { day, euros } from '../../../comptabilite/invoice-dossier-format';
import { NotifyService } from '../../../notify.service';
import { saveBlob } from '../../../shared/download/save-blob';
import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { ManualInvoiceCalculation } from '../manual-invoice-calculation/manual-invoice-calculation';
import { BUYER_KIND_LABELS, parisDateTime } from '../manual-invoice-format';
import { ManualQuoteConversion } from '../manual-quote-conversion/manual-quote-conversion';
import { ManualQuoteSigned } from '../manual-quote-signed/manual-quote-signed';
import { ManualQuotesService } from '../manual-quotes.service';
import {
  QUOTE_NOTICE_LABELS,
  QUOTE_STATE_LABELS,
  QUOTE_STATE_VARIANTS,
} from '../manual-quote-format';

type PageState = 'loading' | 'not-found' | 'error' | 'ready';
type Gesture = 'send' | 'notice' | 'decline' | 'invoice' | 'duplicate';

/**
 * **Un devis libre** (`plan-facture-libre.md`, § 2.12 decies) : ses parties,
 * sa validité, ses montants figés, son PDF, l'état de son e-mail, et les
 * gestes que son état permet — modifier et envoyer un brouillon ; joindre
 * l'exemplaire signé et transformer en facture, brouillon ou envoyé ; refuser
 * et « Envoyer le devis » (envoi manuel) un devis envoyé ; dupliquer toujours. Gestes sous `manual_invoices:write`, par intention ; chaque refus
 * s'affiche tel que le serveur le nomme.
 */
@Component({
  selector: 'app-manual-quote-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldAsideLayoutComponent,
    FoldBackLinkComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ManualInvoiceCalculation,
    ManualQuoteConversion,
    ManualQuoteSigned,
    RouterLink,
  ],
  templateUrl: './manual-quote-page.html',
  styleUrl: './manual-quote-page.scss',
})
export class ManualQuotePage {
  private readonly api = inject(ManualQuotesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<PageState>('loading');
  protected readonly quote = signal<ManualQuoteDetailView | null>(null);
  protected readonly busy = signal<Gesture | 'pdf' | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');

  protected readonly title = computed(() => {
    const quote = this.quote();
    return quote === null ? 'Devis' : `Devis ${quote.number}`;
  });
  protected readonly canWrite = computed(() => this.permissions.can('manual_invoices:write'));
  protected readonly isDraft = computed(() => this.quote()?.state === 'draft');
  protected readonly isOpen = computed(() => this.quote()?.state === 'sent');

  protected readonly states = QUOTE_STATE_LABELS;
  protected readonly stateVariants = QUOTE_STATE_VARIANTS;
  protected readonly notices = QUOTE_NOTICE_LABELS;
  protected readonly buyerKinds = BUYER_KIND_LABELS;
  protected readonly euros = euros;
  protected readonly day = day;
  protected readonly dateTime = parisDateTime;

  constructor() {
    effect(() => {
      void this.load(this.id());
    });
  }

  protected async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.quote.set(await this.api.one(id));
      this.state.set('ready');
    } catch (caught) {
      this.quote.set(null);
      this.state.set(
        caught instanceof HttpErrorResponse && caught.status === 404 ? 'not-found' : 'error',
      );
    }
  }

  /** Relit le devis sans vider la page : le choix comptable en cours reste. */
  protected async refresh(): Promise<void> {
    try {
      this.quote.set(await this.api.one(this.id()));
    } catch (caught) {
      this.error.set(
        httpErrorMessage(caught, 'Le devis n’a pas pu être relu : rechargez la page.'),
      );
    }
  }

  protected deliveryLabel(quote: ManualQuoteDetailView): string {
    const { start, end } = quote.deliveryPeriod;
    return start === end ? `Le ${day(start)}` : `Du ${day(start)} au ${day(end)}`;
  }

  protected async download(quote: ManualQuoteDetailView): Promise<void> {
    this.busy.set('pdf');
    try {
      saveBlob(await this.api.document(quote.id), `${quote.number}.pdf`);
    } catch (caught) {
      this.notify.error(caught, `Le PDF du devis ${quote.number} n’a pas pu être téléchargé.`);
    } finally {
      this.busy.set(null);
    }
  }

  /** Envoyer, « Envoyer le devis », refuser : le devis se relit ensuite. */
  protected async act(gesture: 'send' | 'notice' | 'decline'): Promise<void> {
    const quote = this.quote();
    if (quote === null) {
      return;
    }
    const reason = this.reason().trim();
    await this.run(gesture, async () => {
      await sentOnce(this.intents, `${gesture}:${quote.id}:${reason}`, (key) =>
        gesture === 'decline'
          ? this.api.decline(quote.id, reason, key)
          : this.api.gesture(quote.id, gesture, key),
      );
      this.reason.set('');
      await this.load(quote.id);
    });
  }

  /** Transforme le devis en facture, sous ce choix comptable, et l'ouvre. */
  protected async invoice(activityId: string): Promise<void> {
    const quote = this.quote();
    if (quote === null) {
      return;
    }
    await this.run('invoice', async () => {
      const id = await sentOnce(this.intents, `invoice:${quote.id}:${activityId}`, (key) =>
        this.api.invoice(quote.id, activityId, key),
      );
      this.notify.success('Facture émise.');
      await this.router.navigate(['/finance/factures-libres', id]);
    });
  }

  protected async duplicate(): Promise<void> {
    const quote = this.quote();
    if (quote === null) {
      return;
    }
    await this.run('duplicate', async () => {
      const id = await sentOnce(this.intents, `duplicate:${quote.id}`, (key) =>
        this.api.duplicate(quote.id, key),
      );
      this.notify.success('Devis dupliqué.');
      await this.router.navigate(['/finance/devis', id]);
    });
  }

  private async run(gesture: Gesture, work: () => Promise<void>): Promise<void> {
    this.busy.set(gesture);
    this.error.set(null);
    try {
      await work();
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Le geste n’a pas abouti.'));
    } finally {
      this.busy.set(null);
    }
  }
}
