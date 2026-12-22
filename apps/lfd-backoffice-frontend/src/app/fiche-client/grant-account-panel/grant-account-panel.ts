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
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldSelectItem,
} from 'fold-ng';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { BillingModeChoice } from '../billing-mode-choice/billing-mode-choice';
import { COLLECTION_MEANS_LABELS } from '../collection-means-choice/collection-means-labels';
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
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './grant-account-panel.html',
  styleUrl: './grant-account-panel.scss',
})
export class GrantAccountPanel {
  private readonly api = inject(AdminCompaniesService);
  private readonly ref = inject(FoldPanelRef<true>);

  readonly data = input<GrantAccountPanelData | undefined>(undefined);

  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<InitialCollectionMeansView | null>(null);
  protected readonly means = signal<CollectionMeansName | null>(null);
  protected readonly mode = signal<InitialBillingMode>({ kind: 'missing' });
  /** Le mode est enregistré avant l'accord : un second essai ne le repose pas. */
  private readonly modeSaved = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly title = computed(() =>
    this.data()?.onAccount === true
      ? 'Confirmer le moyen de paiement'
      : 'Accorder le paiement au compte',
  );
  protected readonly action = computed(() =>
    this.data()?.onAccount === true ? 'Confirmer' : 'Accorder',
  );

  protected readonly options = computed((): readonly FoldSelectItem<CollectionMeansName>[] =>
    (this.view()?.choices ?? []).map((value) => ({
      value,
      label: COLLECTION_MEANS_LABELS[value],
    })),
  );

  /** Le moyen qu'il avait déjà : dit, jamais coché. */
  protected readonly last = computed(() => {
    const labels = (this.view()?.chosen ?? []).map((entry) => COLLECTION_MEANS_LABELS[entry.means]);
    return labels.length === 0 ? null : [...new Set(labels)].join(', ');
  });

  /** Il manque des moyens : la comptabilité les pose, et l'écran dit pourquoi. */
  protected readonly restricted = computed(() => {
    const view = this.view();
    return view !== null && view.requiresChoice && view.choices.length <= 1;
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
      this.view.set(await this.api.initialCollectionMeans(companyId));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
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
    if (data.onAccount && means !== null) {
      await this.api.confirmCollectionMeans(data.companyId, means);
      return;
    }
    await this.api.grantTerms(data.companyId, [ACCOUNT_TERM], data.revision, means);
  }

  protected close(): void {
    this.ref.close();
  }
}
