import { z } from "zod";

import { JOURNAL_FACT_TYPES, JOURNAL_FACTS } from "../index.js";
import type { JournalValueMeta } from "../fact.js";

/**
 * **La boucle fermée du lot B** (`documentation/journalisation/architecture-journalisation.md`, D5 et D6,
 * 2026-09-19) — sur le catalogue ENTIER, et non famille par famille.
 *
 * Trois règles, chacune avec ses exemptions écrites et leur raison :
 *
 * 1. chaque type actif nomme son sujet (`subjectLabel`, obligatoire ou
 *    facultatif) ;
 * 2. aucun objet n'est cité par son seul identifiant ;
 * 3. aucune forme courante ne porte de clé `email` — la règle « jamais de
 *    coordonnées au journal ».
 *
 * Les listes se vident, elles ne grandissent pas : un type neuf qui n'y
 * satisfait pas échoue ici, et l'exempter demande d'écrire pourquoi.
 */

/** Le plan de table ignore la société de son sujet : le journal ne saurait pas murer un nom. */
const SEATING_UNNAMED =
  "un nom de salle ou de soirée serait lu par l'équipe des autres sociétés : le bloc ne connaît pas la sienne";

/** Les types actifs SANS `subjectLabel`, et pourquoi. */
const UNNAMED_SUBJECTS: Readonly<Record<string, string>> = {
  "product.ingredients_saved":
    "écrit par le contexte des ingrédients, qui ne lit pas les fiches, par construction",
  "mail.recipient_searched":
    "une recherche par adresse n'a d'autre nom que l'adresse, qui ne va jamais au journal (le-suivi-des-e-mails.md, décision 8)",
  "mail.preference_recipient_revealed":
    "une ligne du registre de préférence n'a d'autre nom que son adresse, qui ne va jamais au journal (la-desinscription-et-l-accord.md, C4)",
  "mail.preference_recipient_searched":
    "une recherche par adresse n'a d'autre nom que l'adresse, qui ne va jamais au journal (la-desinscription-et-l-accord.md, C4)",
  "mail.marketing_unsubscribed_by_staff":
    "une ligne du registre de préférence n'a d'autre nom que son adresse, qui ne va jamais au journal (la-desinscription-et-l-accord.md, C4)",
  "subscription.status_changed": "un panier récurrent n'a pas de nom",
  "subscription.occurrence_overridden": "un panier récurrent n'a pas de nom",
  "subscription.deleted": "un panier récurrent n'a pas de nom",
  "catalog_delivery.accepted": "une arrivée de catalogue n'a pas de nom ; ses ids la disent",
  "catalog_price_history.retraced": "l'historique des prix n'a pas de nom ; ses SKU le disent",
  "order_cutoff.created": "une règle d'heure limite se dit par son contenu (point, jour, heure)",
  "order_cutoff.updated": "une règle d'heure limite se dit par son contenu (point, jour, heure)",
  "order_cutoff.removed": "une règle d'heure limite se dit par son contenu (point, jour, heure)",
  "order_cutoff_waiver.granted": "une dérogation se dit par son client (nommé) et sa journée",
  "order_cutoff_waiver.revoked": "une dérogation se dit par son client (nommé) et sa journée",
  "order_late_fee.set": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "order_late_fee.cleared": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "order_delivery_vat.mode_set": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "delivery_availability.updated": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "delivery_pricing.updated": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "order_opening.updated": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "staff_suggestion_order.changed": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "order_cutoff_settings.updated": "réglage unique : son sujet n'a pas d'autre nom que son type",
  "production_quality_settings.updated":
    "réglage unique : son sujet n'a pas d'autre nom que son type",
  "production_tranche_settings.updated":
    "réglage unique : son sujet n'a pas d'autre nom que son type",
  "production_dossier_copy_settings.updated":
    "réglage unique : son sujet n'a pas d'autre nom que son type",
  "production_plan_arrest_setting.updated":
    "réglage unique : son sujet n'a pas d'autre nom que son type",
  "production_display_settings.updated":
    "réglage unique : son sujet n'a pas d'autre nom que son type",
  "production_tracking_settings.updated":
    "réglage unique : son sujet n'a pas d'autre nom que son type",
  "payment_refund.unmatched":
    "un remboursement hors commande n'a d'autre nom que son `re_…`, qui est déjà son sujet",
  "card_payment.unmatched":
    "un événement du prestataire hors de nos paiements n'a d'autre nom que son compte et son `evt_…`, qui sont déjà son sujet",
  "seating_room.drawn": SEATING_UNNAMED,
  "seating_room.corrected": SEATING_UNNAMED,
  "seating_room.archived": SEATING_UNNAMED,
  "seating_room.restored": SEATING_UNNAMED,
  "seating_setup.drawn": SEATING_UNNAMED,
  "seating_setup.corrected": SEATING_UNNAMED,
  "seating_setup.archived": SEATING_UNNAMED,
  "seating_setup.restored": SEATING_UNNAMED,
  "seating_table_model.added": SEATING_UNNAMED,
  "seating_table_model.corrected": SEATING_UNNAMED,
  "seating_table_model.archived": SEATING_UNNAMED,
  "seating_table_model.restored": SEATING_UNNAMED,
  "seating_plan.opened": SEATING_UNNAMED,
  "seating_plan.configured": SEATING_UNNAMED,
  "seating_plan.space_added": SEATING_UNNAMED,
  "seating_plan.space_laid_out": SEATING_UNNAMED,
  "seating_plan.space_moved": SEATING_UNNAMED,
  "seating_plan.space_removed": SEATING_UNNAMED,
  "seating_plan.table_added": SEATING_UNNAMED,
  "seating_plan.table_changed": SEATING_UNNAMED,
  "seating_plan.table_removed": SEATING_UNNAMED,
  "seating_plan.bookings_placed": SEATING_UNNAMED,
  "seating_plan.guest_moved": SEATING_UNNAMED,
  "seating_plan.bookings_released": SEATING_UNNAMED,
  "seating_plan.party_formed": SEATING_UNNAMED,
  "seating_plan.party_locked": SEATING_UNNAMED,
  "seating_plan.party_unlocked": SEATING_UNNAMED,
  "seating_plan.booking_detached": SEATING_UNNAMED,
  "seating_plan.carried": SEATING_UNNAMED,
  "seating_plan.party_code_created": SEATING_UNNAMED,
  "seating_plan.party_joined": SEATING_UNNAMED,
  "seating_plan.party_requested": SEATING_UNNAMED,
  "seating_plan.party_request_accepted": SEATING_UNNAMED,
  "seating_plan.party_request_declined": SEATING_UNNAMED,
  "seating_guest_allergies.recorded": SEATING_UNNAMED,
  "seating_guest_allergies.erased": SEATING_UNNAMED,
  "seating_celebration.recorded": SEATING_UNNAMED,
  "seating_celebration.erased": SEATING_UNNAMED,
};

