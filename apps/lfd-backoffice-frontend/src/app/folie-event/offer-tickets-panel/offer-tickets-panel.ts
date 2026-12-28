import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventOfferLanguage,
  FolieEventOfferReason,
  FolieEventOfferRecipientInput,
  OfferFolieEventTicketsPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTabPanelComponent,
  FoldTabsComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { MAX_OFFER_RECIPIENTS, pastedList } from '../data/offer-list';
import { OFFER_REASON_OPTIONS } from '../data/ticketing-labels';
import { TicketingService } from '../data/ticketing.service';

export interface OfferTicketsPanelData {
  readonly event: FolieEventEventView;
}

/** À une personne, ou à une liste collée. */
export type OfferMode = 'one' | 'list';

const MODES: readonly { readonly key: OfferMode; readonly label: string }[] = [
  { key: 'one', label: 'Une personne' },
  { key: 'list', label: 'Une liste' },
];

const LANGUAGES: readonly { readonly value: FolieEventOfferLanguage; readonly label: string }[] = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'Anglais' },
];

/**
 * **Offrir des billets**, à une personne ou à une liste (500 au plus), sur une
 * séance et un tarif, avec un motif. Tout ou rien : le serveur refuse la liste
 * entière, et son refus s'affiche tel quel. La clé d'intention suit le contenu :
 * un double clic n'offre pas deux fois, une liste corrigée est un geste neuf.
 * Ferme sur le nombre de billets émis.
 */
@Component({
  selector: 'app-fe-offer-tickets-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './offer-tickets-panel.html',
  styleUrl: './offer-tickets-panel.scss',
})
export class OfferTicketsPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TicketingService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<number>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();
  protected readonly modes = MODES;
  protected readonly languages = LANGUAGES;
  protected readonly maxRecipients = MAX_OFFER_RECIPIENTS;
  protected readonly reasons = OFFER_REASON_OPTIONS;

  readonly data = input.required<OfferTicketsPanelData>();

  readonly mode = signal<OfferMode>('one');
  readonly sessionId = signal<string | null>(null);
  readonly ticketTypeId = signal<string | null>(null);
  readonly reason = signal<FolieEventOfferReason | null>(null);
  readonly note = signal('');
  readonly language = signal<FolieEventOfferLanguage>('fr');
  readonly count = signal<number | null>(1);
  readonly name = signal('');
  readonly email = signal('');
  readonly list = signal('');

  protected readonly sessions = computed(() =>
    this.data().event.sessions.map(({ id, startsAt }) => ({
      value: id,
      label: startLabel(startsAt),
    })),
  );
  protected readonly ticketTypes = computed(() =>
    this.data().event.ticketTypes.map(({ id, name }) => ({ value: id, label: name.fr })),
  );
  /** Une séance ou un tarif seul se choisit tout seul. */
  protected readonly chosenSession = computed(
    () => this.sessionId() ?? only(this.sessions().map(({ value }) => value)),
  );
  protected readonly chosenTicketType = computed(
    () => this.ticketTypeId() ?? only(this.ticketTypes().map(({ value }) => value)),
  );

  readonly pasted = computed(() => pastedList(this.list()));
  readonly tooMany = computed(() => this.pasted().recipients.length > MAX_OFFER_RECIPIENTS);

  readonly recipients = computed((): readonly FolieEventOfferRecipientInput[] => {
    const count = this.count();
    if (count === null || count < 1) {
      return [];
    }
    const language = this.language();
    if (this.mode() === 'one') {
      const [name, email] = [this.name().trim(), this.email().trim()];
      return name === '' || email === '' ? [] : [{ name, email, language, count }];
    }
    const { recipients, unreadable } = this.pasted();
    return unreadable.length > 0 || this.tooMany()
      ? []
      : recipients.map(({ name, email }) => ({ name, email, language, count }));
  });

  readonly payload = computed((): OfferFolieEventTicketsPayload | null => {
    const [sessionId, ticketTypeId, reason] = [
      this.chosenSession(),
      this.chosenTicketType(),
      this.reason(),
    ];
    const recipients = this.recipients();
    if (sessionId === null || ticketTypeId === null || reason === null || recipients.length === 0) {
      return null;
    }
    return { sessionId, ticketTypeId, reason, note: this.note().trim(), recipients };
  });
  readonly canSubmit = computed(() => this.payload() !== null && !this.gesture.busy());
  protected readonly total = computed(() =>
    this.recipients().reduce((sum, { count }) => sum + count, 0),
  );

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const { id } = this.data().event;
    let issued = 0;
    // La clé suit le contenu : un réessai rejoue la même, une liste corrigée en prend une neuve.
    const done = await this.gesture.run('Les billets n’ont pas pu être offerts.', async () => {
      const { ticketIds } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
        this.api.offer(id, payload, key),
      );
      issued = ticketIds.length;
    });
    if (done) {
      this.notify.success(issued === 1 ? '1 billet offert.' : `${issued} billets offerts.`);
      this.ref.close(issued);
    }
  }
}

function only(values: readonly string[]): string | null {
  return values.length === 1 ? (values[0] ?? null) : null;
}
