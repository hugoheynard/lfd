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
import type {
  ManualInvoiceSettingsPayload,
  ManualInvoiceSettingsView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageSectionComponent,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PAYMENT_CHOICE_LABELS } from '../../../../finance/manual-invoicing/manual-invoice-format';
import { ManualInvoicingReferencesService } from '../../../../finance/manual-invoicing/manual-invoicing-references.service';
import { NotifyService } from '../../../../notify.service';

type PaymentChoice = ManualInvoiceSettingsPayload['defaultPaymentChoice'];
type NoticeSending = ManualInvoiceSettingsView['noticeSending'];

/** L'envoi des factures libres ; écrit ici pour la même raison que {@link CHOICES}. */
const NOTICE_SENDINGS: readonly { readonly value: NoticeSending; readonly label: string }[] = [
  { value: 'manual', label: 'Manuel — « Envoyer la facture » depuis son détail' },
  { value: 'automatic', label: 'Automatique — à l’émission' },
];

/**
 * Les moyens proposables, dans l'ordre de la liste. Écrits ici plutôt que lus
 * dans `MANUAL_PAYMENT_CHOICE_VALUES` : les contrats restent un import de TYPE
 * côté front, et une valeur neuve du baril n'existe pas dans le pré-bundle du
 * serveur de dev tant que son cache n'est pas purgé.
 */
const CHOICES: readonly PaymentChoice[] = ['transfer', 'link', 'on_account', 'offered'];

function payloadOf(draft: ManualInvoiceSettingsView): ManualInvoiceSettingsPayload {
  return {
    paymentDueDays: draft.paymentDueDays,
    defaultPaymentChoice: draft.defaultPaymentChoice,
    quoteValidityDays: draft.quoteValidityDays,
    sundryCustomersLedgerCode: draft.sundryCustomersLedgerCode,
    noticeSending: draft.noticeSending,
    directDebitOpen: draft.directDebitOpen,
  };
}

/**
 * **Les réglages de la facture libre** d'une entité (`plan-facture-libre.md`,
 * § 2.6 ter, § 2.10) : le délai d'échéance par défaut, le moyen proposé, la
 * validité d'un devis, le code du compte « clients divers », et l'envoi de
 * l'e-mail « Votre facture » — manuel (le défaut) ou automatique. La saisie
 * part de ces défauts ; une facture fige son échéance à l'émission, et
 * changer un réglage ne réécrit rien.
 *
 * Lus et écrits sous `company_finance` ; les bornes et la forme du code sont
 * jugées par le serveur, dont le refus s'affiche tel quel.
 */
@Component({
  selector: 'app-manual-invoice-settings-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageSectionComponent,
  ],
  templateUrl: './manual-invoice-settings-card.html',
  styleUrl: './manual-invoice-settings-card.scss',
})
export class ManualInvoiceSettingsCard {
  private readonly api = inject(ManualInvoicingReferencesService);
  private readonly notify = inject(NotifyService);

  readonly legalEntityId = input.required<string>();
  readonly canWrite = input(false);

  protected readonly choices = CHOICES.map((value) => ({
    value,
    label: PAYMENT_CHOICE_LABELS[value],
  }));

  protected readonly noticeSendings = NOTICE_SENDINGS;

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  private readonly saved = signal<ManualInvoiceSettingsView | null>(null);

  protected readonly dueDays = signal<number | null>(null);
  protected readonly choice = signal<PaymentChoice>('transfer');
  protected readonly quoteDays = signal<number | null>(null);
  protected readonly sundryCode = signal('');
  protected readonly noticeSending = signal<NoticeSending>('manual');
  protected readonly directDebitOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly draft = computed<ManualInvoiceSettingsView | null>(() => {
    const paymentDueDays = this.dueDays();
    const quoteValidityDays = this.quoteDays();
    if (paymentDueDays === null || quoteValidityDays === null) {
      return null;
    }
    const code = this.sundryCode().trim();
    return {
      legalEntityId: this.legalEntityId(),
      paymentDueDays,
      defaultPaymentChoice: this.choice(),
      quoteValidityDays,
      sundryCustomersLedgerCode: code === '' ? null : code,
      noticeSending: this.noticeSending(),
      directDebitOpen: this.directDebitOpen(),
    };
  });

  /** Rien de changé, rien à envoyer. */
  protected readonly dirty = computed(() => {
    const draft = this.draft();
    const saved = this.saved();
    return (
      draft !== null &&
      saved !== null &&
      (draft.paymentDueDays !== saved.paymentDueDays ||
        draft.defaultPaymentChoice !== saved.defaultPaymentChoice ||
        draft.quoteValidityDays !== saved.quoteValidityDays ||
        draft.sundryCustomersLedgerCode !== saved.sundryCustomersLedgerCode ||
        draft.noticeSending !== saved.noticeSending ||
        draft.directDebitOpen !== saved.directDebitOpen)
    );
  });

  constructor() {
    effect(() => {
      const id = this.legalEntityId();
      untracked(() => void this.load(id));
    });
  }

  protected async load(id: string = this.legalEntityId()): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.apply(await this.api.settings(id));
    } catch (caught) {
      this.loadError.set(
        httpErrorMessage(caught, 'Les réglages de la facture libre sont illisibles.'),
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected async save(): Promise<void> {
    const draft = this.draft();
    if (draft === null || !this.dirty() || !this.canWrite()) {
      return;
    }
    const id = this.legalEntityId();
    this.saving.set(true);
    this.saveError.set(null);
    try {
      await this.api.saveSettings(id, payloadOf(draft));
      this.apply({ ...draft, legalEntityId: id });
      this.notify.success('Réglages de la facture libre enregistrés.');
    } catch (caught) {
      this.saveError.set(httpErrorMessage(caught, "Les réglages n'ont pas pu être enregistrés."));
    } finally {
      this.saving.set(false);
    }
  }

  private apply(settings: ManualInvoiceSettingsView): void {
    this.saved.set(settings);
    this.dueDays.set(settings.paymentDueDays);
    this.choice.set(settings.defaultPaymentChoice);
    this.quoteDays.set(settings.quoteValidityDays);
    this.sundryCode.set(settings.sundryCustomersLedgerCode ?? '');
    this.noticeSending.set(settings.noticeSending);
    this.directDebitOpen.set(settings.directDebitOpen);
  }
}
