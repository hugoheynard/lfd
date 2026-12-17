import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { companyDisplayName } from '@lfd/contracts';
import {
  RESERVED_VISIBILITIES,
  type ArticleReservationView,
  type ReservedVisibility,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldViewToggleComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import type { AdminCompany } from '../../../comptes-clients/admin-company';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { NotifyService } from '../../../notify.service';
import { MadeToOrderService } from '../made-to-order.service';
import { RESERVED_VISIBILITY_LABELS, reservationDate } from '../made-to-order';

/** L'article dont on choisit les comptes. */
export interface MadeToOrderPanelData {
  readonly sku: string;
  readonly name: string;
}

type LoadState = 'loading' | 'ready' | 'error';

/** Un compte de la liste en cours de saisie. */
interface DraftHolder {
  readonly companyId: string;
  readonly name: string;
  /** « depuis le … » — `null` pour un compte ajouté ici, pas encore enregistré. */
  readonly since: string | null;
}

/**
 * **Les comptes d'un article « Certains clients »**
 * (`documentation/catalogue/plan-qui-peut-commander.md`) : qui peut le
 * commander, et ce qu'en voient les autres pros. La fiche du client
 * (« Articles réservés ») fait le même geste, pris par l'autre bout.
 *
 * Règle « Saisir » (demande de Hugo, 2026-10-30) : la saisie reste locale
 * jusqu'à « Enregistrer », qui n'envoie que ce qui a changé ; le panneau se
 * ferme alors sur `true` et la ligne du catalogue relit. Réserver et retirer
 * sont idempotents : réessayer après une panne renvoie tout le reste.
 *
 * ⚠️ `disableClose` : Échap passe par {@link cancel}, qui demande avant de
 * jeter une saisie. La croix de l'en-tête ferme sans demander —
 * `fold-panel-header` n'offre pas de veto (même limite que `image-panel`).
 */
@Component({
  selector: 'app-made-to-order-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldViewToggleComponent,
    RouterLink,
  ],
  host: { '(keydown)': 'onKey($event)' },
  templateUrl: './made-to-order-panel.html',
  styleUrl: './made-to-order-panel.scss',
})
export class MadeToOrderPanel implements FoldPanelContent<MadeToOrderPanelData> {
  static readonly foldPanel: FoldPanelDefaults = { width: 'md', disableClose: true };

  readonly data = input<MadeToOrderPanelData | undefined>();

  private readonly api = inject(MadeToOrderService);
  private readonly companiesApi = inject(AdminCompaniesService);
  private readonly notify = inject(NotifyService);
  private readonly panel = inject(FoldPanelRef);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canEdit = computed(() => this.permissions.can('lfc_made_to_order:write'));
  /** Choisir un compte demande aussi de lire la liste des comptes clients. */
  protected readonly canAdd = computed(
    () => this.canEdit() && this.permissions.can('b2b_companies:read'),
  );
  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<ArticleReservationView | null>(null);
  protected readonly saving = signal(false);
  /** L'échec du dernier enregistrement ; la saisie reste en place. */
  protected readonly saveError = signal<string | null>(null);
  /** « Annuler » avec des changements : on demande avant de jeter. */
  protected readonly leaving = signal(false);

  /** La saisie locale — rien ne part avant « Enregistrer ». */
  protected readonly visibility = signal<ReservedVisibility>('hidden');

  protected readonly holders = signal<readonly DraftHolder[]>([]);

