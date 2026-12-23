import type { EntryRules } from "../event/domain/value-objects/entry-rules.js";

/** Ce qu'une soirée annonce à qui vient. */
export type EventNotice = EntryRules;

/**
 * **Ce qu'il faut savoir avant de venir** : déclarée et tenue par le programme,
 * lue par « mes billets ». Le billet garde ce qu'il a imprimé ; ceci est la
 * règle d'aujourd'hui, qui peut avoir changé depuis l'achat.
 */
export abstract class EventNotices {
  /** `null` : l'événement n'existe pas. */
  abstract of(eventId: string): Promise<EventNotice | null>;
}
