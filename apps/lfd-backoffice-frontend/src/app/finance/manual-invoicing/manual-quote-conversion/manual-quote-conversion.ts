import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { AccountingActivityView, ManualQuoteDetailView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { LedgerChoiceCards } from '../ledger-choice-cards/ledger-choice-cards';
import { accountDescription, ManualInvoiceAccountTerms } from '../manual-invoice-account-terms';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ManualQuoteSigned } from '../manual-quote-signed/manual-quote-signed';

/**
 * **Transformer le devis en facture** (demandé par Hugo le 2026-12-29) : le
 * devis signé s'il y en a un, puis le choix comptable — il porte sur la
 * facture, donc il se fait ici et pas en saisissant le devis.
 */
@Component({
  selector: 'app-manual-quote-conversion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    LedgerChoiceCards,
    ManualQuoteSigned,
  ],
  templateUrl: './manual-quote-conversion.html',
  styleUrl: './manual-quote-conversion.scss',
})
export class ManualQuoteConversion {
  private readonly references = inject(ManualInvoicingReferencesService);
  private readonly permissions = inject(PermissionsStore);

  /** Les activités se lisent sous `company_finance:read` ; sans lui, celle du devis reste. */
  protected readonly canClassify = computed(() => this.permissions.can('company_finance:read'));

  readonly quote = input.required<ManualQuoteDetailView>();
  readonly busy = input(false);
  /** Le devis signé vient d'être joint : relire le devis. */
  readonly changed = output();
  /** Émettre la facture, sous cette activité. */
  readonly convert = output<string>();

  protected readonly activities = signal<readonly AccountingActivityView[]>([]);
  protected readonly error = signal<string | null>(null);
  private readonly activityId = computed(() => this.quote().activity.id);
  /** Repart de l'activité du devis ; joindre le signé ne perd pas le choix fait. */
  protected readonly choice = linkedSignal(() => this.activityId());
  protected readonly onAccount = computed(
    () => this.quote().payload.payment.choice === 'on_account',
  );

  /** Ce que « Au compte » fera à l'instant de facturer : la date, ou le refus. */
  private readonly accountTerms = new ManualInvoiceAccountTerms();
  protected readonly accountText = computed(() =>
    this.onAccount() ? accountDescription(this.accountTerms.terms(), false) : null,
  );
  protected readonly accountRefused = computed(
    () => this.onAccount() && (this.accountTerms.terms()?.refusal ?? null) !== null,
  );

  constructor() {
    if (this.canClassify()) {
      void this.load();
    }
    effect(() => {
      const { legalEntityId, buyer } = this.quote().payload;
      const companyId = this.onAccount() && buyer.kind === 'company' ? buyer.companyId : null;
      untracked(() => void this.accountTerms.read(legalEntityId, companyId));
    });
  }

  private async load(): Promise<void> {
    try {
      this.activities.set((await this.references.activities()).activities);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Les activités sont illisibles.'));
    }
  }
}
