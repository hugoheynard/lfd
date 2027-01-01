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
import { PosterColorField } from '../poster-color-field/poster-color-field';
import { PosterField } from '../poster-field/poster-field';
import { TextFields } from '../text-fields/text-fields';

interface DetailsDraft {
  readonly title: TextDraft;
  readonly text: TextDraft;
  readonly posterUrl: string | null;
  readonly posterColor: string | null;
  readonly slug: string;
  readonly opensDay: string;
  readonly opensTime: string;
  readonly themeId: string | null;
  readonly minimumAge: number | null;
  readonly entryConditions: TextDraft;
}

/**
 * **La fiche** : ce que le public lit — titre, texte, affiche, adresse, ouverture, thème, âge
 * et conditions d'entrée. Le lieu et le plan de table sont à l'organisation, la vente en cours
 * de route à la billetterie : absents de l'envoi, ils gardent leur valeur.
 */
@Component({
  selector: 'app-fe-event-details-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldTimeComponent,
    PosterColorField,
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
  readonly changed = output();

  /** Comparé par son contenu : relire l'événement n'efface pas une saisie en cours. */
  private readonly saved = computed(() => JSON.stringify(draftOf(this.event())));
  readonly draft = linkedSignal({
    source: () => this.saved(),
    // Hors suivi : seul le contenu sérialisé doit relancer le calcul, pas un objet neuf.
    computation: () => untracked(() => draftOf(this.event())),
  });

  protected readonly themes = computed(() =>
    choiceOptions(this.choices().themes, this.event().theme),
  );
  /** Celle du thème choisi à l'écran, que la soirée suit sans la recopier. */
  protected readonly themeColor = computed(() => {
    const { themeId } = this.draft();
    return this.choices().themes.find(({ id }) => id === themeId)?.posterColor ?? null;
  });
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
    const { id, version, venue } = this.event();
    const done = await this.gesture.run('La fiche n’a pas pu être enregistrée.', () =>
      this.api.correct(id, { version, venueId: venue?.id ?? null, ...details }),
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
    posterColor: event.posterColor,
    slug: event.slug,
    opensDay: event.opensAt?.day ?? '',
    opensTime: event.opensAt?.time ?? '',
    themeId: event.theme?.id ?? null,
    minimumAge: event.minimumAge,
    entryConditions: textDraftOf(event.entryConditions),
  };
}

/** `null` : une ouverture à moitié saisie, un jour sans heure ou l'inverse. */
function payloadOf(
  draft: DetailsDraft,
): Omit<CorrectFolieEventEventPayload, 'version' | 'venueId'> | null {
  const { opensDay: day, opensTime: time, title, text, posterUrl, slug, themeId } = draft;
  if ((day === '') !== (time === '')) {
    return null;
  }
  return {
    title: textInputOf(title),
    text: optionalTextOf(text),
    posterUrl,
    posterColor: draft.posterColor,
    slug: slug.trim(),
    opensAt: day === '' ? null : { day, time },
    themeId,
    minimumAge: draft.minimumAge,
    entryConditions: optionalTextOf(draft.entryConditions),
  };
}
