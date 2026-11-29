import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import type {
  ClientOrderingFactsView,
  CounterParticularCard,
  OrderingGridClient,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldSearchComponent,
  FoldStatusBadgeComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ParticularPicker } from '../../../comptoir/particular-picker/particular-picker';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { STATUS_LABELS, type AdminCompany } from '../../../comptes-clients/admin-company';
import { matchesCompanySearch } from '../../../comptes-clients/company-search';
import { clientFacts, NOT_YET_READ, type ClientFact } from '../ordering-client-words';
import { OrderingGridService } from '../ordering-grid.service';

/** Au-delà, on affine la recherche plutôt que de défiler. */
const MAX_RESULTS = 8;

/** Le client regardé, tel que la grille le reçoit. */
export interface ClientChoice {
  readonly label: string;
  readonly client: OrderingGridClient;
}

type Kind = 'company' | 'particular';

/** Le client choisi : son nom, et la lecture qui le décrit. */
interface Chosen {
  readonly label: string;
  readonly read: () => Promise<ClientOrderingFactsView>;
}

/** La lecture de ce que le serveur sait du client choisi. */
type Facts =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly view: ClientOrderingFactsView }
  | { readonly kind: 'refused'; readonly message: string }
  | { readonly kind: 'unread' };

type CompaniesState = 'idle' | 'loading' | 'ready' | 'error';

const KIND_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'company', label: 'Une société' },
  { value: 'particular', label: 'Un particulier' },
];

/**
 * **Voir pour un client** — « Qui commande »
 * (`documentation/commandes/passation/plan-qui-commande-et-comment.md`,
 * § 3.7). On choisit une société (un sous-compte en est une) ou un
 * particulier ; le serveur dit ce qui vaut pour lui
 * (`GET /admin/ordering-grid/…`, sous `b2b_companies:read`), la grille se
 * recalcule par le même `orderingGridOf`, et l'encadré le dit.
 *
 * - La société se cherche comme dans la liste des comptes
 *   (`matchesCompanySearch`, sous `b2b_companies:read`, le droit de la carte).
 * - Le particulier se cherche par le sélecteur du comptoir, sans « Nouvelle
 *   fiche » : sa route demande `b2b_counter:read` et `b2b_place_order:write`,
 *   et sans eux l'onglet n'est pas proposé.
 * - Une lecture en échec dit « non lu » et laisse la grille de principe,
 *   jamais « fermé » ; un 404 ou un 409 dit le message du serveur.
 */
@Component({
  selector: 'app-ordering-client-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldSearchComponent,
    FoldStatusBadgeComponent,
    FoldViewToggleComponent,
    ParticularPicker,
  ],
  templateUrl: './ordering-client-card.html',
  styleUrl: './ordering-client-card.scss',
})
export class OrderingClientCard {
  private readonly api = inject(OrderingGridService);
  private readonly companiesApi = inject(AdminCompaniesService);
  private readonly permissions = inject(PermissionsStore);

  /** Le client regardé ; `null` : la grille de principe. */
  readonly choice = output<ClientChoice | null>();

  protected readonly canSearchParticulars = computed(
    () => this.permissions.can('b2b_counter:read') && this.permissions.can('b2b_place_order:write'),
  );
  protected readonly kindOptions = KIND_OPTIONS;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly notYetRead = NOT_YET_READ;

  protected readonly kind = signal<Kind>('company');
  protected readonly query = signal('');
  protected readonly companiesState = signal<CompaniesState>('idle');
  private readonly companies = signal<readonly AdminCompany[]>([]);

  /** Le client choisi, et ce que le serveur en dit ; `null` : rien de choisi. */
  protected readonly chosen = signal<Chosen | null>(null);
  protected readonly facts = signal<Facts>({ kind: 'loading' });

  protected readonly lines = computed<readonly ClientFact[]>(() => {
    const facts = this.facts();
    return facts.kind === 'ready' ? clientFacts(facts.view) : [];
  });

  /** Le refus du serveur (404, 409), dans ses mots. */
  protected readonly refusal = computed(() => {
    const facts = this.facts();
    return facts.kind === 'refused' ? facts.message : '';
  });

  /** Les sociétés qui répondent à la recherche — rien tant qu'on n'a rien tapé. */
  protected readonly results = computed<readonly AdminCompany[]>(() => {
    const query = this.query().trim();
    return query === ''
      ? []
      : this.companies()
          .filter((company) => matchesCompanySearch(company, query))
          .slice(0, MAX_RESULTS);
  });

  protected chooseKind(value: string): void {
    if (value === 'company' || value === 'particular') {
      this.kind.set(value);
    }
  }

  /** Cherche ; la liste des comptes n'est lue qu'à la première frappe, pas à l'ouverture de la page. */
  protected search(value: string): void {
    this.query.set(value);
    if (this.companiesState() === 'idle' && value.trim() !== '') {
      void this.loadCompanies();
    }
  }

  protected async loadCompanies(): Promise<void> {
    this.companiesState.set('loading');
    try {
      this.companies.set(await this.companiesApi.list());
      this.companiesState.set('ready');
    } catch {
      this.companiesState.set('error');
    }
  }

  protected nameOf(company: AdminCompany): string {
    return company.enseigne.trim() === '' ? company.raisonSociale : company.enseigne;
  }

  protected pickCompany(company: AdminCompany): Promise<void> {
    return this.pick(this.nameOf(company), () => this.api.company(company.id));
  }

  protected pickParticular(card: CounterParticularCard): Promise<void> {
    const name = `${card.firstName} ${card.lastName}`.trim();
    return this.pick(name, () => this.api.particular(card.id));
  }

  /** Revient à la grille de principe. */
  protected clear(): void {
    this.chosen.set(null);
    this.facts.set({ kind: 'loading' });
    this.choice.emit(null);
  }

  /** Relit le client choisi, après un échec. */
  protected retry(): Promise<void> {
    const chosen = this.chosen();
    return chosen === null ? Promise.resolve() : this.read(chosen.label, chosen.read);
  }

  private pick(label: string, read: () => Promise<ClientOrderingFactsView>): Promise<void> {
    this.chosen.set({ label, read });
    return this.read(label, read);
  }

  /** Lit ce que le serveur sait du client ; un échec rend la grille de principe. */
  private async read(label: string, read: () => Promise<ClientOrderingFactsView>): Promise<void> {
    this.facts.set({ kind: 'loading' });
    this.choice.emit(null);
    try {
      const view = await read();
      if (this.chosen()?.read !== read) {
        return;
      }
      this.facts.set({ kind: 'ready', view });
      this.choice.emit({ label, client: view.client });
    } catch (error) {
      if (this.chosen()?.read !== read) {
        return;
      }
      this.facts.set(
        error instanceof HttpErrorResponse && (error.status === 404 || error.status === 409)
          ? { kind: 'refused', message: httpErrorMessage(error, 'Ce client ne peut pas être lu.') }
          : { kind: 'unread' },
      );
    }
  }
}
