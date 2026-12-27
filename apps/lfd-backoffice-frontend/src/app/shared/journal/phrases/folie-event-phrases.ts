import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { byActor, inUnit, type Noun, type Phrase, type Segment, text } from '../phrase';

import { onSubject, onSubjectChanges, theSubject } from './referential-support';

/**
 * **Folie Event** (`documentation/folie-event/plan-e1.md`). La phrase nomme le
 * geste et la personne ; la société passe au détail.
 */
const MANAGER: Noun = { the: 'à', a: 'à une personne' };

const VENUE: Noun = { the: 'le lieu', a: 'un lieu' };
const EVENT: Noun = { the: "l'événement", a: 'un événement' };
const RECURRING: Noun = { the: 'l’événement récurrent', a: 'un événement récurrent' };
/** Après « de » ou « à », où l'article ferait « de le ». */
const RECURRING_BARE: Noun = { the: '', a: 'un événement récurrent' };
const THEME: Noun = { the: 'le thème', a: 'un thème' };
const LEGAL_TEXT: Noun = { the: 'le texte légal', a: 'un texte légal' };
const TICKET_TYPE: Noun = { the: 'le tarif', a: 'un tarif' };
const DOOR_ACCESS: Noun = { the: "l'accès de porte", a: 'un accès de porte' };
/** Une commande de billets, citée par le repère de son événement. */
const PURCHASE: Noun = { the: 'la commande de', a: 'une commande' };
const PROMO_CODE: Noun = { the: 'le code promo', a: 'un code promo' };

/** Une clé des billets, citée par le début de son numéro. */
const TICKETING_KEY: Noun = { the: 'la clé', a: 'une clé' };

/** Ce que signe la clé, après « clé ». */
function signedBy(purpose: unknown): Segment {
  return text(purpose === 'access_link' ? ' des liens envoyés par e-mail' : ' du QR des billets');
}

const ticketingKeyRotated: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a changé la clé'),
      signedBy(fact.payload['purpose']),
      text(' : '),
      ...theSubject(fact, TICKETING_KEY),
      text(' sert à partir du '),
      inUnit('instant', fact.payload['signsFrom']),
    ],
    ['subjectLabel', 'purpose', 'signsFrom'],
  );

const ticketingKeyWithdrawn: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a retiré '),
      ...theSubject(fact, TICKETING_KEY),
      signedBy(fact.payload['purpose']),
      ...(fact.payload['replaced'] === true ? [text(', remplacée aussitôt par une neuve')] : []),
    ],
    ['subjectLabel', 'purpose', 'replaced'],
  );

