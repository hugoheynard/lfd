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
import type { FolieEventEventView, FolieEventResaleSettings } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldSelectComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { centsOf, eurosOf, hoursOf, minutesFromHours } from '../data/amounts';
import { Gesture } from '../data/gesture';
import { TicketedEventsService } from '../data/ticketed-events.service';

type Price = NonNullable<FolieEventResaleSettings['price']>;
type Opens = FolieEventResaleSettings['opens'];

/** Les bornes du serveur, qui refuse au-delà : une heure, trente jours. */
const MIN_CLOSING_HOURS = 1;
const MAX_CLOSING_HOURS = 720;
/** Une liste rend des chaînes : « fermée » s'y dit par le vide. */
const CLOSED = '';

const PRICES: readonly { readonly value: Price; readonly label: string }[] = [
  { value: 'paid', label: 'Au prix que le vendeur a payé' },
  { value: 'current', label: 'Au prix du moment' },
  { value: 'seller', label: 'Au prix du vendeur, sans dépasser ce qu’il a payé' },
];
const OPENINGS: readonly { readonly value: Opens; readonly label: string }[] = [
  { value: 'sold_out', label: 'Quand le tarif n’a plus de place' },
  { value: 'always', label: 'Toujours, à côté de nos places' },
];

/**
 * **La revente** : à quel prix un billet payé se revend, quand il se propose,
 * quand la vente ferme, et ce que l'organisateur garde. Un billet déjà en vente
 * garde le prix et les frais annoncés à son vendeur ; fermer la revente le retire.
 */
@Component({
  selector: 'app-fe-event-resale-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
    FoldSelectComponent,
  ],
  templateUrl: './event-resale-card.html',
  styleUrl: './event-resale-card.scss',
})
export class EventResaleCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  readonly changed = output();

  protected readonly prices = PRICES;
  protected readonly openings = OPENINGS;
  protected readonly minHours = MIN_CLOSING_HOURS;
  protected readonly maxHours = MAX_CLOSING_HOURS;

  protected readonly open = computed(() => {
    const { status } = this.event();
    return this.editable() && status !== 'cancelled' && status !== 'archived';
  });

  /** Comparés par leur valeur : relire l'événement n'efface pas une saisie en cours. */
  private readonly savedPrice = computed(() => this.event().resale.price ?? CLOSED);
  private readonly savedOpens = computed(() => this.event().resale.opens);
  private readonly savedMinutes = computed(() => this.event().resale.closesMinutesBefore);
  private readonly savedFee = computed(() => this.event().resale.feeCents);
  readonly price = linkedSignal<string>(() => this.savedPrice());
  readonly opens = linkedSignal<string>(() => this.savedOpens());
  readonly hours = linkedSignal(() => hoursOf(this.savedMinutes()));
  readonly fee = linkedSignal(() => eurosOf(this.savedFee()));

  private readonly typed = computed<FolieEventResaleSettings | null>(() => {
    const opens = OPENINGS.find(({ value }) => value === this.opens())?.value;
    const hours = this.hours();
    const closesMinutesBefore = minutesFromHours(hours);
    const feeCents = centsOf(this.fee());
    if (
      opens === undefined ||
      hours === null ||
      closesMinutesBefore === null ||
      feeCents === null ||
      hours < MIN_CLOSING_HOURS ||
      hours > MAX_CLOSING_HOURS
    ) {
      return null;
    }
    const price = PRICES.find(({ value }) => value === this.price())?.value ?? null;
    return { price, opens, closesMinutesBefore, feeCents };
  });

  /** La version du dernier enregistrement : périmée tant que l'événement n'est pas relu. */
  private readonly spentVersion = signal<number | null>(null);
  readonly canSave = computed(() => {
    const typed = this.typed();
    return (
      typed !== null &&
      this.open() &&
      !this.gesture.busy() &&
      this.spentVersion() !== this.event().version &&
      ((typed.price ?? CLOSED) !== this.savedPrice() ||
        typed.opens !== this.savedOpens() ||
        typed.closesMinutesBefore !== this.savedMinutes() ||
        typed.feeCents !== this.savedFee())
    );
  });

  async save(): Promise<void> {
    const settings = this.typed();
    if (settings === null || !this.canSave()) {
      return;
    }
    const { id, version } = this.event();
    const done = await this.gesture.run('La revente n’a pas pu être réglée.', () =>
      this.api.setResale(id, { version, ...settings }),
    );
    if (done) {
      this.spentVersion.set(version);
      this.notify.success('Revente enregistrée.');
      this.changed.emit();
    }
  }
}
