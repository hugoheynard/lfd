import type { ThemeCopy } from "../../../event/domain/entities/event-origin.js";
import {
  optionalText,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";

/** L'affiche et le texte que ses dates montrent, quand aucun thème n'en donne. */
export interface RecurringLook {
  readonly posterUrl: string | null;
  readonly text: LocalizedText | null;
}

export interface RecurringLookInput {
  /** Absents : ceux en place ; `null` les efface. */
  readonly posterUrl?: string | null | undefined;
  readonly text?: LocalizedInput | null | undefined;
}

export const NO_LOOK: RecurringLook = { posterUrl: null, text: null };

export function checkedLook(input: RecurringLookInput, held: RecurringLook): RecurringLook {
  const poster = input.posterUrl?.trim() ?? "";
  return {
    posterUrl: input.posterUrl === undefined ? held.posterUrl : poster === "" ? null : poster,
    text:
      input.text === undefined
        ? held.text
        : optionalText("texte de l'événement récurrent", input.text),
  };
}

/**
 * **Ce qu'une date montre** : l'affiche et le texte de son thème, sinon ceux de son créneau,
 * sinon ceux de l'événement récurrent. Chacun à part : un thème sans texte laisse celui du
 * créneau.
 */
export function shownLook(
  theme: ThemeCopy<LocalizedText>,
  slot: RecurringLook,
  common: RecurringLook,
): ThemeCopy<LocalizedText> {
  return {
    themeId: theme.themeId,
    posterUrl: theme.posterUrl ?? slot.posterUrl ?? common.posterUrl,
    text: theme.text ?? slot.text ?? common.text,
  };
}
