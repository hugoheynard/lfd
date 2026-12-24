import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import type { CorrectFolieEventEventPayload, FolieEventEventView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldTimeComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { choiceOptions } from '../data/labels';
import type { ProgrammeChoices } from '../data/programme.service';
import { optionalTextOf, type TextDraft, textDraftOf, textInputOf } from '../data/text-draft';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { PosterField } from '../poster-field/poster-field';
import { TextFields } from '../text-fields/text-fields';

interface DetailsDraft {
  readonly title: TextDraft;
  readonly text: TextDraft;
  readonly posterUrl: string | null;
  readonly slug: string;
  readonly opensDay: string;
  readonly opensTime: string;
  readonly venueId: string | null;
  readonly themeId: string | null;
  readonly minimumAge: number | null;
  readonly entryConditions: TextDraft;
  readonly needsSeatingPlan: boolean;
  readonly sellsAfterStart: boolean;
}

/** **La fiche** : titre, texte, affiche, adresse, ouverture, lieu et thème. */
@Component({
  selector: 'app-fe-event-details-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldTimeComponent,
    PosterField,
    TextFields,
  ],
  templateUrl: './event-details-card.html',
  styleUrl: './event-details-card.scss',
})
export class EventDetailsCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly choices = input.required<ProgrammeChoices>();
  readonly editable = input(false);
  readonly venueEditable = input(false);
  readonly changed = output();

  /** Comparé par son contenu : relire l'événement n'efface pas une saisie en cours. */
  private readonly saved = computed(() => JSON.stringify(draftOf(this.event())));
  readonly draft = linkedSignal({
    source: () => this.saved(),
    // Hors suivi : seul le contenu sérialisé doit relancer le calcul, pas un objet neuf.
    computation: () => untracked(() => draftOf(this.event())),
  });

  protected readonly venues = computed(() =>
    choiceOptions(this.choices().venues, this.event().venue),
  );
  protected readonly themes = computed(() =>
    choiceOptions(this.choices().themes, this.event().theme),
  );
  readonly canSave = computed(
    () =>
      this.editable() &&
      !this.gesture.busy() &&
      JSON.stringify(this.draft()) !== this.saved() &&
      payloadOf(this.draft()) !== null,
  );

  set(change: Partial<DetailsDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  /** Un autre thème : son affiche et son texte remplacent ceux de la saisie, sans rien enregistrer. */
  chooseTheme(themeId: string | null): void {
    const theme = this.choices().themes.find(({ id }) => id === themeId);
    this.set({
      themeId,
      ...(theme === undefined ? {} : { posterUrl: theme.posterUrl, text: textDraftOf(theme.text) }),
    });
  }

  async save(): Promise<void> {
    const details = payloadOf(this.draft());
    if (!this.canSave() || details === null) {
      return;
    }
    const { id, version } = this.event();
    const done = await this.gesture.run('La fiche n’a pas pu être enregistrée.', () =>
      this.api.correct(id, { version, ...details }),
    );
    if (done) {
      this.notify.success('Fiche enregistrée.');
      this.changed.emit();
    }
  }
}

function draftOf(event: FolieEventEventView): DetailsDraft {
  return {
    title: textDraftOf(event.title),
    text: textDraftOf(event.text),
    posterUrl: event.posterUrl,
    slug: event.slug,
    opensDay: event.opensAt?.day ?? '',
    opensTime: event.opensAt?.time ?? '',
    venueId: event.venue?.id ?? null,
    themeId: event.theme?.id ?? null,
    minimumAge: event.minimumAge,
    entryConditions: textDraftOf(event.entryConditions),
    needsSeatingPlan: event.needsSeatingPlan,
    sellsAfterStart: event.sellsAfterStart,
  };
}

/** `null` : une ouverture à moitié saisie, un jour sans heure ou l'inverse. */
function payloadOf(draft: DetailsDraft): Omit<CorrectFolieEventEventPayload, 'version'> | null {
  const { opensDay: day, opensTime: time, title, text, posterUrl, slug, venueId, themeId } = draft;
  if ((day === '') !== (time === '')) {
    return null;
  }
  return {
    title: textInputOf(title),
    text: optionalTextOf(text),
    posterUrl,
    slug: slug.trim(),
    opensAt: day === '' ? null : { day, time },
    venueId,
    themeId,
    minimumAge: draft.minimumAge,
    entryConditions: optionalTextOf(draft.entryConditions),
    needsSeatingPlan: draft.needsSeatingPlan,
    sellsAfterStart: draft.sellsAfterStart,
  };
}
