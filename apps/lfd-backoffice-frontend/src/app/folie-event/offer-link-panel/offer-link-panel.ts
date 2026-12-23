import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventOfferReason,
  OpenFolieEventOfferLinkPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { OFFER_REASON_OPTIONS } from '../data/ticketing-labels';
import { TicketingService } from '../data/ticketing.service';

export interface OfferLinkPanelData {
  readonly event: FolieEventEventView;
}

/** Le serveur refuse au-delà. */
const MAX_CLAIMS = 500;

/** **Créer un lien d'invitation.** Aucune place n'est prise tant que personne ne s'en sert. */
@Component({
  selector: 'app-fe-offer-link-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './offer-link-panel.html',
  styleUrl: './offer-link-panel.scss',
})
export class OfferLinkPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TicketingService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();
  protected readonly reasons = OFFER_REASON_OPTIONS;
  protected readonly maxClaimsAllowed = MAX_CLAIMS;

  readonly data = input.required<OfferLinkPanelData>();

  readonly sessionId = signal<string | null>(null);
  readonly ticketTypeId = signal<string | null>(null);
  readonly reason = signal<FolieEventOfferReason | null>(null);
  readonly note = signal('');
  readonly maxClaims = signal<number | null>(10);
  readonly expiresOn = signal('');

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
  protected readonly chosenSession = computed(() => this.sessionId() ?? only(this.sessions()));
  protected readonly chosenTicketType = computed(
    () => this.ticketTypeId() ?? only(this.ticketTypes()),
  );

  readonly payload = computed((): OpenFolieEventOfferLinkPayload | null => {
    const [sessionId, ticketTypeId, reason, maxClaims, expiresOn] = [
      this.chosenSession(),
      this.chosenTicketType(),
      this.reason(),
      this.maxClaims(),
      this.expiresOn(),
    ];
    return sessionId === null ||
      ticketTypeId === null ||
      reason === null ||
      maxClaims === null ||
      maxClaims < 1 ||
      expiresOn === ''
      ? null
      : { sessionId, ticketTypeId, reason, note: this.note().trim(), maxClaims, expiresOn };
  });
  readonly canSubmit = computed(() => this.payload() !== null && !this.gesture.busy());

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSubmit()) {
      return;
    }
    const { id } = this.data().event;
    const done = await this.gesture.run('Le lien n’a pas pu être créé.', async () => {
      await sentOnce(this.intents, JSON.stringify(payload), (key) =>
        this.api.openOfferLink(id, payload, key),
      );
    });
    if (done) {
      this.notify.success('Lien créé : copiez-le dans la liste.');
      this.ref.close(true);
    }
  }
}

function only(options: readonly { readonly value: string }[]): string | null {
  return options.length === 1 ? (options[0]?.value ?? null) : null;
}
