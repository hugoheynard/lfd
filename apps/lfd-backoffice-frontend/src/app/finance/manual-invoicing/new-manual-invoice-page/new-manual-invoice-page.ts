import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import {
  FoldAsideLayoutComponent,
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { OUTSIDE_LEDGER_ACTIVITY_ID, UNCLASSIFIED_ACTIVITY_ID } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { EventsService } from '../../../evenements/events.service';
import { billableBuyerOf, BillableArticlesService } from '../billable-articles.service';
import { BillablePrices, withPrices } from '../billable-prices';
import { eventQuotePrefill, type EventQuotePrefill } from '../event-quote-prefill';
import { ManualInvoiceAdjustments } from '../manual-invoice-adjustments/manual-invoice-adjustments';
import {
  ManualInvoiceBuyer,
  type KnownOneOffBuyer,
} from '../manual-invoice-buyer/manual-invoice-buyer';
import {
  blankLine,
  calculationOf,
  NO_DISCOUNT,
  type DraftDiscount,
  type DraftEntry,
  type DraftFee,
} from '../manual-invoice-draft';
import { narrowingActivityOf } from '../ledger-choice';
import { LedgerChoiceCards } from '../ledger-choice-cards/ledger-choice-cards';
import { ManualInvoiceEntries } from '../manual-invoice-entries/manual-invoice-entries';
import { parisDay } from '../manual-invoice-format';
import {
  blankNewBuyer,
  issueOf,
  type BuyerDraft,
  type PaymentChoice,
} from '../manual-invoice-issue';
import { ManualInvoiceAccountTerms } from '../manual-invoice-account-terms';
import { ManualInvoiceEntitySettings } from '../manual-invoice-entity-settings';
import { ManualInvoiceReferenceLists } from '../manual-invoice-reference-lists';
import { ManualInvoicePreviewScheduler } from '../manual-invoice-preview';
import { ManualInvoicePreviewCard } from '../manual-invoice-preview-card/manual-invoice-preview-card';
import { ManualInvoiceSettlement } from '../manual-invoice-settlement/manual-invoice-settlement';
import { ManualInvoiceSubmission } from '../manual-invoice-submission';
import { ManualInvoicesService } from '../manual-invoices.service';
import {
  knownOneOffOf,
  quoteFieldsOf,
  quotePayloadOf,
  type QuoteFields,
} from '../manual-quote-entry';
import { ManualQuotesService } from '../manual-quotes.service';

export { PREVIEW_DELAY_MS } from '../manual-invoice-preview';

/** Ce que la saisie deviendra : un devis, ou une facture tout de suite. */
const KINDS: readonly FoldViewToggleOption[] = [
  { value: 'quote', label: 'Devis' },
  { value: 'invoice', label: 'Facture' },
];

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Comptabilité › Factures libres › Nouvelle** (`plan-facture-libre.md`,
 * § 2.3 à § 2.12 septies) : l'entité, l'acheteur, les lignes et
 * leurs groupes, les remises, la livraison et les frais, le moyen, la date
 * de livraison.
 *
 * 🔴 **Aucun montant n'est calculé ici.** Les totaux sont ceux de l'aperçu
 * (`POST …/manual-invoices/preview`), demandé {@link PREVIEW_DELAY_MS} ms
 * après la dernière frappe : la même arithmétique que l'émission. Un refus
 * de l'aperçu s'affiche tel que le serveur le dit.
 *
 * « Émettre » passe par une confirmation (une facture émise ne se retire pas)
 * et par la clé d'intention de son contenu : un double clic n'émet qu'une
 * facture, une saisie modifiée est une intention neuve. Puis le détail
 * s'ouvre.
 */
@Component({
  selector: 'app-new-manual-invoice-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldAsideLayoutComponent,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
    LedgerChoiceCards,
    ManualInvoiceAdjustments,
    ManualInvoiceBuyer,
    ManualInvoiceEntries,
    ManualInvoicePreviewCard,
    ManualInvoiceSettlement,
  ],
  templateUrl: './new-manual-invoice-page.html',
  styleUrl: './new-manual-invoice-page.scss',
})
export class NewManualInvoicePage {
  /** `quote` : la saisie d'un devis (route `data`), sans échéance, avec sa validité. */
  readonly mode = input<'invoice' | 'quote'>('invoice');
  /** Le brouillon de devis à modifier (`/finance/devis/:id/modifier`) ; absent : une saisie neuve. */
  readonly id = input<string | undefined>(undefined);

