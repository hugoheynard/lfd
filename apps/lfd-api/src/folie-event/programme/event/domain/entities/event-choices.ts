import { ThemeNotSelectableError, VenueNotSelectableError } from "../errors/event-errors.js";

/** Un lieu ou un thème proposé à l'événement. */
export interface Choice {
  readonly id: string;
  readonly legalEntityId: string;
  readonly inService: boolean;
}

export interface EventChoices {
  readonly venue: Choice | null;
  readonly theme: Choice | null;
}

export interface ChoiceIds {
  readonly venueId: string | null;
  readonly themeId: string | null;
}

export function idsOf({ venue, theme }: EventChoices): ChoiceIds {
  return { venueId: venue?.id ?? null, themeId: theme?.id ?? null };
}

/** Un choix archivé reste permis à qui l'avait déjà ; une autre société, jamais. */
export function assertSelectable(
  legalEntityId: string,
  { venue, theme }: EventChoices,
  before: ChoiceIds | null,
): void {
  const refused = (choice: Choice | null, held: string | null | undefined) =>
    choice !== null &&
    (choice.legalEntityId !== legalEntityId || (!choice.inService && choice.id !== held));
  if (refused(venue, before?.venueId)) {
    throw new VenueNotSelectableError();
  }
  if (refused(theme, before?.themeId)) {
    throw new ThemeNotSelectableError();
  }
}
