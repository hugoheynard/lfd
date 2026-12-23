import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { byActor, text, type Phrase } from '../phrase';

/**
 * **Le plan de table** (`documentation/folie-event/plan-de-table.md`, § 10). Ses
 * faits ne portent aucun nom, ni de salle, ni de soirée, ni de convive : la
 * phrase dit le geste, le détail les nombres.
 */
function did(gesture: string): Phrase {
  return (fact) => byActor(fact, [text(gesture)], []);
}

/** « a ajouté la table 7 à un plan de table ». */
function onTable(verb: string, preposition: string): Phrase {
  return (fact) => {
    const number = fact.payload['tableNumber'];
    return typeof number === 'number'
      ? byActor(
          fact,
          [text(`${verb} la table ${String(number)} ${preposition} plan de table`)],
          ['tableNumber'],
        )
      : byActor(fact, [text(`${verb} une table ${preposition} plan de table`)], []);
  };
}

export const SEATING_PHRASES = {
  'seating_room.drawn': did('a dessiné une salle'),
  'seating_room.corrected': did('a corrigé le dessin d’une salle'),
  'seating_room.archived': did('a archivé une salle'),
  'seating_room.restored': did('a remis une salle en service'),
  'seating_plan.opened': did('a ouvert un plan de table'),
  'seating_plan.configured': did('a réglé un plan de table'),
  'seating_plan.table_added': onTable('a ajouté', 'à un'),
  'seating_plan.table_changed': onTable('a modifié', 'dans un'),
  'seating_plan.table_removed': onTable('a retiré', 'd’un'),
  'seating_plan.bookings_placed': did('a placé des réservations à table'),
  'seating_plan.guest_moved': did('a déplacé un convive'),
  'seating_plan.bookings_released': did('a retiré des réservations de leur table'),
  'seating_plan.party_formed': did('a réuni des réservations en une tablée'),
  'seating_plan.party_locked': did('a verrouillé une tablée'),
  'seating_plan.party_unlocked': did('a déverrouillé une tablée'),
  'seating_plan.booking_detached': did('a sorti une réservation de sa tablée'),
  'seating_guest_allergies.recorded': did('a enregistré la réponse d’un convive sur ses allergies'),
  'seating_guest_allergies.erased': did('a effacé la réponse d’un convive sur ses allergies'),
  'seating_celebration.recorded': did('a noté la célébration d’une réservation'),
  'seating_celebration.erased': did('a effacé la célébration d’une réservation'),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
