import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { InvoiceCardLinkView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { copyLink } from '../../copy-link';
import { day, euros } from '../../invoice-dossier-format';
import { InvoiceCardLinkService } from '../../invoice-card-link.service';

type LoadState = 'loading' | 'ready' | 'error';

/** Ce que la carte dit du lien : vivant, réglé, ou ni l'un ni l'autre (révoqué). */
export type CardLinkStanding = 'live' | 'settled' | 'revoked';

export function cardLinkStanding(view: InvoiceCardLinkView): CardLinkStanding {
  if (view.settledOn !== null) {
    return 'settled';
  }
  return view.url === null ? 'revoked' : 'live';
}

/**
 * **Le lien de paiement d'une facture à payer par carte**, sur sa fiche (plan
 * `plan-facture-payee-par-lien.md`, § 5.3) — comme une demande de paiement
 * libre : on recopie son adresse, on le révoque avec un motif, on le rouvre.
 * Il n'expire pas : il meurt quand la facture est réglée ou créditée en
 * totalité. Un trop-perçu (un avoir posé pendant le paiement) se rembourse
 * d'ici. Une facture qui ne se paie pas par carte ne montre rien.
 */
@Component({
  selector: 'app-invoice-card-link-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './invoice-card-link-card.html',
  styleUrl: './invoice-card-link-card.scss',
})
export class InvoiceCardLinkCard {
  readonly invoiceId = input.required<string>();

  private readonly api = inject(InvoiceCardLinkService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  /** « Rembourser » une fois par intention : un double clic ne rembourse pas deux fois. */
  private readonly intents = new GestureIntents();

  protected readonly canWrite = computed(() => this.permissions.can('b2b_accounting:write'));

  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<InvoiceCardLinkView | null>(null);
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly standing = computed(() => {
    const view = this.view();
    return view === null ? null : cardLinkStanding(view);
  });

  protected readonly subtitle = computed(() => {
    const view = this.view();
    switch (this.standing()) {
      case 'live':
        return 'Ouvert jusqu’au règlement';
      case 'settled':
        return view?.settledOn ? `Réglée par carte le ${day(view.settledOn)}` : 'Réglée par carte';
      case 'revoked':
        return 'Aucun lien ouvert';
      case null:
        return '';
    }
  });

  protected readonly overpaid = computed(() => {
    const cents = this.view()?.overpaidCents ?? 0;
    return cents > 0 ? euros(cents) : null;
  });

  protected readonly canRevoke = computed(
    () => this.canWrite() && !this.busy() && this.reason().trim() !== '',
  );

  constructor() {
    effect(() => {
      const id = this.invoiceId();
      untracked(() => void this.load(id));
    });
  }

  protected async load(invoiceId: string = this.invoiceId()): Promise<void> {
    this.state.set('loading');
    try {
      this.view.set(await this.api.read(invoiceId));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async copy(): Promise<void> {
    const url = this.view()?.url ?? null;
    if (url !== null) {
      await copyLink(url, this.notify);
    }
  }

  protected async revoke(): Promise<void> {
    if (!this.canRevoke()) {
      return;
    }
    const id = this.invoiceId();
    const reason = this.reason().trim();
    await this.act(
      () => this.api.revoke(id, reason),
      'Lien révoqué.',
      'La révocation a été refusée.',
    );
  }

  protected async reopen(): Promise<void> {
    const id = this.invoiceId();
    await this.act(() => this.api.reopen(id), 'Lien rouvert.', 'La réouverture a été refusée.');
  }

  protected async refund(): Promise<void> {
    const id = this.invoiceId();
    const subject = `refund:${id}`;
    await this.act(
      async () => {
        await this.api.refundOverpayment(id, this.intents.keyFor(subject));
        this.intents.done(subject);
      },
      'Remboursement du trop-perçu demandé.',
      'Le remboursement a été refusé.',
    );
  }

  /** Un geste : son refus reste dans la carte avec les mots du serveur ; un succès relit, puis le dit. */
  private async act(gesture: () => Promise<void>, said: string, fallback: string): Promise<void> {
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await gesture();
      this.reason.set('');
      // Relu sans repasser par « chargement » : la carte reste à l'écran.
      this.view.set(await this.api.read(this.invoiceId()));
      this.notify.success(said);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, fallback));
    } finally {
      this.busy.set(false);
    }
  }
}
