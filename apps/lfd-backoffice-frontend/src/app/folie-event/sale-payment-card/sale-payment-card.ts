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
import type { FolieEventEventView, FolieEventPaymentSettings } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { CardAccounts } from '../data/card-accounts';
import { Gesture } from '../data/gesture';
import {
  type PaymentDraft,
  paymentDraftOf,
  paymentSettingsOf,
  rebasedDraft,
  samePayment,
} from '../data/payment-draft';
import { SalesService } from '../data/sales.service';
import { PaymentFields } from '../payment-fields/payment-fields';

/**
 * **Comment l'événement s'encaisse** : la TVA, le compte, le temps laissé pour
 * payer, et le sort d'un paiement arrivé trop tard. Choisir un compte, c'est
 * accepter la carte. Un compte qui n'est plus prêt reste choisi et repart tel
 * quel tant que personne n'y touche.
 */
@Component({
  selector: 'app-fe-sale-payment-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    PaymentFields,
  ],
  templateUrl: './sale-payment-card.html',
  styleUrl: './sale-payment-card.scss',
})
export class SalePaymentCard {
  private readonly api = inject(SalesService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();
  protected readonly accounts = new CardAccounts();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  /** Un autre réglage vient de partir : la version affichée est périmée. */
  readonly waiting = input(false);
  readonly changed = output();
  /** Un envoi est en route : la page retient les autres cartes. */
  readonly sending = this.gesture.busy;

  private readonly eventId = computed(() => this.event().id);
  /** Comparé par sa valeur : relire l'événement n'efface pas une saisie en cours. */
  protected readonly saved = computed(() => this.event().payment, { equal: samePayment });
  readonly draft = linkedSignal<FolieEventPaymentSettings, PaymentDraft>({
    source: () => this.saved(),
    computation: (saved, before) =>
      before === undefined
        ? paymentDraftOf(saved)
        : rebasedDraft(before.value, before.source, saved),
  });

  /** La version du dernier enregistrement : périmée tant que l'événement n'est pas relu. */
  private readonly spentVersion = signal<number | null>(null);
  private readonly settings = computed(() => paymentSettingsOf(this.draft(), this.saved()));
  readonly canSave = computed(() => {
    const settings = this.settings();
    return (
      this.editable() &&
      !this.waiting() &&
      !this.gesture.busy() &&
      this.spentVersion() !== this.event().version &&
      settings !== null &&
      !samePayment(settings, this.saved())
    );
  });

  constructor() {
    effect(() => {
      const id = this.eventId();
      untracked(() => void this.accounts.follow(() => this.api.cardAccounts(id)));
    });
  }

  async save(): Promise<void> {
    const settings = this.settings();
    if (!this.canSave() || settings === null) {
      return;
    }
    const { id, version } = this.event();
    const done = await this.gesture.run('L’encaissement n’a pas pu être enregistré.', () =>
      this.api.setPayment(id, { version, ...settings }),
    );
    if (done) {
      this.spentVersion.set(version);
      this.notify.success('Encaissement enregistré.');
      this.changed.emit();
    }
  }
}
