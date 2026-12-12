import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { LegalEntityRecordView } from '@lfd/contracts';
import type {
  AccountingActivityView,
  IssueManualInvoicePayload,
  ManualInvoiceArticleView,
  ManualInvoiceCalculationView,
  PreviewManualInvoicePayload,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTextareaComponent,
  FoldViewToggleComponent,
  type FoldSelectOption,
  type FoldViewToggleOption,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ratePercent } from '../../../comptabilite/invoice-dossier-format';
import { LegalEntityRecordsService } from '../../../comptabilite/legal-entity-records.service';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import {
  blankLine,
  calculationOf,
  NO_DISCOUNT,
  type DraftDiscount,
  type DraftDiscountKind,
  type DraftEntry,
  type DraftFee,
  type Translated,
} from '../manual-invoice-draft';
import { ManualInvoiceBuyer } from '../manual-invoice-buyer/manual-invoice-buyer';
import { ManualInvoiceCalculation } from '../manual-invoice-calculation/manual-invoice-calculation';
import { ManualInvoiceEntries } from '../manual-invoice-entries/manual-invoice-entries';
import {
  DOCUMENT_DISCOUNT_OPTIONS,
  PAYMENT_CHOICE_LABELS,
  parisDay,
  ratesOf,
} from '../manual-invoice-format';
import {
  blankNewBuyer,
  issueOf,
  type BuyerDraft,
  type PaymentChoice,
} from '../manual-invoice-issue';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

/** Le temps laissé à la frappe avant de demander l'aperçu. */
export const PREVIEW_DELAY_MS = 400;

type LoadState = 'loading' | 'error' | 'ready';

/** L'aperçu : ce qui manque, en vol, le calcul rendu, ou le refus du serveur. */
type Preview =
  | { readonly state: 'incomplete'; readonly problem: string }
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly calculation: ManualInvoiceCalculationView }
  | { readonly state: 'refused'; readonly message: string };