  /** `?evenement=` : le devis de cet événement, prérempli de ses commandes, puis rattaché. */
  readonly evenement = input<string | undefined>(undefined);

  private readonly api = inject(ManualInvoicesService);
  private readonly articlesApi = inject(BillableArticlesService);
  private readonly events = inject(EventsService);
  private readonly quotesApi = inject(ManualQuotesService);
  private readonly permissions = inject(PermissionsStore);
  private readonly submission = new ManualInvoiceSubmission();
  private readonly previewer = new ManualInvoicePreviewScheduler((payload) =>
    this.api.preview(payload),
  );

  protected readonly canCompanies = computed(() => this.permissions.can('b2b_companies:read'));

  /** Le tarif d'un client se lit sous `b2b_pricing:read` ; un ponctuel n'en a pas. */
  private readonly canPricing = computed(() => this.permissions.can('b2b_pricing:read'));

  protected readonly loadState = signal<LoadState>('loading');
  protected readonly loadError = signal<string | null>(null);
  private readonly entitySettings = new ManualInvoiceEntitySettings();
  protected readonly settingsError = this.entitySettings.error;
  protected readonly dueDays = this.entitySettings.dueDays;
  protected readonly accountTerms = new ManualInvoiceAccountTerms();
  protected readonly validityDays = this.entitySettings.validityDays;

  protected readonly legalEntityId = signal<string | null>(null);
  protected readonly buyer = signal<BuyerDraft>({
    mode: 'one_off_new',
    companyId: null,
    oneOffBuyerId: null,
    newBuyer: blankNewBuyer('business'),
  });
  /** Le choix comptable : à ranger plus tard, une activité, ou hors circuits. */
  protected readonly ledgerChoice = signal<string>(UNCLASSIFIED_ACTIVITY_ID);
  /**
   * L'activité transmise. Un devis neuf n'en choisit pas : elle porte sur la
   * facture, et se choisit en transformant le devis (Hugo, 2026-12-29). Un
   * brouillon rouvert garde celle qu'il a.
   */
  private readonly activityId = computed(() =>
    this.isQuote() && this.id() === undefined ? UNCLASSIFIED_ACTIVITY_ID : this.ledgerChoice(),
  );
  protected readonly outsideLedger = computed(
    () => this.activityId() === OUTSIDE_LEDGER_ACTIVITY_ID,
  );
  protected readonly entries = signal<readonly DraftEntry[]>([
    { kind: 'line', line: blankLine('first') },
  ]);
  protected readonly documentDiscount = signal<DraftDiscount>(NO_DISCOUNT);
  protected readonly delivery = signal('');
  protected readonly fees = signal<readonly DraftFee[]>([]);
  protected readonly paymentChoice = signal<string>('transfer');
  protected readonly dueOn = signal('');
  protected readonly deliveredOn = signal(parisDay(new Date()));
  protected readonly deliveredUntil = signal('');
  protected readonly deliveryAddress = signal('');
  /** La validité d'un devis ; vide : celle de l'entité. */
  protected readonly validUntil = signal('');
  protected readonly kinds = KINDS;
  /**
   * La route dit par quoi l'on commence ; la bascule change de pièce sans rien
   * perdre de la saisie : c'est la même, à l'échéance et à la validité près.
   */
  protected readonly kind = linkedSignal<string>(() => this.mode());
  protected readonly isQuote = computed(() => this.kind() === 'quote');
  /** Un brouillon rouvert passe en facture depuis sa fiche ; un événement n'attend qu'un devis. */
  protected readonly canSwitch = computed(
    () => this.id() === undefined && this.forEvent() === null,
  );
  protected readonly pageTitle = computed(() =>
    this.isQuote()
      ? this.id() === undefined
        ? 'Nouveau devis'
        : 'Modifier le devis'
      : 'Nouvelle facture libre',
  );
  /** L'événement dont on fait le devis ; `null` pour une saisie ordinaire. */
  protected readonly forEvent = signal<EventQuotePrefill | null>(null);
  /** Le ponctuel du brouillon ouvert, nommé d'emblée dans la liste des acheteurs. */
  protected readonly knownOneOff = signal<KnownOneOffBuyer | null>(null);

