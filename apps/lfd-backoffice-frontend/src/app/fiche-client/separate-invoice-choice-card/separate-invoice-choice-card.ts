import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SeparateInvoiceChoiceView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { frenchDay } from '../../comptes-clients/kbis-age-wording';
import { parisToday } from '../../shared/paris-today';
import { informationTabParams } from '../informations/information-tabs';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * **« Facture à part »** — ce client peut-il demander, au panier, une facture
 * séparée pour une commande au compte ?
 *
 * Le choix s'ouvre sur la fiche de celui qui reçoit les factures. Sur une
 * société payée par son principal, la carte renvoie à lui ; elle garde la seule
 * fermeture d'un réglage resté ouvert, pour qu'il ne reprenne pas effet le jour
 * où la société paie de nouveau les siennes. De même pour un de nos restaurants,
 * qui commande sans facture.
 */
@Component({
  selector: 'app-separate-invoice-choice-card',
  imports: [
    RouterLink,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './separate-invoice-choice-card.html',
  styleUrl: './separate-invoice-choice-card.scss',
})
export class SeparateInvoiceChoiceCard {
  private readonly companies = inject(AdminCompaniesService);

  readonly companyId = input.required<string>();
  /** Le droit d'écrire la fiche (`b2b_companies:write`). */
  readonly canManage = input(false);

  protected readonly billingTab = informationTabParams('billing');

  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<SeparateInvoiceChoiceView | null>(null);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Fermer se peut toujours ; ouvrir, seulement sur qui reçoit et paie ses factures. */
  protected readonly canChange = computed(() => {
    const view = this.view();
    return (
      this.canManage() && view !== null && (view.enabled || (view.payer === null && !view.inHouse))
    );
  });

  /** « Réglé le 01/12/2026 par Camille Rousseau (commercial). » — vide, jamais réglé. */
  protected readonly recordedLine = computed(() => {
    const view = this.view();
    if (view === null || view.recordedAt === null) {
      return '';
    }
    const { recordedBy } = view;
    const role = recordedBy === null || recordedBy.role === '' ? '' : ` (${recordedBy.role})`;
    const by =
      recordedBy === null || recordedBy.name === '' ? '' : ` par ${recordedBy.name}${role}`;
    return `Réglé le ${frenchDay(parisToday(new Date(view.recordedAt)))}${by}.`;
  });

  constructor() {
    effect(() => {
      const id = this.companyId();
      untracked(() => void this.load(id));
    });
  }

  protected async load(companyId: string = this.companyId()): Promise<void> {
    this.state.set('loading');
    this.view.set(null);
    this.refusal.set(null);
    await this.read(companyId);
  }

  /** Pose l'état inverse, puis relit : la carte ne montre que ce que le serveur dit. */
  protected async toggle(): Promise<void> {
    const view = this.view();
    if (view === null || !this.canChange() || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.companies.setSeparateInvoiceChoice(view.companyId, { enabled: !view.enabled });
    } catch (error) {
      if (this.companyId() === view.companyId) {
        this.refusal.set(httpErrorMessage(error, 'Le réglage n’a pas été enregistré.'));
      }
    }
    // Après un refus aussi : il dit souvent que la fiche a changé entre-temps.
    await this.read(view.companyId);
    this.saving.set(false);
  }

  /** Une réponse arrivée après un changement de client est ignorée. */
  private async read(companyId: string): Promise<void> {
    try {
      const view = await this.companies.separateInvoiceChoice(companyId);
      if (this.companyId() === companyId) {
        this.view.set(view);
        this.state.set('ready');
      }
    } catch {
      if (this.companyId() === companyId) {
        this.view.set(null);
        this.state.set('error');
      }
    }
  }
}