  private readonly companies = signal<readonly AdminCompany[]>([]);
  protected readonly companiesError = signal(false);
  /** Les comptes qu'on peut encore ajouter, par nom. */
  protected readonly companyOptions = computed(() => {
    const taken = new Set(this.holders().map((holder) => holder.companyId));
    return this.companies()
      .filter((company) => !taken.has(company.id))
      .map((company) => ({ value: company.id, label: companyDisplayName(company) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  });

  private readonly added = computed(() => {
    const before = new Set(this.view()?.holders.map((holder) => holder.companyId));
    return this.holders().filter((holder) => !before.has(holder.companyId));
  });
  private readonly removed = computed(() => {
    const kept = new Set(this.holders().map((holder) => holder.companyId));
    return (this.view()?.holders ?? []).filter((holder) => !kept.has(holder.companyId));
  });

  protected readonly visibilityChanged = computed(
    () => this.view() !== null && this.visibility() !== this.view()?.reservedVisibility,
  );
  protected readonly dirty = computed(
    () => this.visibilityChanged() || this.added().length > 0 || this.removed().length > 0,
  );

  protected readonly visibilities: readonly FoldViewToggleOption[] = RESERVED_VISIBILITIES.map(
    (value) => ({ value, label: RESERVED_VISIBILITY_LABELS[value] }),
  );

  constructor() {
    effect(() => {
      const data = this.data();
      if (data !== undefined) {
        void this.load(data.sku);
        void this.loadCompanies();
      }
    });
  }

  protected async load(sku: string): Promise<void> {
    this.state.set('loading');
    try {
      const view = await this.api.ofArticle(sku);
      this.view.set(view);
      this.visibility.set(view.reservedVisibility);
      this.holders.set(
        view.holders.map((holder) => ({
          companyId: holder.companyId,
          name: holder.companyName ?? holder.companyId,
          since: `depuis le ${reservationDate(holder.reservedAt)}${
            holder.reservedByName === null ? '' : ` · ${holder.reservedByName}`
          }`,
        })),
      );
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** La liste des comptes à proposer. Son échec laisse le reste du panneau utilisable. */
  private async loadCompanies(): Promise<void> {
    if (!this.canAdd()) {
      return;
    }
    try {
      this.companies.set(await this.companiesApi.list());
      this.companiesError.set(false);
    } catch {
      this.companiesError.set(true);
    }
  }

  protected add(companyId: string): void {
    const company = this.companyOptions().find((option) => option.value === companyId);
    if (company !== undefined) {
      this.holders.update((holders) => [
        ...holders,
        { companyId, name: company.label, since: null },
      ]);
    }
  }

  protected remove(companyId: string): void {
    this.holders.update((holders) => holders.filter((holder) => holder.companyId !== companyId));
  }

  protected visibilityLabel(visibility: ReservedVisibility): string {
    return RESERVED_VISIBILITY_LABELS[visibility];
  }

  /** La valeur rendue par `fold-view-toggle` est une `string` : on la ramène au domaine. */
  protected pickVisibility(value: string): void {
    const visibility = RESERVED_VISIBILITIES.find((known) => known === value);
    if (visibility !== undefined) {
      this.visibility.set(visibility);
    }
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancel();
    }
  }

  /** N'envoie que ce qui a changé : les comptes ajoutés, les retirés, la visibilité. */
  protected async save(): Promise<void> {
    const data = this.data();
    const current = this.view();
    if (data === undefined || current === null || !this.dirty() || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    try {
      for (const holder of this.added()) {
        await this.api.reserve(data.sku, holder.companyId);
      }
      for (const holder of this.removed()) {
        await this.api.release(data.sku, holder.companyId);
      }
      if (this.visibilityChanged()) {
        const visibility = this.visibility();
        await this.api.setReservedVisibility(data.sku, visibility);
        this.view.update((view) =>
          view === null ? view : { ...view, reservedVisibility: visibility },
        );
      }
      this.notify.success('Comptes enregistrés.');
      this.panel.close(true);
    } catch {
      this.saveError.set(
        "Le réglage n'a pas pu être enregistré. La saisie est conservée : réessayez.",
      );
    } finally {
      this.saving.set(false);
    }
  }

  /** Annuler — sans rien demander s'il n'y a rien à perdre. */
  protected cancel(): void {
    if (this.dirty()) {
      this.leaving.set(true);
      return;
    }
    this.panel.close();
  }

  protected discard(): void {
    this.panel.close();
  }

  protected keepEditing(): void {
    this.leaving.set(false);
  }
}