/**
 * Les identifiants qui restent nus (`type:chemin`), et pourquoi. Un `id` à
 * côté de son nom (`{ id, name }`, ou `{ id, ville, codePostal }` pour une
 * adresse) n'est pas nu.
 */
const BARE_REFS: Readonly<Record<string, string>> = {
  "company.bank_account_changed:bankAccountId": "le RIB est décrit par `before` / `after`",
  "delivery_departure.chosen:previous":
    "nommé tant que le point existe ; un point de retrait supprimé depuis n'a plus de nom à donner",
  "delivery_round.stop_moved:order":
    "nommée par son numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_round.stop_removed:order":
    "nommée par son numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  // Plan « À la porte », lot A (2026-10-01) : le numéro est celui que le départ
  // a FIGÉ sur l'arrêt ; un arrêt sans instantané n'en a pas à donner.
  "delivery_round.stop_arrived:order":
    "nommée par son numéro figé au départ ; un arrêt sans instantané n'a pas de nom à donner",
  "delivery_round.incident_reported:order":
    "nommée par son numéro figé au départ ; un arrêt sans instantané n'a pas de nom à donner",
  "delivery_round.stop_handed_over:order":
    "nommée par son numéro figé au départ ; un arrêt sans instantané n'a pas de nom à donner",
  "delivery_round.stop_deposited:order":
    "nommée par son numéro figé au départ ; un arrêt sans instantané n'a pas de nom à donner",
  "delivery_round.stop_deposit_authorized:order":
    "nommée par son numéro figé au départ ; un arrêt sans instantané n'a pas de nom à donner",
  "delivery_round.stop_brought_back:order":
    "nommée par son numéro figé au départ ; un arrêt sans instantané n'a pas de nom à donner",
  "delivery_round.stop_closed_without_handover:order":
    "nommée par son numéro lu au commerce ; une commande qu'il ne connaît plus n'a plus de nom à donner",
  "delivery_round.proposal_applied:rounds[].before[]":
    "nommées par leur numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_round.proposal_applied:rounds[].after[]":
    "nommées par leur numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_round.removed:orders[]":
    "nommées par leur numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_round.reordered:before[]":
    "nommées par leur numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_round.reordered:after[]":
    "nommées par leur numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_bin.shared:partnerOrder":
    "nommée par son numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_bin.voided:order":
    "nommée par son numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_bin.loaded:order":
    "nommée par son numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_bin.unloaded:order":
    "nommée par son numéro ; une commande que le commerce ne connaît plus n'a plus de nom à donner",
  "delivery_bin.unloaded:loadedBy":
    "nommé par l'annuaire ; une fiche staff que l'annuaire ne sait plus nommer n'a plus de nom à donner",
  "delivery_round.driver_assigned:driver":
    "nommé par l'annuaire ; une fiche staff que l'annuaire ne sait plus nommer n'a plus de nom à donner",
  "delivery_round.driver_assigned:previous":
    "nommé par l'annuaire ; une fiche staff que l'annuaire ne sait plus nommer n'a plus de nom à donner",
  "delivery_round.driver_unassigned:previous":
    "nommé par l'annuaire ; une fiche staff que l'annuaire ne sait plus nommer n'a plus de nom à donner",
  "company.fulfillment_preference_set:pickupAddress":
    "un point de retrait disparu se cite par son id",
  "company.client_note_edited_by_staff:noteId":
    "le nom d'une note est son titre, c'est-à-dire du contenu",
  "subscription.created:subscriptionId": "un panier récurrent n'a pas de nom",
  "subscription.deleted:pickupAddress": "un point de retrait disparu se cite par son id",
  "support.requested:supportRequestId": "une demande de contact n'a pas de nom",
  "support.handled:supportRequestId": "une demande de contact n'a pas de nom",
  "feature_access.exemption_added:exemptionId":
    "une exemption n'a pour nom que l'adresse qu'elle ouvre — todo-derogations-d-acces.md",
  "feature_access.exemption_removed:exemptionId":
    "une exemption n'a pour nom que l'adresse qu'elle ouvre — todo-derogations-d-acces.md",
  "catalog_delivery.accepted:deliveryId": "une arrivée de catalogue n'a pas de nom",
  "catalog_delivery.accepted:revisionId": "une arrivée de catalogue n'a pas de nom",
  "catalog_delivery.accepted:versionId": "une arrivée de catalogue n'a pas de nom",
  "lead.converted:linkedUserId":
    "à l'inscription, la personne n'a pas d'autre nom que son e-mail, qui n'entre pas",
  "appointment.requested:appointmentId": "un rendez-vous n'a pas de nom ; son sujet est nommé",
  "appointment.confirmed:appointmentId": "un rendez-vous n'a pas de nom ; son sujet est nommé",
  "appointment.cancelled:appointmentId": "un rendez-vous n'a pas de nom ; son sujet est nommé",
  "appointment.honored:appointmentId": "un rendez-vous n'a pas de nom ; son sujet est nommé",
  "appointment.no_show:appointmentId": "un rendez-vous n'a pas de nom ; son sujet est nommé",
  "order.placed:orderId": "voisine son nom figé (`orderNumber`)",
  "order.placed:companyId": "voisine son nom figé (`clientName`), et la croissance la lit",
  "order.ready:orderId": "voisine son nom figé (`orderNumber`)",
  "order.abandoned:orderId": "voisine son nom figé (`orderNumber`)",
  "order.cancelled:orderId": "voisine son nom figé (`orderNumber`)",
  "production_day.order_withdrawn:orderId": "voisine son nom figé au plan (`orderNumber`)",
  "production_day.order_quantities_raised:orderId": "voisine son nom figé au plan (`orderNumber`)",
  "order.cancelled:cancelledBy": "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.cancelled:cancelledByCustomer": "un client que l'annuaire ne nomme pas se cite par son id",
  // La modification d'une commande (plan de modification, M1, 2026-10-23).
  "order.revised:orderId": "voisine son nom figé (`orderNumber`)",
  "order.revised:revisedBy": "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.revised:revisedByCustomer": "un client que l'annuaire ne nomme pas se cite par son id",
  "order.ready:readyBy": "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  // Le départ incomplet décidé (plan E6c2, § 5, 2026-10-25).
  "order.shortfall_decided:orderId": "voisine son nom figé (`orderNumber`)",
  "backorder.converted:orderId": "voisine son nom figé (`orderNumber`)",
  "order.budget_commitment_corrected:orderId": "voisine son nom figé (`orderNumber`)",
  // La commande offerte (la-commande-offerte.md, § 2.6).
  "order.offered:orderId": "voisine son nom figé (`orderNumber`)",
  "order.offered:offeredBy": "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.offer_revalued:orderId": "voisine son nom figé (`orderNumber`)",
  "order.budget_commitment_corrected:correctedBy":
    "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  // La référence de commande donnée par le client, corrigée (`reference-de-commande-du-client.md`, § 3).
  "order.invoice_separation_changed:orderId": "voisine son nom figé (`orderNumber`)",
  "order.invoice_separation_changed:changedBy":
    "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.external_number_corrected:orderId": "voisine son nom figé (`orderNumber`)",
  "order.external_number_corrected:correctedBy":
    "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.external_number_corrected:correctedByCustomer":
    "un client que l'annuaire ne nomme pas se cite par son id",
  "order.shortfall_decided:decidedBy":
    "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.shortfall_reported:reportedBy":
    "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  // La demande de modification après l'heure limite (plan de modification, M4, 2026-10-23).
  "order.change_requested:orderId": "voisine son nom figé (`orderNumber`)",
  "order.change_requested:requestId":
    "la demande s'anonymise : on ne recopie au journal ni son auteur ni son texte",
  "order.change_applied:orderId": "voisine son nom figé (`orderNumber`)",
  "order.change_applied:requestId":
    "la demande s'anonymise : on ne recopie au journal ni son auteur ni son texte",
  "order.change_refused:orderId": "voisine son nom figé (`orderNumber`)",
  "order.change_refused:requestId":
    "la demande s'anonymise : on ne recopie au journal ni son auteur ni son texte",
  "order.no_show:orderId": "voisine son nom figé (`orderNumber`)",
  "order.no_show:noShowBy": "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  // Le visa des commandes (plan du visa, 2026-11-21).
  "order.reviewed:orderId": "voisine son nom figé (`orderNumber`)",
  "order.reviewed:reviewedBy": "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.review_withdrawn:orderId": "voisine son nom figé (`orderNumber`)",
  "order.review_withdrawn:withdrawnBy":
    "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order.handed_over:orderId": "voisine son nom figé (`orderNumber`)",
  "order.handed_over:handedOverBy":
    "une fiche staff que l'annuaire ne nomme pas se cite par son id",
  "order_cutoff.created:pickupAddress": "un point de retrait disparu se cite par son id",
  "order_cutoff.updated:pickupAddress": "un point de retrait disparu se cite par son id",
  "order_cutoff.removed:pickupAddress": "un point de retrait disparu se cite par son id",
  "order_time_limit.product_excluded:product":
    "une fiche que le référentiel ne nomme plus se cite par son id",
  "order_time_limit.product_included:product":
    "une fiche que le référentiel ne nomme plus se cite par son id",
  // La sortie de réserve vers une boutique (plan A1, lot A1.4, 2026-10-25).
  "packing_stock.sent_to_shop:site": "un point de retrait disparu se cite par son id",
  "packing_stock.sent_to_shop:resupplyId":
    "un réassort n'a pas de nom obligatoire : il se lit par son point (`site`) et ses lignes",
  "volume_commitment.signed:company":
    "aucune clé étrangère n'attache un engagement à une société : inconnue, elle se cite par son id",
  "volume_commitment.closed:company":
    "aucune clé étrangère n'attache un engagement à une société : inconnue, elle se cite par son id",
};

