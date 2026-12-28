import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { byActor, text, type Phrase } from '../phrase';

/**
 * **Le plan de table** (`documentation/folie-event/plan-de-table.md`, § 10). Ses
 * faits ne portent aucun nom, ni d’espace, ni de mise en place, ni de soirée, ni de convive : la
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
  'seating_room.drawn': did('a dessiné un espace'),
  'seating_room.corrected': did('a corrigé le dessin d’un espace'),
  'seating_room.archived': did('a archivé un espace'),
  'seating_room.restored': did('a remis un espace en service'),
  'seating_setup.drawn': did('a dessiné une mise en place'),
  'seating_setup.corrected': did('a corrigé une mise en place'),
  'seating_setup.archived': did('a archivé une mise en place'),
  'seating_setup.restored': did('a remis une mise en place en service'),
  'seating_table_model.added': did('a ajouté un modèle de table'),
  'seating_table_model.corrected': did('a corrigé un modèle de table'),
  'seating_table_model.archived': did('a archivé un modèle de table'),
  'seating_table_model.restored': did('a remis un modèle de table en service'),
  'seating_plan.opened': did('a ouvert un plan de table'),
  'seating_plan.configured': did('a réglé un plan de table'),
  'seating_plan.space_added': did('a ajouté un espace à un plan de table'),
  'seating_plan.space_laid_out': did('a changé la mise en place d’un espace dans un plan de table'),
  'seating_plan.space_moved': did('a déplacé un espace dans un plan de table'),
  'seating_plan.space_removed': did('a retiré un espace d’un plan de table'),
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
  'seating_plan.carried': did('a repris le plan de table d’une autre date'),
  'seating_plan.party_code_created': did('a demandé un code à partager entre amis'),
  'seating_plan.party_joined': did('a rejoint une tablée avec un code'),
  'seating_plan.party_requested': did('a demandé à rejoindre une tablée'),
  'seating_plan.party_request_accepted': did('a accepté de réunir deux tablées'),
  'seating_plan.party_request_declined': did('a refusé de réunir deux tablées'),
  'seating_guest_allergies.recorded': did('a enregistré la réponse d’un convive sur ses allergies'),
  'seating_guest_allergies.erased': did('a effacé la réponse d’un convive sur ses allergies'),
  'seating_celebration.recorded': did('a noté la célébration d’une réservation'),
  'seating_celebration.erased': did('a effacé la célébration d’une réservation'),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