export const FOLIE_EVENT_PHRASES = {
  'folie_event_company_access.granted': onSubject('a ouvert une société de Folie Events', MANAGER),
  'folie_event_company_access.revoked': onSubject('a retiré une société de Folie Events', MANAGER),
  'folie_event_venue.declared': onSubject('a créé', VENUE),
  'folie_event_venue.details_changed': onSubjectChanges(VENUE),
  'folie_event_venue.archived': onSubject('a archivé', VENUE),
  'folie_event_venue.restored': onSubject('a remis en service', VENUE),
  'folie_event_legal_text.written': onSubject('a corrigé le brouillon de', LEGAL_TEXT),
  'folie_event_legal_text.published': onSubject('a publié', LEGAL_TEXT),
  'folie_event_ticketing_key.rotated': ticketingKeyRotated,
  'folie_event_ticketing_key.withdrawn': ticketingKeyWithdrawn,
  'folie_event_theme.declared': onSubject('a créé', THEME),
  'folie_event_theme.details_changed': onSubjectChanges(THEME),
  'folie_event_theme.archived': onSubject('a archivé', THEME),
  'folie_event_theme.restored': onSubject('a remis en service', THEME),
  'folie_event_event.drafted': onSubject('a commencé', EVENT),
  'folie_event_event.details_changed': onSubjectChanges(EVENT),
  'folie_event_event.sessions_changed': onSubject('a changé les séances de', EVENT),
  'folie_event_event.session_rescheduled': onSubject('a reporté une séance de', EVENT),
  'folie_event_event.ticket_types_changed': onSubject('a changé les tarifs de', EVENT),
  'folie_event_event.published': onSubject('a publié', EVENT),
  'folie_event_event.withdrawn': onSubject('a repassé en brouillon', EVENT),
  'folie_event_event.paused': onSubject('a suspendu', EVENT),
  'folie_event_event.resumed': onSubject('a remis en ligne', EVENT),
  'folie_event_event.cancelled': onSubject('a annulé', EVENT),
  'folie_event_event.spaces_chosen': onSubject('a dit où se tient', EVENT),
  'folie_event_event.archived': onSubject('a archivé', EVENT),
  'folie_event_event.restored': onSubject('a restauré', EVENT),
  'folie_event_event.offer_quota_changed': onSubject(
    'a réglé le quota de billets offerts de',
    EVENT,
  ),
  'folie_event_event.payment_changed': onSubject('a réglé le paiement de', EVENT),
  'folie_event_event.buyer_refund_changed': onSubject(
    'a réglé le remboursement demandé par l’acheteur de',
    EVENT,
  ),
  'folie_event_event.transfer_changed': onSubject('a réglé quels billets se donnent pour', EVENT),
  'folie_event_event.resale_changed': onSubject('a réglé la revente des billets pour', EVENT),
  'folie_event_event.sold_out_changed': onSubject('a changé le « Complet » de', EVENT),
  'folie_event_event.featured_changed': onSubject('a changé la mise en avant de', EVENT),
  'folie_event_event.sibil_changed': onSubject('a réglé la déclaration SIBIL de', EVENT),
  'folie_event_event.offer_link_opened': onSubject('a ouvert un lien d’invitation pour', EVENT),
  'folie_event_event.offer_link_closed': onSubject('a fermé un lien d’invitation de', EVENT),
  'folie_event_event.message_sent': onSubject('a écrit aux inscrits de', EVENT),
  'folie_event_event.partner_logos_changed': onSubject(
    'a changé les partenaires affichés de',
    EVENT,
  ),
  'folie_event_ticket_type.price_changed': onSubject("a changé l'échelle de prix de", TICKET_TYPE),
  'folie_event_ticket.offered': onSubject('a offert des billets pour', EVENT),
  'folie_event_ticket.attributed': onSubject('a dit qui vient avec un billet de', EVENT),
  'folie_event_ticket.guest_link_renewed': onSubject(
    'a refait le lien d’un convive pour un billet de',
    EVENT,
  ),
  'folie_event_ticket.cancelled': onSubject('a annulé un billet de', EVENT),
  'folie_event_ticket.resent': onSubject('a renvoyé les billets de', EVENT),
  'folie_event_purchase.unfulfilled': onSubject('a encaissé, sans billets à donner,', PURCHASE),
  'folie_event_purchase.refunded_by_hand': onSubject('a remboursé à la main', PURCHASE),
  'folie_event_purchase.refunded': onSubject('a remboursé', PURCHASE),
  'folie_event_purchase.cancellation_refund_retried': onSubject(
    'a relancé le remboursement mis de côté de',
    PURCHASE,
  ),
  'folie_event_promo_code.declared': onSubject('a créé', PROMO_CODE),
  'folie_event_promo_code.revised': onSubject('a modifié', PROMO_CODE),
  'folie_event_promo_code.archived': onSubject('a archivé', PROMO_CODE),
  'folie_event_door_access.issued': onSubject('a ouvert', DOOR_ACCESS),
  'folie_event_door_access.revoked': onSubject('a coupé', DOOR_ACCESS),
  'folie_event_recurring_event.declared': onSubject('a créé', RECURRING),
  'folie_event_recurring_event.changed': onSubjectChanges(RECURRING),
  'folie_event_recurring_event.prepared': onSubject('a préparé les dates de', RECURRING_BARE),
  'folie_event_recurring_event.spaces_chosen': onSubject('a dit où se tient', RECURRING),
  'folie_event_recurring_event.day_skipped': onSubject('a sauté un jour dans', RECURRING),
  'folie_event_recurring_event.day_resumed': onSubject('a repris un jour sauté dans', RECURRING),
  'folie_event_recurring_event.day_added': onSubject('a ajouté un jour à', RECURRING_BARE),
  'folie_event_recurring_event.day_theme_chosen': onSubject(
    'a choisi le thème d’un jour dans',
    RECURRING,
  ),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