/**
 * Les types dont la forme courante porte encore un e-mail, et pourquoi.
 * Ceux-là seulement : tout autre échoue. Les dérogations d'accès sont la
 * SEULE exception, mise de côté par Hugo le 2026-09-19 (`8bef9b98`) — voir
 * `documentation/droits-et-permissions/todo-derogations-d-acces.md`.
 */
const EMAIL_CARRIERS: Readonly<Record<string, string>> = {
  "feature_access.exemption_added":
    "mis de côté par Hugo : documentation/droits-et-permissions/todo-derogations-d-acces.md",
  "feature_access.exemption_removed":
    "mis de côté par Hugo : documentation/droits-et-permissions/todo-derogations-d-acces.md",
};

function activeTypes(): readonly [string, z.ZodType][] {
  return JOURNAL_FACT_TYPES.flatMap((type): [string, z.ZodType][] => {
    const entry = JOURNAL_FACTS[type];
    return entry.retired ? [] : [[type, entry.payload]];
  });
}

describe("la boucle fermée des noms du journal (lot B)", () => {
  it("donne un `subjectLabel` à chaque type actif, hors exemptions écrites", () => {
    const unnamed = activeTypes()
      .filter(([, schema]) => !hasSubjectLabel(schema))
      .map(([type]) => type);

    expect(unnamed.sort()).toEqual(Object.keys(UNNAMED_SUBJECTS).sort());
  });

  it("ne cite aucun objet par son seul identifiant, hors exemptions écrites", () => {
    const bare = activeTypes().flatMap(([type, schema]) =>
      bareRefs(schema).map((path) => `${type}:${path}`),
    );

    expect([...new Set(bare)].sort()).toEqual(Object.keys(BARE_REFS).sort());
  });

  it("n'écrit aucun e-mail, à aucune profondeur, hors exemptions écrites", () => {
    const carriers = activeTypes()
      .filter(([, schema]) => keysOf(schema).includes("email"))
      .map(([type]) => type);

    expect(carriers.sort()).toEqual(Object.keys(EMAIL_CARRIERS).sort());
  });

  it("donne une raison à chaque exemption", () => {
    const reasons = [
      ...Object.values(UNNAMED_SUBJECTS),
      ...Object.values(BARE_REFS),
      ...Object.values(EMAIL_CARRIERS),
    ];

    expect(reasons.filter((reason) => reason.trim().length < 10)).toEqual([]);
  });
});

