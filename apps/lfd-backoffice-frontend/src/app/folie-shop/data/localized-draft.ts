import type { FolieShopLocalizedInput, FolieShopLocalizedText } from '@lfd/backoffice-contracts';

/**
 * **Un texte traduisible en cours de saisie** : les trois langues du
 * catalogue de la Folie Shop, toujours présentes (une chaîne vide = non
 * traduite). Le français fait foi ; les autres sont facultatives.
 */
export interface LocalizedDraft {
  readonly fr: string;
  readonly en: string;
  readonly it: string;
}

export const EMPTY_LOCALIZED_DRAFT: LocalizedDraft = { fr: '', en: '', it: '' };

/** La saisie d'un texte lu ; `null` (un libellé absent) donne une saisie vide. */
export function draftOf(text: FolieShopLocalizedText | null): LocalizedDraft {
  return text === null
    ? EMPTY_LOCALIZED_DRAFT
    : { fr: text.fr, en: text.en ?? '', it: text.it ?? '' };
}

/**
 * Ce que l'API reçoit : chaque langue rognée, les traductions vides omises.
 * Le français part tel quel, vide compris : c'est le domaine qui le refuse,
 * dans ses mots.
 */
export function inputOf(draft: LocalizedDraft): FolieShopLocalizedInput {
  const en = draft.en.trim();
  const it = draft.it.trim();
  return {
    fr: draft.fr.trim(),
    ...(en === '' ? {} : { en }),
    ...(it === '' ? {} : { it }),
  };
}

/** Deux saisies disent-elles la même chose, une fois rognées ? */
export function sameDraft(a: LocalizedDraft, b: LocalizedDraft): boolean {
  return a.fr.trim() === b.fr.trim() && a.en.trim() === b.en.trim() && a.it.trim() === b.it.trim();
}

/** Une saisie sans rien du tout : pour un texte facultatif, elle vaut `null`. */
export function isEmptyDraft(draft: LocalizedDraft): boolean {
  return sameDraft(draft, EMPTY_LOCALIZED_DRAFT);
}
