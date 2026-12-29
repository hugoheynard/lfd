import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  OUTSIDE_LEDGER_ACTIVITY_ID,
  type AccountingActivityView,
  type ManualInvoiceSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { ledgerChoiceHint, ledgerChoiceOptions } from '../ledger-choice';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

/**
 * **Le choix comptable d'une facture émise**
 * (`plan-articles-de-la-facture-libre.md`, § 2.10) : la ranger, ou la tenir
 * hors circuits, avec ses avoirs. Le serveur refuse une fois qu'elle est dans
 * un fichier d'export, et le dit. À n'afficher qu'à qui peut lire les
 * activités et écrire une facture libre.
 */
@Component({
  selector: 'app-manual-invoice-ledger',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
  ],
  templateUrl: './manual-invoice-ledger.html',
  styleUrl: './manual-invoice-ledger.scss',
})
export class ManualInvoiceLedger {
  private readonly api = inject(ManualInvoicesService);
  private readonly references = inject(ManualInvoicingReferencesService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  readonly invoice = input.required<Pick<ManualInvoiceSummaryView, 'id' | 'number' | 'activity'>>();
  /** Le choix a changé : relire la facture. */
  readonly changed = output();

  private readonly activities = signal<readonly AccountingActivityView[]>([]);
  protected readonly choice = linkedSignal(() => this.invoice().activity.id);
  protected readonly options = computed(() => ledgerChoiceOptions(this.activities()));
  protected readonly hint = computed(() => ledgerChoiceHint(this.choice()));
  protected readonly dirty = computed(() => this.choice() !== this.invoice().activity.id);
  /** Transmise à part, puis exportée : la vente compterait deux fois. */
  protected readonly comesBack = computed(
    () => this.dirty() && this.invoice().activity.id === OUTSIDE_LEDGER_ACTIVITY_ID,
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.activities.set((await this.references.activities()).activities);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Les activités sont illisibles.'));
    }
  }

  protected async save(): Promise<void> {
    const { id } = this.invoice();
    const choice = this.choice();
    const subject = `${id}:${choice}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.classify(id, choice, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success('Choix comptable enregistré.');
      this.changed.emit();
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, "Le choix comptable n'a pas pu être enregistré."));
    } finally {
      this.saving.set(false);
    }
  }
}