function hasSubjectLabel(schema: z.ZodType): boolean {
  if (schema instanceof z.ZodObject) {
    return "subjectLabel" in schema.shape;
  }
  if (schema instanceof z.ZodUnion) {
    return schema.options.every((option: z.ZodType) => hasSubjectLabel(option));
  }
  return false;
}

/** Les chemins des identifiants nus (`ref`) qui ne sont pas l'`id` d'un objet cité. */
function bareRefs(schema: z.ZodType, path = ""): string[] {
  const meta: JournalValueMeta | undefined = schema.meta();
  if (meta?.ref !== undefined) {
    return [path];
  }
  if (schema instanceof z.ZodObject) {
    const shape: Record<string, z.ZodType> = schema.shape;
    if (isCited(shape)) {
      return [];
    }
    return Object.entries(shape).flatMap(([key, child]) =>
      bareRefs(child, path === "" ? key : `${path}.${key}`),
    );
  }
  return childrenOf(schema).flatMap(({ suffix, child }) => bareRefs(child, `${path}${suffix}`));
}

/** Toutes les clés d'objet d'un schéma, à toute profondeur. */
function keysOf(schema: z.ZodType): string[] {
  if (schema instanceof z.ZodObject) {
    const shape: Record<string, z.ZodType> = schema.shape;
    return Object.entries(shape).flatMap(([key, child]) => [key, ...keysOf(child)]);
  }
  return childrenOf(schema).flatMap(({ child }) => keysOf(child));
}

/** Les schémas qu'un conteneur (optionnel, tableau, union…) enveloppe. */
function childrenOf(schema: z.ZodType): { suffix: string; child: z.ZodType }[] {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return [{ suffix: "", child: schema.unwrap() }];
  }
  if (schema instanceof z.ZodArray) {
    return [{ suffix: "[]", child: schema.element }];
  }
  if (schema instanceof z.ZodRecord) {
    return [{ suffix: "{}", child: schema.valueType }];
  }
  if (schema instanceof z.ZodUnion) {
    return schema.options.map((option: z.ZodType) => ({ suffix: "", child: option }));
  }
  return [];
}

/**
 * Un objet cité : son `id` à côté de ce qui le reconnaît — son nom (facultatif
 * pour une personne), ou sa ville et son code postal pour une adresse.
 */
function isCited(shape: Record<string, z.ZodType>): boolean {
  const keys = Object.keys(shape).sort().join(",");
  return keys === "id,name" || keys === "codePostal,id,ville";
}
