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
import type { InitialCollectionMeansView } from '@lfd/backoffice-contracts';
import type { CollectionMeansName, DeferredTerm } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldSelectItem,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { BillingModeChoice } from '../billing-mode-choice/billing-mode-choice';
import { COLLECTION_MEANS_LABELS } from '../collection-means-choice/collection-means-labels';
import { PayerCollectionMeansService } from '../facturation/payer-collection-means.service';
import {
  type InitialBillingMode,
  initialBillingModeMissing,
} from '../facturation/initial-billing-mode';

export interface GrantAccountPanelData {
  readonly companyId: string;
  readonly companyName: string;
  /** La révision de la fiche lue : un accord décidé sur une fiche périmée est refusé. */
  readonly revision: number | null;
  /** Déjà au compte : on confirme seulement son moyen. */
  readonly onAccount: boolean;
}

type LoadState = 'loading' | 'ready' | 'error';

const ACCOUNT_TERM: DeferredTerm = 'monthly';

/**
 * **Accorder le paiement au compte**, ou confirmer le moyen d'un client qui l'a
 * déjà (`documentation/comptabilite/plan-paiement-au-compte-en-procedure.md`) :
 * comment il règle, puis à quel rythme on le facture. Rien n'est coché
 * d'avance — c'est ce qui rend le choix explicite.
 *
 * Le panneau n'offre que les moyens que le serveur accepterait ; l'accord et son
 * moyen partent ensemble, et un refus s'affiche tel quel.
 */
@Component({
  selector: 'app-grant-account-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BillingModeChoice,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './grant-account-panel.html',
  styleUrl: './grant-account-panel.scss',
})
export class GrantAccountPanel {
  private readonly api = inject(AdminCompaniesService);
  private readonly accounting = inject(PayerCollectionMeansService);
  private readonly permissions = inject(PermissionsStore);
  private readonly ref = inject(FoldPanelRef<true>);

  readonly data = input<GrantAccountPanelData | undefined>(undefined);

  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<InitialCollectionMeansView | null>(null);
  protected readonly means = signal<CollectionMeansName | null>(null);
  /** Les entités où la comptabilité pose le moyen, et les moyens qu'elle seule peut y poser. */
  private readonly entityIds = signal<readonly string[]>([]);
  private readonly accountingMeans = signal<readonly CollectionMeansName[]>([]);
  protected readonly reason = signal('');
  protected readonly mode = signal<InitialBillingMode>({ kind: 'missing' });
  /** Le mode est enregistré avant l'accord : un second essai ne le repose pas. */
  private readonly modeSaved = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly title = computed(() =>
    this.data()?.onAccount === true
      ? 'Choisir le moyen de paiement'
      : 'Accorder le paiement au compte',
  );
  protected readonly action = computed(() =>
    this.data()?.onAccount === true ? 'Enregistrer' : 'Accorder',
  );

  protected readonly options = computed((): readonly FoldSelectItem<CollectionMeansName>[] =>
    [...(this.view()?.choices ?? []), ...this.accountingMeans()].map((value) => ({
      value,
      label: COLLECTION_MEANS_LABELS[value],
    })),
  );

  /**
   * Ce moyen-là se pose sous le droit de la comptabilité : le client a déjà
   * commandé au compte ou signé un mandat. Il demande un motif, gardé au journal.
   */
  protected readonly byAccounting = computed(() => {
    const means = this.means();
    return means !== null && this.accountingMeans().includes(means);
  });

  /** Le moyen qu'il avait déjà : dit, jamais coché. */
  protected readonly last = computed(() => {
    const labels = (this.view()?.chosen ?? []).map((entry) => COLLECTION_MEANS_LABELS[entry.means]);
    return labels.length === 0 ? null : [...new Set(labels)].join(', ');
  });

  /** Il manque des moyens, et ce n'est pas à cet utilisateur de les poser : l'écran le dit. */
  protected readonly restricted = computed(() => {
    const view = this.view();
    return view !== null && view.requiresChoice && this.options().length <= 1;
  });

