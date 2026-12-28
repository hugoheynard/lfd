import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieEventCompanyView,
  FolieEventEventView,
  FolieEventVenueView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { choiceOptions, companyOptions } from '../data/labels';
import { ProgrammeService } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';

export interface EventCopyPanelData {
  readonly event: FolieEventEventView;
  readonly companies: readonly FolieEventCompanyView[];
}

const COPY = 'copy-event';

/**
 * **Copier un événement** à un autre jour ou dans une autre société. La copie
 * est un brouillon, avec son propre numéro. Ferme sur son identifiant.
 */
@Component({
  selector: 'app-fe-event-copy-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './event-copy-panel.html',
  styleUrl: './event-copy-panel.scss',
})
export class EventCopyPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(TicketedEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly data = input.required<EventCopyPanelData>();
  readonly day = signal('');
  readonly company = linkedSignal<string | null>(() => this.data().event.legalEntityId);
  readonly venue = signal<string | null>(null);
  private readonly venueList = signal<readonly FolieEventVenueView[]>([]);

  protected readonly companies = computed(() => companyOptions(this.data().companies));
  protected readonly venues = computed(() => choiceOptions(this.venueList(), null));
  protected readonly needsDay = computed(() => this.data().event.sessions.length > 0);
  /** Le lieu et le thème restent à leur société. */
  protected readonly elsewhere = computed(() => this.company() !== this.data().event.legalEntityId);
  readonly canSubmit = computed(
    () =>
      this.companies().some(({ value }) => value === this.company()) &&
      (!this.needsDay() || this.day() !== '') &&
      !this.gesture.busy(),
  );

  constructor() {
    effect(() => {
      const [company, elsewhere] = [this.company(), this.elsewhere()];
      untracked(() => void this.loadVenues(elsewhere ? company : null));
    });
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const legalEntityId = this.company();
    if (!this.canSubmit() || legalEntityId === null) {
      return;
    }
    await this.gesture.run('La copie n’a pas pu être créée.', async () => {
      const { id } = await this.api.duplicate(
        this.data().event.id,
        { legalEntityId, day: this.needsDay() ? this.day() : null, venueId: this.venue() },
        this.intents.keyFor(COPY),
      );
      this.intents.done(COPY);
      this.ref.close(id);
    });
  }

  /** Sans la liste, la copie se fait sans lieu : il se choisira sur sa page. */
  private async loadVenues(company: string | null): Promise<void> {
    this.venue.set(null);
    this.venueList.set([]);
    if (company !== null) {
      const venues = await this.programme.venues('active', company).catch(() => []);
      if (this.company() === company) {
        this.venueList.set(venues);
      }
    }
  }
}