/**
 * **Comptabilité › Factures libres › Nouvelle** (`plan-facture-libre.md`,
 * § 2.3 à § 2.12 septies) : l'entité, l'acheteur, l'activité, les lignes et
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
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTextareaComponent,
    FoldViewToggleComponent,
    ManualInvoiceBuyer,
    ManualInvoiceCalculation,
    ManualInvoiceEntries,
  ],
  templateUrl: './new-manual-invoice-page.html',
  styleUrl: './new-manual-invoice-page.scss',
})
export class NewManualInvoicePage {
  private readonly api = inject(ManualInvoicesService);
  private readonly references = inject(ManualInvoicingReferencesService);
  private readonly entitiesApi = inject(LegalEntityRecordsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();

  protected readonly canCompanies = computed(() => this.permissions.can('b2b_companies:read'));

  protected readonly loadState = signal<LoadState>('loading');
  protected readonly loadError = signal<string | null>(null);
  private readonly entities = signal<readonly LegalEntityRecordView[]>([]);
  private readonly activities = signal<readonly AccountingActivityView[]>([]);
  private readonly articles = signal<readonly ManualInvoiceArticleView[]>([]);
  protected readonly settingsError = signal<string | null>(null);
  protected readonly dueDays = signal<number | null>(null);

  protected readonly legalEntityId = signal<string | null>(null);
  protected readonly buyer = signal<BuyerDraft>({
    mode: 'one_off_new',
    companyId: null,
    oneOffBuyerId: null,
    newBuyer: blankNewBuyer('business'),
  });
  protected readonly activityId = signal<string | null>(null);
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

  protected readonly preview = signal<Preview>({ state: 'incomplete', problem: '' });
  protected readonly issuing = signal(false);
  protected readonly issueError = signal<string | null>(null);

  protected readonly discountKinds = DOCUMENT_DISCOUNT_OPTIONS;
  private feeSequence = 0;

  protected readonly entityOptions = computed(() =>
    this.entities()
      .filter((entity) => entity.archivedAt === null)
      .map((entity) => ({ value: entity.id, label: entity.name })),
  );
  protected readonly activityOptions = computed(() =>
    this.activities().map((activity) => ({ value: activity.id, label: activity.name })),
  );
  private readonly activity = computed(
    () => this.activities().find((activity) => activity.id === this.activityId()) ?? null,
  );
  protected readonly rates = computed(() => {
    const activity = this.activity();
    return activity === null ? [] : ratesOf(activity);
  });
  /** Une activité par facture (§ 2.8) : seuls ses articles sont proposés. */
  protected readonly activityArticles = computed(() =>
    this.articles().filter((article) => article.activityId === this.activityId()),
  );
  protected readonly feeRateOptions = computed<readonly FoldSelectOption<number | 'prorata'>[]>(
    () => [
      { value: 'prorata', label: 'Au prorata des taux' },
      ...this.rates().map((rate) => ({ value: rate, label: ratePercent(rate) })),
    ],
  );

  protected readonly paymentOptions = computed<readonly FoldViewToggleOption[]>(() => [
    { value: 'transfer', label: PAYMENT_CHOICE_LABELS.transfer },
    ...(this.buyer().mode === 'company'
      ? [{ value: 'on_account', label: PAYMENT_CHOICE_LABELS.on_account }]
      : []),
    { value: 'offered', label: PAYMENT_CHOICE_LABELS.offered },
  ]);
  private readonly payment = computed<PaymentChoice>(() => {
    const choice = this.paymentChoice();
    if (choice === 'offered') {
      return 'offered';
    }
    return choice === 'on_account' && this.buyer().mode === 'company' ? 'on_account' : 'transfer';
  });
  protected readonly offered = computed(() => this.payment() === 'offered');

  protected readonly dueHint = computed(() => {
    const days = this.dueDays();
    return days === null
      ? "Vide : le délai de l'entité."
      : `Vide : ${String(days)} jours après l'émission, le délai de l'entité.`;
  });

  private readonly calculation = computed(() =>
    calculationOf({
      activityId: this.activityId(),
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
    const issue = this.issue();
    return issue.ok ? null : issue.problem;
  });

  protected readonly canIssue = computed(
    () => this.issue().ok && this.preview().state === 'ready' && !this.issuing(),
  );

  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private previewSequence = 0;

  constructor() {
    void this.load();
    effect(() => {
      const calculation = this.calculation();
      untracked(() => {
        this.schedulePreview(calculation);
      });
    });
    effect(() => {
      const id = this.legalEntityId();
      if (id !== null) {
        untracked(() => void this.applySettings(id));
      }
    });
  }

  protected async load(): Promise<void> {
    this.loadState.set('loading');
    this.loadError.set(null);
    try {
      const [entities, activities, articles] = await Promise.all([
        this.entitiesApi.list(),
        this.references.activities(),
        this.references.articles(false),
      ]);
      this.entities.set(entities);
      this.activities.set(activities.activities);
      this.articles.set(articles.articles);
      const active = entities.filter((entity) => entity.archivedAt === null);
      if (active.length === 1 && this.legalEntityId() === null) {
        this.legalEntityId.set(active[0]?.id ?? null);
      }
      if (activities.activities.length === 1 && this.activityId() === null) {
        this.activityId.set(activities.activities[0]?.id ?? null);
      }
      if (this.canCompanies()) {
        this.buyer.update((buyer) => ({ ...buyer, mode: 'company' }));
      }
      this.loadState.set('ready');
    } catch (caught) {
      this.loadError.set(
        httpErrorMessage(caught, 'Les entités, les activités ou les articles sont illisibles.'),
      );
      this.loadState.set('error');
    }
  }

  protected setDocumentDiscountKind(kind: DraftDiscountKind): void {
    this.documentDiscount.update((discount) => ({
      kind,
      value: kind === 'none' ? '' : discount.value,
    }));
  }

  protected setDocumentDiscountValue(value: string): void {
    this.documentDiscount.update((discount) => ({ ...discount, value }));
  }

  protected addFee(): void {
    this.feeSequence += 1;
    this.fees.update((fees) => [
      ...fees,
      { key: `fee-${String(this.feeSequence)}`, label: '', amount: '', vatRate: null },
    ]);
  }

  protected setFee<K extends keyof DraftFee>(key: string, field: K, value: DraftFee[K]): void {
    this.fees.update((fees) =>
      fees.map((fee) => (fee.key === key ? { ...fee, [field]: value } : fee)),
    );
  }

  protected removeFee(key: string): void {
    this.fees.update((fees) => fees.filter((fee) => fee.key !== key));
  }

  protected async emit(): Promise<void> {
    const issue = this.issue();
    if (!issue.ok || !this.canIssue()) {
      return;
    }
    const payload: IssueManualInvoicePayload = issue.value;
    // Une clé par contenu : le même contenu rejoué est la même intention.
    const subject = JSON.stringify(payload);
    this.issuing.set(true);
    this.issueError.set(null);
    try {
      const id = await this.api.issue(payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success('Facture libre émise.');
      await this.router.navigate(['/finance/factures-libres', id]);
    } catch (caught) {
      this.issueError.set(httpErrorMessage(caught, "La facture n'a pas pu être émise."));
    } finally {
      this.issuing.set(false);
    }
  }

  /** Le moyen par défaut et le délai de l'entité choisie ; leur échec n'empêche pas la saisie. */
  private async applySettings(legalEntityId: string): Promise<void> {
    this.settingsError.set(null);
    try {
      const settings = await this.references.settings(legalEntityId);
      if (this.legalEntityId() !== legalEntityId) {
        return;
      }
      this.dueDays.set(settings.paymentDueDays);
      // Le lien de paiement n'est pas encore offert (L8) : le virement le remplace.
      this.paymentChoice.set(
        settings.defaultPaymentChoice === 'link' ? 'transfer' : settings.defaultPaymentChoice,
      );
    } catch (caught) {
      this.settingsError.set(
        httpErrorMessage(
          caught,
          "Les réglages de l'entité sont illisibles : le virement est proposé.",
        ),
      );
    }
  }

  private schedulePreview(calculation: Translated<PreviewManualInvoicePayload>): void {
    if (this.previewTimer !== null) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    const sequence = ++this.previewSequence;
    if (!calculation.ok) {
      this.preview.set({ state: 'incomplete', problem: calculation.problem });
      return;
    }
    const payload = calculation.value;
    this.preview.set({ state: 'loading' });
    this.previewTimer = setTimeout(() => {
      this.previewTimer = null;
      void this.runPreview(payload, sequence);
    }, PREVIEW_DELAY_MS);
  }

  private async runPreview(payload: PreviewManualInvoicePayload, sequence: number): Promise<void> {
    try {
      const calculation = await this.api.preview(payload);
      if (sequence === this.previewSequence) {
        this.preview.set({ state: 'ready', calculation });
      }
    } catch (caught) {
      if (sequence === this.previewSequence) {
        this.preview.set({
          state: 'refused',
          message: httpErrorMessage(caught, "L'aperçu n'a pas pu être calculé."),
        });
      }
    }
  }
}