  protected readonly preview = this.previewer.preview;
  protected readonly issuing = this.submission.issuing;
  protected readonly issueError = this.submission.error;

  private readonly lists = new ManualInvoiceReferenceLists(
    computed(() => narrowingActivityOf(this.activityId())),
  );
  protected readonly activities = this.lists.activities;
  protected readonly entityOptions = this.lists.entityOptions;
  protected readonly rates = this.lists.rates;
  protected readonly activityArticles = this.lists.activityArticles;
  /** L'acheteur tarifé ; `null` : pas choisi, ou son tarif ne se lit pas sous ces droits. */
  protected readonly pricedBuyer = computed(() => {
    const buyer = billableBuyerOf(this.buyer());
    return buyer?.kind === 'company' && !this.canPricing() ? null : buyer;
  });
  protected readonly pricingHidden = computed(
    () => this.buyer().mode === 'company' && !this.canPricing(),
  );
  private readonly prices = new BillablePrices(
    (buyer, lines) => this.articlesApi.prices(buyer, lines),
    (answer) => {
      this.entries.update((entries) => withPrices(entries, answer));
    },
  );
  protected readonly pricesError = this.prices.error;
  private readonly billedCompanyId = computed(() =>
    this.buyer().mode === 'company' ? this.buyer().companyId : null,
  );
  protected readonly buyerIsCompany = computed(() => this.buyer().mode === 'company');
  /** « Au compte » encaisserait seul : jamais hors circuits. */
  protected readonly offersAccount = computed(() => this.buyerIsCompany() && !this.outsideLedger());
  /**
   * « Au compte » est choisi, mais le serveur le refuse à ce client. L'émission
   * attend un autre choix : jamais un virement que l'écran n'a pas montré.
   */
  private readonly accountBlocked = computed(
    () =>
      this.paymentChoice() === 'on_account' &&
      !this.isQuote() &&
      (this.accountTerms.terms()?.refusal ?? null) !== null,
  );
  private readonly payment = computed<PaymentChoice>(() => {
    const choice = this.paymentChoice();
    return choice === 'offered' || choice === 'on_account' ? choice : 'transfer';
  });
  protected readonly offered = computed(() => this.payment() === 'offered');

  private readonly calculation = computed(() =>
    calculationOf({
      activityId: this.activityId() === UNCLASSIFIED_ACTIVITY_ID ? null : this.activityId(),
      entries: this.entries(),
      documentDiscount: this.offered() ? NO_DISCOUNT : this.documentDiscount(),
      delivery: this.offered() ? '' : this.delivery(),
      fees: this.offered() ? [] : this.fees(),
      offered: this.offered(),
    }),
  );

  protected readonly issue = computed(() =>
    issueOf({
      legalEntityId: this.legalEntityId(),
      buyer: this.buyer(),
      payment: { choice: this.payment(), dueOn: this.dueOn() },
      delivery: {
        deliveredOn: this.deliveredOn(),
        deliveredUntil: this.deliveredUntil(),
        address: this.deliveryAddress(),
      },
      calculation: this.calculation(),
    }),
  );

  /** Ce qui manque encore pour émettre ; `null` quand tout y est. */
  protected readonly missing = computed(() => {
    if (this.accountBlocked()) {
      return '« Au compte » n’est pas possible ici : choisissez un autre moyen de paiement.';
    }
    const issue = this.issue();
    return issue.ok ? null : issue.problem;
  });

  protected readonly canIssue = computed(
    () =>
      this.issue().ok &&
      !this.accountBlocked() &&
      this.preview().state === 'ready' &&
      !this.prices.pending() &&
      this.pricesError() === null &&
      !this.issuing(),
  );

