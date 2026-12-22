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
import type {
  FolieEventEventView,
  FolieEventLatePaymentPolicy,
  FolieEventPaymentSettings,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { optionalRateOf, optionalRateText, rateErrors } from '../data/sale-draft';
import { SalesService } from '../data/sales.service';

const MIN_HOLD_MINUTES = 5;
const MAX_HOLD_MINUTES = 30;
/** Le choix « Aucun » de la liste : un compte ne porte jamais un nom vide. */
const NO_ACCOUNT = '';

const POLICIES: readonly { value: FolieEventLatePaymentPolicy; label: string }[] = [
  { value: 'refund', label: 'Rembourser l’acheteur' },
  { value: 'overbook', label: 'Donner les billets quand même, au-delà des places prévues' },
];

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
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './sale-payment-card.html',
  styleUrl: './sale-payment-card.scss',
})
export class SalePaymentCard {
  private readonly api = inject(SalesService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  /** Un autre réglage vient de partir : la version affichée est périmée. */
  readonly waiting = input(false);
  readonly changed = output();
  /** Un envoi est en route : la page retient les autres cartes. */
  readonly sending = this.gesture.busy;

  protected readonly policies = POLICIES;
  protected readonly minHold = MIN_HOLD_MINUTES;
  protected readonly maxHold = MAX_HOLD_MINUTES;

  /** Comparés par leur valeur : relire l'événement n'efface pas une saisie en cours. */
  private readonly eventId = computed(() => this.event().id);
  private readonly savedRate = computed(() => this.event().payment.vatRatePercent);
  private readonly savedAccount = computed(() => this.event().payment.cardAccount);
  private readonly savedHold = computed(() => this.event().payment.holdMinutes);
  private readonly savedPolicy = computed(() => this.event().payment.latePaymentPolicy);
  readonly vatRate = linkedSignal(() => optionalRateText(this.savedRate()));
  readonly account = linkedSignal(() => this.savedAccount() ?? NO_ACCOUNT);
  readonly holdMinutes = linkedSignal<number | null>(() => this.savedHold());
  readonly latePolicy = linkedSignal(() => this.savedPolicy());

  protected readonly vatErrors = computed(() => rateErrors(this.vatRate()));

  /** Les comptes prêts ; `null` tant qu'on ne les connaît pas. */
  private readonly ready = signal<readonly string[] | null>(null);
  protected readonly accountsError = signal<string | null>(null);
  protected readonly noneReady = computed(() => this.ready()?.length === 0);
  readonly accountOptions = computed(() => {
    const ready = this.ready();
    const held = this.savedAccount();
    const options = (ready ?? []).map((name) => ({ value: name, label: name }));
    if (held !== null && !options.some(({ value }) => value === held)) {
      options.push({ value: held, label: ready === null ? held : `${held} (pas prêt)` });
    }
    return [{ value: NO_ACCOUNT, label: 'Aucun' }, ...options];
  });

  /** La version du dernier enregistrement : périmée tant que l'événement n'est pas relu. */
  private readonly spentVersion = signal<number | null>(null);
  private readonly settings = computed((): FolieEventPaymentSettings | null => {
    const vatRatePercent = optionalRateOf(this.vatRate());
    const holdMinutes = this.holdMinutes();
    if (vatRatePercent === undefined || holdMinutes === null || !isHold(holdMinutes)) {
      return null;
    }
    const cardAccount = this.account() === NO_ACCOUNT ? null : this.account();
    return {
      vatRatePercent,
      holdMinutes,
      latePaymentPolicy: this.latePolicy(),
      paymentMethods: this.methodsFor(cardAccount),
      cardAccount,
    };
  });
  readonly canSave = computed(() => {
    const settings = this.settings();
    return (
      this.editable() &&
      !this.waiting() &&
      !this.gesture.busy() &&
      this.spentVersion() !== this.event().version &&
      settings !== null &&
      (settings.vatRatePercent !== this.savedRate() ||
        settings.cardAccount !== this.savedAccount() ||
        settings.paymentMethods.join() !== this.event().payment.paymentMethods.join() ||
        settings.holdMinutes !== this.savedHold() ||
        settings.latePaymentPolicy !== this.savedPolicy())
    );
  });

  constructor() {
    effect(() => {
      this.eventId();
      untracked(() => void this.loadAccounts());
    });
  }

  async loadAccounts(): Promise<void> {
    const id = this.eventId();
    this.accountsError.set(null);
    try {
      const { accounts } = await this.api.cardAccounts(id);
      if (id === this.eventId()) {
        this.ready.set(accounts);
      }
    } catch (error) {
      if (id === this.eventId()) {
        this.ready.set(null);
        this.accountsError.set(httpErrorMessage(error, 'le serveur n’a pas répondu.'));
      }
    }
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

  /**
   * Un compte, c'est la carte. Les moyens déjà réglés avec elle repartent tels
   * que lus ; un compte choisi sans elle la coche, sinon rien ne se publierait.
   */
  private methodsFor(cardAccount: string | null): FolieEventPaymentSettings['paymentMethods'] {
    const saved = this.event().payment.paymentMethods;
    if (cardAccount === null) {
      return this.savedAccount() === null ? saved : [];
    }
    return cardAccount === this.savedAccount() && saved.includes('card') ? saved : ['card'];
  }
}

function isHold(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= MIN_HOLD_MINUTES && minutes <= MAX_HOLD_MINUTES;
}
