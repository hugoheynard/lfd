import { buildLocalized } from "../../../../../platform/i18n/localized-text.js";
import { posterColorOf } from "../../../shared/domain/poster-color.js";
import {
  FOLIE_EVENT_LANGUAGES,
  optionalText,
  sameText,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import {
  checkedEntryRules,
  NO_ENTRY_RULES,
  type EntryRules,
  type EntryRulesInput,
} from "../value-objects/entry-rules.js";
import { eventSlug } from "../value-objects/event-slug.js";
import { instantOf, sameInstant, type ParisMoment } from "../value-objects/paris-moment.js";
import {
  checkedLateSales,
  NO_LATE_SALES,
  type LateSales,
  type LateSalesInput,
} from "../value-objects/late-sales.js";
import {
  checkedSeatingNeed,
  NO_SEATING_NEED,
  type SeatingNeed,
  type SeatingNeedInput,
} from "../value-objects/seating-need.js";

export interface EventDetailsInput extends EntryRulesInput, SeatingNeedInput, LateSalesInput {
  readonly title: LocalizedInput;
  readonly text: LocalizedInput | null;
  readonly posterUrl: string | null;
  /** Absente : celle en place ; `null` : celle du thème. */
  readonly posterColor?: string | null | undefined;
  readonly slug: string;
  /** Quand la page devient visible, une fois publiée ; `null` : dès la publication. */
  readonly opensAt: ParisMoment | null;
}

export interface EventDetails extends EntryRules, SeatingNeed, LateSales {
  readonly title: LocalizedText;
  readonly text: LocalizedText | null;
  readonly posterUrl: string | null;
  /** La sienne ; `null` : celle de son thème, lue en direct. */
  readonly posterColor: string | null;
  readonly slug: string;
  readonly opensAt: Date | null;
  readonly venueId: string | null;
  readonly themeId: string | null;
}

type Change<T> = { readonly from: T; readonly to: T };
export interface EventDetailsChanges {
  readonly title?: Change<LocalizedText>;
  readonly text?: Change<LocalizedText | null>;
  readonly posterUrl?: Change<string | null>;
  readonly posterColor?: Change<string | null>;
  readonly slug?: Change<string>;
  readonly opensAt?: Change<string | null>;
  readonly venueId?: Change<string | null>;
  readonly themeId?: Change<string | null>;
  readonly minimumAge?: Change<number | null>;
  readonly entryConditions?: Change<LocalizedText | null>;
  readonly needsSeatingPlan?: Change<boolean>;
  readonly sellsAfterStart?: Change<boolean>;
}

export function checkedDetails(
  input: EventDetailsInput,
  choices: { readonly venueId: string | null; readonly themeId: string | null },
  held: EntryRules & SeatingNeed & LateSales & Pick<EventDetails, "posterColor"> = {
    posterColor: null,
    ...NO_ENTRY_RULES,
    ...NO_SEATING_NEED,
    ...NO_LATE_SALES,
  },
): EventDetails {
  const poster = input.posterUrl?.trim() ?? "";
  return {
    title: buildLocalized(FOLIE_EVENT_LANGUAGES, "titre", input.title),
    text: optionalText("texte de l'événement", input.text),
    posterUrl: poster === "" ? null : poster,
    posterColor: posterColorOf(input.posterColor, held.posterColor),
    slug: eventSlug(input.slug),
    opensAt: input.opensAt === null ? null : instantOf(input.opensAt),
    ...choices,
    ...checkedEntryRules(input, held),
    ...checkedSeatingNeed(input, held),
    ...checkedLateSales(input, held),
  };
}

/** `null` : la fiche disait déjà cela. */
export function detailsChanges(from: EventDetails, to: EventDetails): EventDetailsChanges | null {
  const changes: EventDetailsChanges = {
    ...(sameText(from.title, to.title) ? {} : { title: { from: from.title, to: to.title } }),
    ...(sameText(from.text, to.text) ? {} : { text: { from: from.text, to: to.text } }),
    ...(from.posterUrl === to.posterUrl
      ? {}
      : { posterUrl: { from: from.posterUrl, to: to.posterUrl } }),
    ...(from.posterColor === to.posterColor
      ? {}
      : { posterColor: { from: from.posterColor, to: to.posterColor } }),
    ...(from.slug === to.slug ? {} : { slug: { from: from.slug, to: to.slug } }),
    ...(sameInstant(from.opensAt, to.opensAt)
      ? {}
      : {
          opensAt: {
            from: from.opensAt?.toISOString() ?? null,
            to: to.opensAt?.toISOString() ?? null,
          },
        }),
    ...(from.venueId === to.venueId ? {} : { venueId: { from: from.venueId, to: to.venueId } }),
    ...(from.themeId === to.themeId ? {} : { themeId: { from: from.themeId, to: to.themeId } }),
    ...(from.minimumAge === to.minimumAge
      ? {}
      : { minimumAge: { from: from.minimumAge, to: to.minimumAge } }),
    ...(sameText(from.entryConditions, to.entryConditions)
      ? {}
      : { entryConditions: { from: from.entryConditions, to: to.entryConditions } }),
    ...(from.needsSeatingPlan === to.needsSeatingPlan
      ? {}
      : { needsSeatingPlan: { from: from.needsSeatingPlan, to: to.needsSeatingPlan } }),
    ...(from.sellsAfterStart === to.sellsAfterStart
      ? {}
      : { sellsAfterStart: { from: from.sellsAfterStart, to: to.sellsAfterStart } }),
  };
  return Object.keys(changes).length === 0 ? null : changes;
}
