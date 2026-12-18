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
import type { FolieEventCompanyView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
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
import { type ProgrammeChoices, ProgrammeService } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';

export interface EventCreatePanelData {
  readonly companies: readonly FolieEventCompanyView[];
}

const CREATE = 'draft-event';
const NO_CHOICES: ProgrammeChoices = { venues: [], themes: [] };

/**
 * **Commencer un événement** : la société, le titre, et s'ils sont connus le
 * lieu et le thème. Le reste se règle sur sa page. Ferme sur son identifiant.
 */
@Component({
  selector: 'app-fe-event-create-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './event-create-panel.html',
  styleUrl: './event-create-panel.scss',
})
export class EventCreatePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TicketedEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly data = input.required<EventCreatePanelData>();

  protected readonly companies = computed(() => companyOptions(this.data().companies));
  /** Une seule société : elle se choisit d'elle-même. */
  readonly company = linkedSignal<string | null>(() =>
    this.companies().length === 1 ? (this.companies()[0]?.value ?? null) : null,
  );
  readonly title = signal('');
  readonly venue = signal<string | null>(null);
  readonly theme = signal<string | null>(null);
  private readonly choices = signal(NO_CHOICES);
  protected readonly choicesFailed = signal(false);
  protected readonly venues = computed(() => choiceOptions(this.choices().venues, null));
  protected readonly themes = computed(() => choiceOptions(this.choices().themes, null));
  readonly canSubmit = computed(
    () => this.company() !== null && this.title().trim() !== '' && !this.gesture.busy(),
  );

  constructor() {
    effect(() => {
      const company = this.company();
      untracked(() => void this.loadChoices(company));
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
    await this.gesture.run('L’événement n’a pas pu être créé.', async () => {
      const { id } = await this.api.draft(
        {
          legalEntityId,
          title: { fr: this.title().trim() },
          venueId: this.venue(),
          themeId: this.theme(),
        },
        this.intents.keyFor(CREATE),
      );
      this.intents.done(CREATE);
      this.ref.close(id);
    });
  }

  /** Un lieu et un thème n'ont de sens que dans la société choisie. */
  private async loadChoices(company: string | null): Promise<void> {
    this.venue.set(null);
    this.theme.set(null);
    this.choices.set(NO_CHOICES);
    this.choicesFailed.set(false);
    if (company === null) {
      return;
    }
    try {
      const choices = await this.programme.choicesOf(company);
      if (this.company() === company) {
        this.choices.set(choices);
      }
    } catch {
      this.choicesFailed.set(true);
    }
  }
}
