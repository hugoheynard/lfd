import type { CorrectFolieEventEventPayload, FolieEventEventView } from '@lfd/backoffice-contracts';

import { textDraftOf, textInputOf } from './text-draft';

/**
 * La fiche telle qu'elle est enregistrée. La route la prend entière : une carte qui n'en
 * règle qu'un point renvoie le reste tel quel. Les champs facultatifs absents ne bougent pas.
 */
export function savedDetails({
  version,
  title,
  text,
  posterUrl,
  slug,
  opensAt,
  venue,
  theme,
}: FolieEventEventView): CorrectFolieEventEventPayload {
  return {
    version,
    title: textInputOf(textDraftOf(title)),
    text: text === null ? null : textInputOf(textDraftOf(text)),
    posterUrl,
    slug,
    opensAt,
    venueId: venue?.id ?? null,
    themeId: theme?.id ?? null,
  };
}