  constructor() {
    void this.load();
    effect(() => {
      const calculation = this.calculation();
      untracked(() => {
        this.previewer.schedule(calculation);
      });
    });
    effect(() => {
      const buyer = this.pricedBuyer();
      const entries = this.entries();
      if (this.loadState() === 'ready') {
        untracked(() => {
          this.prices.schedule(buyer, entries);
        });
      }
    });
    effect(() => {
      const id = this.legalEntityId();
      if (id !== null) {
        untracked(() => void this.applySettings(id));
      }
    });
    // Sa carte disparaît (acheteur ponctuel, hors circuits) : le virement se
    // sélectionne à l'écran, avec son échéance, au lieu de partir sans se voir.
    effect(() => {
      if (this.loadState() === 'ready' && !this.offersAccount()) {
        this.paymentChoice.update((choice) => (choice === 'on_account' ? 'transfer' : choice));
      }
    });
    effect(() => {
      const id = this.legalEntityId();
      const companyId = this.billedCompanyId();
      untracked(() => void this.accountTerms.read(id, companyId));
    });
  }

  protected async load(): Promise<void> {
    this.loadState.set('loading');
    this.loadError.set(null);
    try {
      const { soleEntityId } = await this.lists.load();
      const quoteId = this.id();
      if (this.isQuote() && quoteId !== undefined) {
        const quote = await this.quotesApi.one(quoteId);
        this.applyQuote(quoteFieldsOf(quote.payload));
        this.knownOneOff.set(knownOneOffOf(quote));
        this.prices.adopt(this.pricedBuyer(), this.entries());
      }
      await this.prefillFromEvent();
      if (this.legalEntityId() === null) {
        this.legalEntityId.set(soleEntityId);
      }
      if (this.canCompanies() && this.id() === undefined && this.forEvent() === null) {
        this.buyer.update((buyer) => ({ ...buyer, mode: 'company' }));
      }
      this.loadState.set('ready');
    } catch (caught) {
      this.loadError.set(
        httpErrorMessage(caught, 'Les entités, les taux ou les articles sont illisibles.'),
      );
      this.loadState.set('error');
    }
  }

  protected async emit(): Promise<void> {
    const issue = this.issue();
    if (!issue.ok || !this.canIssue()) {
      return;
    }
    if (this.isQuote()) {
      const payload = quotePayloadOf(issue.value, this.validUntil());
      const eventId = this.evenement();
      if (eventId !== undefined && this.forEvent() !== null) {
        await this.submission.saveEventQuote(eventId, payload);
      } else {
        await this.submission.saveQuote(this.id(), payload);
      }
      return;
    }
    await this.submission.issueInvoice(issue.value);
  }

  /** Le moyen par défaut de l'entité choisie, sauf sur un brouillon rouvert. */
  private async applySettings(legalEntityId: string): Promise<void> {
    const choice = await this.entitySettings.read(legalEntityId, () => this.legalEntityId());
    if (choice !== null && this.id() === undefined && this.forEvent() === null) {
      this.paymentChoice.set(choice);
    }
  }

  /** Un événement sans client, ou interne, ne préremplit rien : la saisie reste ordinaire. */
  private async prefillFromEvent(): Promise<void> {
    const eventId = this.evenement();
    if (!this.isQuote() || this.id() !== undefined || eventId === undefined) {
      return;
    }
    const prefill = eventQuotePrefill(await this.events.detail(eventId));
    this.forEvent.set(prefill);
    if (prefill !== null) {
      this.buyer.set(prefill.buyer);
      this.entries.set(prefill.entries);
      this.paymentChoice.set(prefill.paymentChoice);
      this.deliveredOn.set(prefill.deliveredOn);
      this.deliveredUntil.set(prefill.deliveredUntil);
      this.deliveryAddress.set(prefill.deliveryAddress);
    }
  }

  /** Un brouillon gardé, remis dans les champs. */
  private applyQuote(fields: QuoteFields): void {
    this.legalEntityId.set(fields.legalEntityId);
    this.ledgerChoice.set(fields.activityId ?? UNCLASSIFIED_ACTIVITY_ID);
    this.buyer.set(fields.buyer);
    this.entries.set(fields.entries);
    this.documentDiscount.set(fields.documentDiscount);
    this.delivery.set(fields.delivery);
    this.fees.set(fields.fees);
    this.paymentChoice.set(fields.paymentChoice);
    this.deliveredOn.set(fields.deliveredOn);
    this.deliveredUntil.set(fields.deliveredUntil);
    this.deliveryAddress.set(fields.deliveryAddress);
    this.validUntil.set(fields.validUntil);
  }
}