  /**
   * Le rythme se choisit avec le premier moyen seulement. Un moyen déjà posé peut
   * être programmé, et le serveur refuse alors tout changement de mode : l'exiger
   * bloquerait l'accord. La fiche règle le mode sur la même carte.
   */
  protected readonly asksMode = computed(
    () => this.data()?.onAccount === false && this.view()?.chosen.length === 0,
  );

  /** Ce qui retient l'enregistrement, en une phrase ; `null` : rien. */
  protected readonly blocker = computed<string | null>(() => {
    const view = this.view();
    if (view === null) {
      return 'Lecture en cours.';
    }
    if (view.requiresChoice && this.means() === null) {
      return 'Choisissez comment ce client règle.';
    }
    if (this.byAccounting() && this.reason().trim() === '') {
      return 'Dites pourquoi, en une phrase.';
    }
    return this.asksMode() && !this.modeSaved() && initialBillingModeMissing(this.mode())
      ? 'Choisissez le mode de facturation.'
      : null;
  });

  constructor() {
    effect(() => {
      const companyId = this.data()?.companyId;
      if (companyId !== undefined) {
        untracked(() => void this.load(companyId));
      }
    });
  }

  protected async load(companyId = this.data()?.companyId): Promise<void> {
    if (companyId === undefined) {
      return;
    }
    this.state.set('loading');
    try {
      const view = await this.api.initialCollectionMeans(companyId);
      await this.loadAccounting(companyId, view);
      this.view.set(view);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Avec le droit de la comptabilité, rien de choisi encore : ses moyens s'offrent aussi. */
  private async loadAccounting(companyId: string, view: InitialCollectionMeansView): Promise<void> {
    const allowed =
      this.permissions.can('b2b_collection_means:write') &&
      this.permissions.can('b2b_accounting:read');
    if (!allowed || !view.requiresChoice || view.chosen.length > 0) {
      return;
    }
    const { entities } = await this.api.initialBillingMode(companyId);
    const [first] = entities;
    if (first === undefined) {
      return;
    }
    const { allowedMeans } = await this.accounting.get(first.id, companyId);
    this.entityIds.set(entities.map((entity) => entity.id));
    this.accountingMeans.set(allowedMeans.filter((means) => !view.choices.includes(means)));
  }

  protected async submit(): Promise<void> {
    const data = this.data();
    if (data === undefined || this.blocker() !== null || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.saveMode(data.companyId);
      await this.saveMeans(data);
      this.ref.close(true);
    } catch (caught) {
      const why = httpErrorMessage(caught, 'Le paiement au compte n’a pas pu être enregistré.');
      this.error.set(
        this.modeSaved() ? `Le mode de facturation est enregistré, mais : ${why}` : why,
      );
    } finally {
      this.saving.set(false);
    }
  }

  private async saveMode(companyId: string): Promise<void> {
    const mode = this.mode();
    if (!this.asksMode() || mode.kind !== 'chosen' || this.modeSaved()) {
      return;
    }
    await this.api.setInitialBillingMode(companyId, {
      legalEntityId: mode.legalEntityId,
      mode: mode.mode,
    });
    this.modeSaved.set(true);
  }

  private async saveMeans(data: GrantAccountPanelData): Promise<void> {
    const means = this.means();
    if (means !== null && this.byAccounting()) {
      const reason = this.reason().trim();
      for (const entityId of this.entityIds()) {
        await this.accounting.set(entityId, data.companyId, { means, reason });
      }
      if (data.onAccount) {
        return;
      }
    } else if (data.onAccount && means !== null) {
      await this.api.confirmCollectionMeans(data.companyId, means);
      return;
    }
    await this.api.grantTerms(data.companyId, [ACCOUNT_TERM], data.revision, means);
  }

  protected close(): void {
    this.ref.close();
  }
}
