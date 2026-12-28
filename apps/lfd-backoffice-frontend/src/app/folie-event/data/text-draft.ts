import type { FolieEventText, FolieEventTextInput } from '@lfd/backoffice-contracts';

/** Un texte public en cours de saisie : le français, qui fait foi, et l'anglais, facultatif. */
export interface TextDraft {
  readonly fr: string;
  readonly en: string;
}

export const EMPTY_TEXT: TextDraft = { fr: '', en: '' };

export function textDraftOf(text: FolieEventText | null): TextDraft {
  return text === null ? EMPTY_TEXT : { fr: text.fr, en: text.en ?? '' };
}

/** Le français part même vide : c'est l'API qui le refuse, dans ses mots. */
export function textInputOf(draft: TextDraft): FolieEventTextInput {
  const en = draft.en.trim();
  return { fr: draft.fr.trim(), ...(en === '' ? {} : { en }) };
}

/** Pour un texte facultatif : vidé dans les deux langues, il s'efface. */
export function optionalTextOf(draft: TextDraft): FolieEventTextInput | null {
  return draft.fr.trim() === '' && draft.en.trim() === '' ? null : textInputOf(draft);
}
