import type { EventDetailView, EventKind, ReviseEventPayload } from '@lfd/backoffice-contracts';

/** Ce que l'étape « Événement » garde en cours de saisie. */
export interface EventIdentity {
  readonly name: string;
  readonly date: string;
  readonly endDate: string;
  readonly kind: EventKind | null;
  readonly organizerId: string | null;
}

/** Un serveur d'avant n'envoie pas `endDate` : l'événement dure un jour. */
export function lastDayOf(event: EventDetailView): string {
  return event.endDate ?? event.date;
}

/** Ce qui est enregistré, tel que la saisie le porte. Un champ non envoyé se lit « rien ». */
export function identityOf(event: EventDetailView): EventIdentity {
  return {
    name: event.name,
    date: event.date,
    endDate: lastDayOf(event),
    kind: event.kind ?? null,
    organizerId: event.organizer?.id ?? null,
  };
}

/**
 * Ce qui a changé, et rien d'autre : réécrire un champ intact effacerait ce
 * qu'une autre personne vient d'enregistrer. `null` : rien n'a changé, ou la
 * saisie ne peut pas partir (un nom vide, un dernier jour avant le premier).
 */
export function revisionOf(
  recorded: EventIdentity,
  draft: EventIdentity,
): ReviseEventPayload | null {
  const name = draft.name.trim();
  const { date, endDate, kind, organizerId } = draft;
  if (name === '' || date === '' || endDate === '' || endDate < date) {
    return null;
  }
  const payload: ReviseEventPayload = {};
  if (name !== recorded.name) payload.name = name;
  if (date !== recorded.date) payload.date = date;
  if (endDate !== recorded.endDate) payload.endDate = endDate;
  if (kind !== null && kind !== recorded.kind) payload.kind = kind;
  if (organizerId !== recorded.organizerId) payload.organizerId = organizerId;
  return Object.keys(payload).length === 0 ? null : payload;
}
