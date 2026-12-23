import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { RetailInvoicePrefillView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { countryOptions } from '../../shared/country-options';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import {
  draftOf,
  retailInvoiceIssues,
  retailInvoicePayload,
  type RetailInvoiceDraft,
} from '../retail-invoice-draft';
import { RetailInvoiceService } from '../retail-invoice.service';

export interface RetailInvoiceDialogData {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly prefill: RetailInvoicePrefillView;
}

/**
 * **« Établir la facture » d'un particulier** : à qui elle est adressée, relu
 * puis confirmé, parce qu'une facture émise ne se modifie pas. Aucun e-mail ne
 * part d'ici.
 *
 * Un refus du serveur s'affiche tel quel et garde la saisie ; le réessai du même
 * contenu repart sous la même clé d'intention. Se ferme sur `true` une fois la
 * facture émise.
 *
 * Le formulaire d'acheteur de la facture libre n'est pas repris : il demande la
 * sorte d'acheteur et son compte au journal, que cette facture n'a pas.
 */
@Component({
  selector: 'app-retail-invoice-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './retail-invoice-dialog.html',
})
export class RetailInvoiceDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  readonly data = input.required<RetailInvoiceDialogData>();

  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);
  private readonly api = inject(RetailInvoiceService);
  private readonly notify = inject(NotifyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly intents = new GestureIntents();

  protected readonly countries = countryOptions();
  protected readonly draft = linkedSignal<RetailInvoiceDraft>(() => draftOf(this.data().prefill));
  /** « Établir » a été cliqué : les champs vides disent ce qui leur manque. */
  protected readonly checked = signal(false);
  protected readonly confirming = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Pendant la confirmation, ce qu'on confirme ne bouge pas. */
  protected readonly locked = computed(() => this.confirming() || this.busy());

  protected readonly errors = computed(() => {
    const issues = retailInvoiceIssues(this.draft());
    const of = (key: keyof RetailInvoiceDraft) => {
      const message = issues[key];
      return message === undefined ? [] : [{ kind: 'invalid', message }];
    };
    return {
      name: of('name'),
      address: of('address'),
      countryCode: of('countryCode'),
      email: of('email'),
    };
  });

  protected readonly countryHint = computed(() =>
    this.data().prefill.countryCode === null
      ? 'La commande ne dit pas le pays : à vérifier.'
      : undefined,
  );

  protected readonly confirmMessage = computed(() => {
    const name = this.draft().name.trim();
    const short = /\s/u.test(name) ? '' : 'Ce nom n’a qu’un mot : vérifier qu’il est complet. ';
    return `La facture sera au nom de « ${name} ». ${short}Une facture émise ne se modifie pas. Aucun e-mail ne part.`;
  });

  protected patch(change: Partial<RetailInvoiceDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  /** Une saisie incomplète n'ouvre pas la confirmation : elle mène au premier champ à corriger. */
  protected check(event: Event): void {
    if (retailInvoicePayload(this.draft()) !== null) {
      return;
    }
    event.stopPropagation();
    this.checked.set(true);
    afterNextRender(
      () => {
        this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      },
      { injector: this.injector },
    );
  }

  protected async establish(): Promise<void> {
    const payload = retailInvoicePayload(this.draft());
    if (payload === null || this.busy()) {
      return;
    }
    const { orderId, orderNumber } = this.data();
    this.busy.set(true);
    this.error.set(null);
    try {
      await sentOnce(this.intents, `${orderId}:${JSON.stringify(payload)}`, (key) =>
        this.api.establish(orderId, payload, key),
      );
      this.notify.success(`Facture de la commande ${orderNumber} établie.`);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'La facture n’a pas pu être établie.'));
    } finally {
      this.busy.set(false);
      this.confirming.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
