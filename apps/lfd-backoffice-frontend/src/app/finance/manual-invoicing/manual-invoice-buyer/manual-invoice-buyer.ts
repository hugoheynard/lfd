import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { companyDisplayName } from '@lfd/contracts';
import type { OneOffBuyerView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldTextareaComponent,
  FoldViewToggleComponent,
  type FoldSelectOption,
  type FoldViewToggleOption,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import type { AdminCompany } from '../../../comptes-clients/admin-company';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import {
  blankNewBuyer,
  type BuyerDraft,
  type BuyerMode,
  type NewBuyerDraft,
} from '../manual-invoice-issue';
import { ManualInvoicesService } from '../manual-invoices.service';

const COMPANY_MODE: FoldViewToggleOption = { value: 'company', label: 'Client avec compte' };
const ONE_OFF_MODES: readonly FoldViewToggleOption[] = [
  { value: 'one_off_existing', label: 'Déjà facturé, sans compte' },
  { value: 'one_off_new', label: 'Nouveau, sans compte' },
];

/** L'application où ces clients ont leur compte : la liste ne lit que ceux-là. */
const COMPANY_SOURCE_LABEL = 'La Folie Coffee';

const KIND_OPTIONS: readonly FoldSelectOption<NewBuyerDraft['kind']>[] = [
  { value: 'business', label: 'Un professionnel' },
  { value: 'person', label: 'Un particulier' },
];

const LEDGER_OPTIONS: readonly FoldSelectOption<NewBuyerDraft['ledgerChoice']>[] = [
  { value: 'common', label: 'Clients divers (compte commun)' },
  { value: 'own', label: 'Un code à lui, proposé depuis son nom' },
];

/** Un acheteur ponctuel déjà nommé ailleurs (le détail d'un devis), avant toute recherche. */
export interface KnownOneOffBuyer {
  readonly id: string;
  readonly name: string;
  readonly kind: 'business' | 'person';
}

/** La valeur d'un segment → le mode, sans transtypage. */
function modeOf(value: string): BuyerMode | null {
  switch (value) {
    case 'company':
    case 'one_off_existing':
    case 'one_off_new':
      return value;
    default:
      return null;
  }
}

function kindLabel(kind: KnownOneOffBuyer['kind']): string {
  return kind === 'person' ? 'particulier' : 'pro';
}

/**
 * **L'acheteur d'une facture libre** (`plan-facture-libre.md`, § 2.3, § 2.10,
 * § 2.12 septies) : un client de l'annuaire, un acheteur ponctuel déjà saisi
 * — le même payeur, son choix comptable et son code —, ou un nouveau, pro ou
 * particulier, avec son compte : « clients divers » ou un code à lui, et
 * son adresse e-mail, facultative — celle où part sa facture. Un ponctuel
 * repris garde la sienne.
 *
 * Les clients sont lus sous `b2b_companies:read` : sans ce droit, le choix
 * « client avec compte » n'est pas offert. Les ponctuels se cherchent dans
 * l'entité choisie. Le SIREN, la TVA et la forme d'un pro sont jugés par le
 * serveur, qui nomme son refus.
 */
@Component({
  selector: 'app-manual-invoice-buyer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldTextareaComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './manual-invoice-buyer.html',
  styleUrl: './manual-invoice-buyer.scss',
})
export class ManualInvoiceBuyer {
  private readonly api = inject(ManualInvoicesService);
  private readonly companiesApi = inject(AdminCompaniesService);

  readonly buyer = model.required<BuyerDraft>();
  readonly legalEntityId = input<string | null>(null);
  /** Lire les comptes clients (`b2b_companies:read`). */
  readonly canCompanies = input(false);
  /**
   * L'acheteur ponctuel déjà choisi, tel que l'appelant le connaît : son nom
   * s'affiche d'emblée, sans attendre une recherche.
   */
  readonly knownOneOff = input<KnownOneOffBuyer | null>(null);

  protected readonly kindOptions = KIND_OPTIONS;
  protected readonly ledgerOptions = LEDGER_OPTIONS;

  protected readonly modes = computed(() =>
    this.canCompanies() ? [COMPANY_MODE, ...ONE_OFF_MODES] : ONE_OFF_MODES,
  );

  private readonly companies = signal<readonly AdminCompany[]>([]);
  protected readonly loadingCompanies = signal(false);
  protected readonly companiesError = signal<string | null>(null);
  private companiesLoaded = false;

  protected readonly companyOptions = computed(() =>
    this.companies()
      .map((company) => ({
        value: company.id,
        label: `${companyDisplayName(company)} (${COMPANY_SOURCE_LABEL})`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr')),
  );

  private readonly found = signal<readonly OneOffBuyerView[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchError = signal<string | null>(null);
  private searchSequence = 0;

  protected readonly oneOffOptions = computed(() => {
    const options = this.found().map((buyer) => ({
      value: buyer.id,
      label: `${buyer.name} · ${kindLabel(buyer.kind)} · ${buyer.addressLines.join(', ')}`,
    }));
    const known = this.knownOneOff();
    return known === null || options.some((option) => option.value === known.id)
      ? options
      : [{ value: known.id, label: `${known.name} · ${kindLabel(known.kind)}` }, ...options];
  });

  /** L'acheteur ponctuel choisi, pour dire son compte avant d'émettre. */
  protected readonly picked = computed(() => {
    const id = this.buyer().oneOffBuyerId;
    return this.found().find((buyer) => buyer.id === id) ?? null;
  });

  constructor() {
    // Les clients ne se lisent que si l'on choisit parmi eux.
    effect(() => {
      if (this.buyer().mode === 'company' && this.canCompanies()) {
        untracked(() => void this.loadCompanies());
      }
    });
  }

  protected setMode(value: string): void {
    const mode = modeOf(value);
    if (mode !== null) {
      this.buyer.update((buyer) => ({ ...buyer, mode }));
    }
  }

  protected setCompany(companyId: string | null): void {
    this.buyer.update((buyer) => ({ ...buyer, companyId }));
  }

  protected setOneOff(oneOffBuyerId: string | null): void {
    this.buyer.update((buyer) => ({ ...buyer, oneOffBuyerId }));
  }

  protected setNew<K extends keyof NewBuyerDraft>(key: K, value: NewBuyerDraft[K]): void {
    this.buyer.update((buyer) => ({ ...buyer, newBuyer: { ...buyer.newBuyer, [key]: value } }));
  }

  /** Changer de sorte repart d'une saisie vierge : un particulier n'a ni SIREN ni TVA. */
  protected setKind(kind: NewBuyerDraft['kind']): void {
    this.buyer.update((buyer) => ({
      ...buyer,
      newBuyer: {
        ...blankNewBuyer(kind),
        name: buyer.newBuyer.name,
        address: buyer.newBuyer.address,
        countryCode: buyer.newBuyer.countryCode,
        email: buyer.newBuyer.email,
      },
    }));
  }

  protected async loadCompanies(): Promise<void> {
    if (this.companiesLoaded) {
      return;
    }
    this.loadingCompanies.set(true);
    this.companiesError.set(null);
    try {
      this.companies.set(await this.companiesApi.list());
      this.companiesLoaded = true;
    } catch (caught) {
      this.companiesError.set(httpErrorMessage(caught, 'Les comptes clients sont illisibles.'));
    } finally {
      this.loadingCompanies.set(false);
    }
  }

  protected async search(term: string): Promise<void> {
    const text = term.trim();
    const sequence = ++this.searchSequence;
    if (text === '') {
      return;
    }
    this.searching.set(true);
    this.searchError.set(null);
    try {
      const { buyers } = await this.api.searchOneOffBuyers(text, this.legalEntityId());
      if (sequence === this.searchSequence) {
        this.found.set(buyers);
      }
    } catch (caught) {
      if (sequence === this.searchSequence) {
        this.searchError.set(httpErrorMessage(caught, 'La recherche a échoué.'));
      }
    } finally {
      if (sequence === this.searchSequence) {
        this.searching.set(false);
      }
    }
  }
}
