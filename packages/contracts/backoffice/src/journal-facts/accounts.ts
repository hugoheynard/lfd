import { z } from "zod";

import { deferredTermSchema } from "@lfd/contracts";
import { COLLECTION_FORMS, companyFollowAspectSchema } from "@lfd/contracts";
import {
  SITE_MENU_STATES,
  SUB_ACCOUNT_MENU_MODES,
  SUB_ACCOUNT_OFF_MENU_DISPLAYS,
} from "@lfd/contracts";
import { DOORSTEP_RULES } from "../delivery-doorstep-rule.js";
import { CRATE_PICKUP_DAYS, CRATE_PICKUP_MODES } from "../delivery-crate.js";
import { ADDRESS_POINT_KINDS } from "../delivery-address-suggestions.js";
import { companyMemberRoleSchema } from "@lfd/contracts";
import { fulfillmentMethodSchema } from "@lfd/contracts";
import { recurrenceSchema, subscriptionStatusSchema } from "@lfd/contracts";
import { supportChannelSchema } from "../support.js";
import { companyContactModeSchema } from "../company-contact-note.js";
import { COMMITMENT_TIMINGS } from "@lfd/contracts";
import {
  count,
  day,
  empty,
  fact,
  instant,
  named,
  namedOrBare,
  payload,
  ref,
  retired,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";

/**
 * **Les comptes et les paniers** — une société, les personnes qui y entrent,
 * leurs paniers récurrents, leurs demandes de contact, et les accès aux
 * fonctionnalités. Écrits par `publishTraced` (actes du staff et gestes du
 * client) ou par les abonnés de la croissance (parcours d'inscription).
 *
 * Lot B du plan des phrases (2026-09-19) : un fait sur une société porte le
 * nom de la société au moment du fait (`subjectLabel`, D6) ; une adresse, un
 * contact ou une personne cités le sont avec leur nom du moment (D5). Les
 * formes d'avant restent dans `history` — le journal ne se réécrit pas.
 */

/**
 * Ajoute le nom du sujet à une charge, et garde la forme d'avant en historique :
 * la plupart des charges de la famille ont changé de cette seule façon.
 */
function labelled<S extends z.ZodRawShape>(shape: S) {
  return fact(payload({ subjectLabel: subjectLabel(), ...shape }), [payload(shape)]);
}

/**
 * Une **personne** citée (contact, membre, détenteur) : son id, et son nom du
 * moment **quand il est connu**. Un profil ou un contact peut n'en porter aucun
 * — le nom est facultatif dans le domaine — et l'e-mail n'en tient jamais lieu :
 * c'est une coordonnée. Écrit ici plutôt que dans `fact.ts` (lot B) : `named`
 * y exige un nom, et seule cette famille cite des personnes sans nom garanti.
 */
const person = (target: string) =>
  z.strictObject({ id: ref(target), name: z.string().min(1).optional() });

/**
 * Une **méthode de connexion** citée, réduite à ce qui la reconnaît : la
 * stratégie du fournisseur et la base d'utilisateurs visée. Jamais
 * l'identifiant de la personne chez lui — c'est une coordonnée d'authentification.
 */
const loginMethod = {
  provider: z.string(),
  /** Absente sur les connexions sociales qui n'en déclarent pas. */
  connection: z.string().nullable(),
};

/** Une adresse, réduite à ce qui la reconnaît sans ses coordonnées. */
const place = { ville: z.string(), codePostal: z.string() };

/** Qui a agi sur le RIB ou le mandat : un agent, ou le client lui-même. */
const actorChannel = () => z.enum(["staff", "customer"]);

/** Un RIB se reconnaît à ses quatre derniers caractères et son titulaire — jamais l'IBAN. */
const bankAccountTrace = () => payload({ last4: z.string(), holder: z.string() });

/**
 * Le geste fait sur une procédure de livraison — pas ce qui a été écrit. Un
 * changement de photo a son geste depuis le 2026-10-06 (il s'écrivait
 * `step_revised`).
 */
const procedureAction = () =>
  z.enum([
    "step_added",
    "step_revised",
    "step_photo_replaced",
    "step_photo_removed",
    "step_removed",
    "reordered",
  ]);

/**
 * Une adresse de livraison **citée** : son id, sa ville et son code postal —
 * comme le staff la journalise (décision de Hugo du 2026-09-19, `a151ccee`,
 * `address-place.ts`). Jamais son libellé : c'est un texte libre, saisi par
 * le client, et rien ne garantit qu'il ne porte pas une coordonnée (un nom de
 * personne, un étage, un digicode). Ni le numéro ni la rue.
 */
const deliveryAddress = () =>
  z.strictObject({ id: ref("delivery_address"), ville: z.string(), codePostal: z.string() });

/**
 * Un geste sur une adresse de livraison, citée par son lieu ; l'id seul avant
 * le lot B. La ville et le code postal que les formes d'avant portaient à plat
 * (`...place`) sont désormais DANS l'adresse citée : une seule place pour eux.
 */
function addressCited(before: z.ZodRawShape) {
  return fact(payload({ subjectLabel: subjectLabel(), address: deliveryAddress() }), [
    payload({ addressId: ref("delivery_address"), ...before }),
  ]);
}

/** Un geste sur un contact, cité nommé quand il a un nom ; l'id seul avant le lot B. */
function contactCited<S extends z.ZodRawShape>(rest: S) {
  return fact(
    payload({ subjectLabel: subjectLabel(), contact: person("company_contact"), ...rest }),
    [payload({ contactId: ref("company_contact"), ...rest })],
  );
}

/**
 * Un geste sur un contact qui porte son rôle. Le rôle est un `CompanyMemberRole`
 * depuis le lot D (2026-09-19) ; il était typé `z.string()` avant, et les deux
 * formes d'alors restent lisibles en `history`. Les écrivains n'ont jamais
 * passé qu'un rôle du domaine (`AssignableRole`, `ContactAdded*Event`, vérifié
 * le 2026-09-19) — l'histoire n'est gardée que parce que le schéma, lui,
 * admettait plus.
 */
function contactWithRole() {
  const loose = contactCited({ role: z.string() });
  return fact(contactCited({ role: companyMemberRoleSchema }).payload, [
    loose.payload,
    ...loose.history,
  ]);
}

/**
 * Les champs d'identité qu'une société édite elle-même
 * (`update-company-identity.handler.ts`, `IDENTITY_FIELDS`, vérifié le
 * 2026-09-19).
 */
const companyIdentityField = () =>
  z.enum(["enseigne", "vatNumber", "raisonSociale", "formeJuridique", "siret", "siren"]);

/** Les champs d'un profil (`UserProfile.changedFieldsSince`, vérifié le 2026-09-19). */
const profileField = () => z.enum(["firstName", "lastName", "email", "phone"]);

/** Le geste fait sur le carnet de notes d'un client — jamais son contenu. */
const clientNoteAction = () =>
  z.enum(["note_added", "note_revised", "note_removed", "notes_reordered"]);

/** Une échéance dérogée : sautée, ou livrée avec d'autres lignes. */
const occurrenceOverride = () =>
  payload({
    skipped: z.boolean(),
    lines: z.array(payload({ sku: z.string(), quantity: count() })),
  });

export const ACCOUNTS_AND_CARTS_FACTS = {
  /**
   * Le client s'est déclaré — `via` dit par qui : lui-même, ou le staff.
   * `owner` : le détenteur, `null` quand le staff ouvre sans lui.
   */
  "company.declared": fact(
    payload({
      subjectLabel: subjectLabel(),
      via: z.enum(["self", "staff"]),
      owner: person("user").nullable(),
    }),
    [payload({ via: z.enum(["self", "staff"]), ownerUserId: ref("user").nullable() })],
  ),
  "company.step_reached": labelled({ step: z.enum(["vat", "kbis", "billing", "delivery"]) }),
  /**
   * `mode` : le clic « Activer » (`manual`), ou un site porté par son principal
   * actif (`carried`), activé au geste de l'équipe qui l'a rendu possible ;
   * `carriedBy` nomme alors ce principal. Absent : un fait écrit avant que la
   * forme s'écrive, donc `manual`.
   */
  "company.activated": labelled({
    activatedAt: instant(),
    mode: z.enum(["manual", "carried"]).optional(),
    carriedBy: named("company").optional(),
  }),
  /**
   * `issuedOn` : la date de délivrance lue en tête de l'extrait (`AAAA-MM-JJ`) ;
   * absente des faits écrits avant qu'elle se saisisse.
   */
  "company.kbis_certified": labelled({ at: instant(), issuedOn: day().optional() }),
  /** `suspended` : le compte, actif, a été coupé par le retrait. */
  "company.kbis_revoked": labelled({ at: instant(), suspended: z.boolean() }),
  "company.kbis_uploaded": labelled({ fileName: z.string() }),
  /**
   * Renommé `company.kbis_uploaded` le 2026-09-19 (`d62134a8`) sans migration :
   * les lignes d'avant gardent ce nom.
   */
  "company.kbis_uploaded_by_staff": retired(payload({ fileName: z.string() })),
  /**
   * Un agent relève la fiche Chorus Pro d'un organisme public.
   * `commitmentTiming` absent : un relevé écrit avant que le mode existe, donc
   * `at_order`.
   */
  "company.chorus_routing_recorded": labelled({
    commitmentRequired: z.boolean(),
    serviceCodeRequired: z.boolean(),
    defaultServiceCode: z.string(),
    commitmentTiming: z.enum(COMMITMENT_TIMINGS).optional(),
    checkedOn: day(),
  }),
  /**
   * Un agent pose la fiche du service Chorus d'une société qui commande.
   * `commitmentNumber` vide et `commitmentEndsOn` nul : aucun engagement en cours.
   */
  "company.chorus_service_recorded": labelled({
    payerCompanyId: z.string(),
    serviceCode: z.string(),
    commitmentNumber: z.string(),
    commitmentEndsOn: day().nullable(),
  }),
  /**
   * L'équipe règle « Ce client donne une référence de commande » (plan
   * `reference-de-commande-du-client.md`, § 1) : la valeur propre de la
   * société (`own`), « concerne aussi ses sites » (`sitesInherit`), et les
   * dérogations de ses sites qui changent, chacun sous son nom du moment —
   * `null` : la dérogation est retirée, le site suit son principal. Le sujet
   * est la société réglée.
   */
  "company.external_order_number_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      // `null` : un site revenu à l'héritage de son principal par sa fiche.
      own: z.boolean().nullable(),
      sitesInherit: z.boolean(),
      siteOverrides: z.array(
        z.strictObject({ company: named("company"), enabled: z.boolean().nullable() }),
      ),
    }),
  ),
  /**
   * L'équipe ouvre ou ferme « Ce client peut demander une facture à part »
   * (`plan-facturer-une-commande-a-part.md`, § 4.5). Le sujet est la société
   * réglée.
   */
  "company.separate_invoice_choice_set": fact(
    payload({ subjectLabel: subjectLabel(), enabled: z.boolean() }),
  ),
  "company.identity_corrected": labelled({
    raisonSociale: z.string(),
    formeJuridique: z.string(),
    siret: z.string(),
    siren: z.string(),
  }),
  /**
   * Les champs, jamais leurs valeurs. Resserrés en énumération au lot D
   * (2026-09-19) : les formes où `fields` était une chaîne libre restent en
   * `history` — l'équipe y a figé des LIBELLÉS avant le 2026-09-18.
   */
  "company.identity_edited": fact(
    payload({ subjectLabel: subjectLabel(), fields: z.array(companyIdentityField()) }),
    [
      payload({ subjectLabel: subjectLabel(), fields: z.array(z.string()) }),
      payload({ fields: z.array(z.string()) }),
    ],
  ),
  "company.payment_terms_granted": labelled({ terms: z.array(deferredTermSchema) }),
  "company.payment_term_requested": labelled({
    before: deferredTermSchema.nullable(),
    after: deferredTermSchema.nullable(),
  }),
  /**
   * Le motif est porté quand l'équipe en a donné un (« Doublon »…) : c'est lui
   * qu'on relit pour savoir pourquoi un compte a quitté la liste.
   */
  "company.status_changed": labelled({
    action: z.enum(["suspend", "reactivate", "terminate"]),
    reason: z.string().min(1).optional(),
  }),
  /**
   * La comptabilité suspend le prélèvement mensuel (crédit conservé). L'auteur
   * est sur la ligne, pas dans la charge. Né le 2026-09-25 : aucune forme d'avant.
   */
  "company.direct_debit_blocked": fact(
    payload({ subjectLabel: subjectLabel(), reason: z.string().min(1) }),
  ),
  "company.direct_debit_unblocked": fact(payload({ subjectLabel: subjectLabel() })),
  /**
   * L'équipe marque la société comme un de nos restaurants (« maison ») :
   * ses commandes passées ensuite ne seront plus facturées. L'auteur est sur
   * la ligne, pas dans la charge.
   */
  "company.in_house_declared": fact(payload({ subjectLabel: subjectLabel() })),
  /** L'équipe retire la nature « maison » : les commandes suivantes sont de nouveau facturées. */
  "company.in_house_withdrawn": fact(payload({ subjectLabel: subjectLabel() })),
  /**
   * L'équipe supprime un compte qui n'a jamais commandé (« Supprimer le
   * compte ») : un archivage, rien n'est effacé. Le motif est obligatoire.
   * L'auteur est sur la ligne, pas dans la charge.
   */
  "company.archived": fact(payload({ subjectLabel: subjectLabel(), reason: z.string().min(1) })),
  /** L'équipe rend un compte supprimé : il revient dans les listes, son statut n'a pas bougé. */
  "company.unarchived": fact(payload({ subjectLabel: subjectLabel() })),
  /**
   * Un membre de l'équipe a noté un échange avec la société (suivi commercial,
   * § 3.2 ter) : le mode, le jour de l'échange (pas celui de la saisie, qui est
   * l'instant de la ligne), et une note courte quand il en a laissé une.
   */
  "company.contacted": fact(
    payload({
      subjectLabel: subjectLabel(),
      mode: companyContactModeSchema,
      date: day(),
      note: z.string().min(1).optional(),
    }),
  ),
  /**
   * Un contact noté par erreur est annulé : il ne compte plus nulle part. Le
   * fait d'origine reste au journal ; `notedContactId` le désigne.
   */
  "company.contact_withdrawn": fact(
    payload({
      subjectLabel: subjectLabel(),
      notedContactId: z.string().min(1),
      mode: companyContactModeSchema,
      date: day(),
    }),
  ),
  /**
   * Le commercial qui suit la fiche change (suivi commercial, § 3.1) : avant
   * et après, chacun cité sous son nom du moment, `null` quand personne ne la
   * suivait ou ne la suit plus. Celui qui décide est l'acteur de la ligne.
   */
  "company.follower_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      before: person("staff_user").nullable(),
      after: person("staff_user").nullable(),
    }),
  ),
  /**
   * LES SOUS-COMPTES (plan `documentation/comptes-client/sous-comptes.md`, lot S1,
   * 2026-10-05). Le sujet est toujours le SOUS-COMPTE ; le principal est cité
   * nommé, sous son nom du moment. Nés ce jour-là : aucune forme d'avant.
   *
   * `via` dit comment le lien est né : à la création du sous-compte, ou par le
   * rattachement d'un client existant.
   */
  "company.parent_attached": fact(
    payload({
      subjectLabel: subjectLabel(),
      parent: named("company"),
      via: z.enum(["created", "attached"]),
    }),
  ),
  /** Détaché : les périodes de suivi en cours sont closes du même geste. */
  "company.parent_detached": fact(
    payload({
      subjectLabel: subjectLabel(),
      parent: named("company"),
      closedAspects: z.array(companyFollowAspectSchema),
    }),
  ),
  /** Un aspect du principal est suivi à partir de `since`. */
  "company.parent_followed": fact(
    payload({
      subjectLabel: subjectLabel(),
      parent: named("company"),
      aspect: companyFollowAspectSchema,
      since: instant(),
    }),
  ),
  /** Le suivi d'un aspect cesse à `until` : le sous-compte reprend ses valeurs propres. */
  "company.parent_unfollowed": fact(
    payload({
      subjectLabel: subjectLabel(),
      parent: named("company"),
      aspect: companyFollowAspectSchema,
      until: instant(),
    }),
  ),
  /**
   * La forme de prélèvement d'un site qui suit `billing`, à partir de `since`
   * (sous-comptes §2.1 ter, lot S4, 2026-10-05). Décision datée : le lot
   * lit celle en vigueur à la clôture. Né ce jour-là : aucune forme d'avant.
   */
  "company.collection_form_set": fact(
    payload({ subjectLabel: subjectLabel(), form: z.enum(COLLECTION_FORMS), since: instant() }),
  ),
  /**
   * La carte d'un sous-compte est posée, entière — par le staff ou par le
   * principal (`carte-des-sites.md`, § 4). Le sujet est le SOUS-COMPTE ;
   * la charge dit le mode et compte les entrées, le détail est sur la fiche.
   */
  "company.sub_account_menu_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      mode: z.enum(SUB_ACCOUNT_MENU_MODES),
      offMenu: z.enum(SUB_ACCOUNT_OFF_MENU_DISPLAYS),
      included: count(),
      excluded: count(),
    }),
  ),
  /**
   * La carte commune des sites d'un principal est posée, entière — par le
   * staff ou par le principal (`carte-des-sites.md`, § 6). Le sujet est le
   * PRINCIPAL ; la charge a la forme de `company.sub_account_menu_set`.
   */
  "company.principal_sites_menu_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      mode: z.enum(SUB_ACCOUNT_MENU_MODES),
      offMenu: z.enum(SUB_ACCOUNT_OFF_MENU_DISPLAYS),
      included: count(),
      excluded: count(),
    }),
  ),
  /**
   * Un site suit la carte commune de son principal (`follows_common`) ou
   * reprend sa carte propre (`own`) — § 6.1. Le sujet est le SITE.
   */
  "company.sub_account_menu_state_set": fact(
    payload({ subjectLabel: subjectLabel(), state: z.enum(SITE_MENU_STATES) }),
  ),
  /** La case « Compte de groupe, sans livraison » (§4), cochée ou décochée. */
  "company.group_without_delivery_set": fact(
    payload({ subjectLabel: subjectLabel(), enabled: z.boolean() }),
  ),
  "company.billing_address_saved": labelled(place),
  "company.delivery_address_added": addressCited(place),
  "company.delivery_address_updated": addressCited(place),
  "company.delivery_address_removed": addressCited({}),
  "company.default_delivery_set": addressCited({}),
  /**
   * « Dépôt autorisé » réglé sur une adresse de livraison
   * (`documentation/livraisons/livreur/a-la-porte.md`, AP-D5) — par le client
   * sur son carnet, ou par le staff sur sa route à part. Né le 2026-10-01 :
   * aucune forme d'avant.
   */
  "company.delivery_deposit_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      address: deliveryAddress(),
      depositAllowed: z.boolean(),
    }),
  ),
  /**
   * La décision réglée d'avance sur un problème à la porte, redéfinie — ou
   * rendue au réglage global (`rule: null`) — sur une adresse de livraison,
   * par le commercial (`a-la-porte.md`, B3 bis, LB-Q6). Né le
   * 2026-10-01 : aucune forme d'avant.
   */
  "company.delivery_doorstep_rule_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      address: deliveryAddress(),
      rule: z.enum(DOORSTEP_RULES).nullable(),
    }),
  ),
  /**
   * La récupération de contenant d'une adresse — heure fixe, créneau ou
   * échéance —, posée, changée ou retirée (`crate: null`) par le commercial.
   * Une consigne affichée seulement.
   * Né le 2026-12-06 : aucune forme d'avant.
   */
  "company.delivery_crate_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      address: deliveryAddress(),
      crate: z
        .object({
          mode: z.enum(CRATE_PICKUP_MODES),
          pickupTime: z.string(),
          pickupEnd: z.string().nullable(),
          pickupDay: z.enum(CRATE_PICKUP_DAYS),
        })
        .nullable(),
    }),
  ),
  /**
   * Le bureau a APPLIQUÉ une correction suggérée par les livraisons
   * (`gps-y-aller-et-position.md`, §6) : la porte (`door`, le point GPS de
   * l'adresse) ou le stationnement (`parking`). La charge dit lequel, jamais
   * les coordonnées — un fait cite une adresse par son lieu, pas par un point.
   * Né le 2026-10-06 : aucune forme d'avant.
   */
  "company.delivery_address_point_corrected": fact(
    payload({
      subjectLabel: subjectLabel(),
      address: deliveryAddress(),
      point: z.enum(ADDRESS_POINT_KINDS),
    }),
  ),
  /** La société est le sujet : la forme d'avant la répétait en `companyId`. */
  "company.delivery_procedure_edited": fact(
    payload({
      subjectLabel: subjectLabel(),
      address: deliveryAddress(),
      action: procedureAction(),
    }),
    [
      payload({
        companyId: ref("company"),
        addressId: ref("delivery_address"),
        action: procedureAction(),
      }),
    ],
  ),
  /**
   * Renommé `company.delivery_procedure_edited` le 2026-09-19 (`d62134a8`) sans
   * migration : les lignes d'avant gardent ce nom.
   */
  "company.delivery_procedure_edited_by_staff": retired(
    payload({
      companyId: ref("company"),
      addressId: ref("delivery_address"),
      action: procedureAction(),
    }),
  ),
  /**
   * Le point de retrait cité avec son nom du moment, sous `pickupAddress`,
   * depuis le 2026-10-30 (décision de Hugo, §7 du plan des phrases) : la ligne
   * dit où, et plus « au laboratoire » qu'elle ne savait pas. L'id seul pour
   * un point que l'annuaire ne connaissait plus. Les lignes d'avant gardent
   * `pickupAddressId`, un identifiant nu.
   */
  "company.fulfillment_preference_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      method: fulfillmentMethodSchema.nullable(),
      pickupAddress: namedOrBare("pickup_address").nullable(),
      deliveryAddress: deliveryAddress().nullable(),
      signatureRequired: z.boolean(),
    }),
    [
      payload({
        subjectLabel: subjectLabel(),
        method: fulfillmentMethodSchema.nullable(),
        pickupAddressId: ref("pickup_address").nullable(),
        deliveryAddress: deliveryAddress().nullable(),
        signatureRequired: z.boolean(),
      }),
      payload({
        method: fulfillmentMethodSchema.nullable(),
        pickupAddressId: ref("pickup_address").nullable(),
        deliveryAddressId: ref("delivery_address").nullable(),
        signatureRequired: z.boolean(),
      }),
    ],
  ),
  "company.contact_added": contactWithRole(),
  "company.contact_updated": contactWithRole(),
  /** Le retrait ne relit pas la fiche qu'il efface : le contact y est cité par son seul id. */
  "company.contact_removed": contactCited({}),
  "company.primary_contact_changed": labelled({}),
  /** Le rôle resserré au lot D (2026-09-19) : les formes à chaîne libre restent en `history`. */
  "company.access_opened": fact(
    payload({
      subjectLabel: subjectLabel(),
      person: person("user"),
      role: companyMemberRoleSchema,
    }),
    [
      payload({ subjectLabel: subjectLabel(), person: person("user"), role: z.string() }),
      payload({ userId: ref("user"), role: z.string() }),
    ],
  ),
  /**
   * La détention passe d'un compte à un autre ; l'ancien détenteur reste
   * gestionnaire. Ni l'une ni l'autre adresse : les personnes par leur id.
   */
  "company.ownership_transferred": fact(
    payload({ subjectLabel: subjectLabel(), from: person("user"), to: person("user") }),
  ),
  "company.bank_account_changed": labelled({
    bankAccountId: ref("company_bank_account"),
    /** `null` sur un premier dépôt. */
    before: bankAccountTrace().nullable(),
    after: bankAccountTrace(),
    via: actorChannel(),
  }),
  /**
   * La société est le sujet : la forme d'avant la répétait en `companyId`.
   * ⚠️ `noteId` reste un identifiant nu : le nom d'une note est son titre, et
   * aucun contenu de note n'entre au journal (plan des notes photo, D6).
   */
  "company.client_note_edited_by_staff": fact(
    payload({
      subjectLabel: subjectLabel(),
      /** Absente pour un réordonnancement : il touche toutes les notes. */
      noteId: ref("client_note").optional(),
      action: clientNoteAction(),
    }),
    [
      payload({
        companyId: ref("company"),
        noteId: ref("client_note").optional(),
        action: clientNoteAction(),
      }),
    ],
  ),

  /**
   * Une personne s'est inscrite. `subjectLabel` : son nom si l'inscription le
   * porte — ce qui n'arrive pas aujourd'hui, la fiche naît de la seule
   * identité du jeton —, sinon absent. **Jamais son e-mail** : il en est sorti
   * le 2026-09-19 (lot B), et la file des prospects le lit désormais dans la
   * table des personnes (`CustomerEmailReader`). Les lignes d'avant le portent
   * encore : leur forme est dans l'histoire, et la file s'en sert en dernier
   * recours pour une personne que la table ne connaît plus.
   */
  "user.registered": fact(payload({ subjectLabel: subjectLabel().optional() }), [
    payload({ email: z.string() }),
  ]),
  /**
   * Les champs modifiés, jamais leurs valeurs. `subjectLabel` : le nom de la
   * personne APRÈS le geste, absent si son profil n'en porte pas.
   */
  "user.profile_updated": fact(
    payload({ subjectLabel: subjectLabel().optional(), fields: z.array(profileField()) }),
    [
      payload({ subjectLabel: subjectLabel().optional(), fields: z.array(z.string()) }),
      payload({ fields: z.array(z.string()) }),
    ],
  ),
  /** `subjectLabel` absent si le profil de la personne ne porte pas de nom. */
  "user.password_link_issued": fact(payload({ subjectLabel: subjectLabel().optional() }), [
    empty(),
  ]),
  /**
   * **La personne a demandé elle-même à changer son mot de passe**, depuis son
   * profil — et un lien est parti à l'adresse de son compte.
   *
   * 🔴 Un fait à part, et pas `user.password_link_issued` réutilisé : celui-ci
   * dit qu'un agent a fabriqué un lien « à lui remettre en personne ». Ici
   * personne ne remet rien, et l'acteur est le sujet lui-même. Deux gestes
   * différents sous un même nom rendraient la question « qui a donné de quoi
   * ouvrir ce compte » sans réponse — c'est précisément à elle que le journal
   * sert.
   *
   * ⚠️ Il nomme la **demande**, pas l'arrivée du message : un e-mail accepté
   * par le fournisseur n'est pas un e-mail lu (CLAUDE.md §0).
   */
  "user.password_reset_requested": fact(payload({ subjectLabel: subjectLabel().optional() })),

  /**
   * Une méthode de connexion de plus ouvre le même compte — Google, demain
   * Facebook (`le-profil-et-l-ouverture-de-compte-pro.md`, « Les méthodes de connexion »).
   *
   * 🔴 **Pas le `sub`.** L'identifiant de la personne chez le fournisseur est
   * exactement ce que six déploiements ont sorti du journal
   * (`architecture-journalisation.md` §12) : le remettre ici pour une
   * commodité de lecture rouvrirait la dette en un plan. Il n'en faut pas —
   * un compte n'a qu'une identité par fournisseur chez nous, donc `provider`
   * désigne la méthode sans ambiguïté.
   */
  "user.identity_linked": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      ...loginMethod,
      /** Par où le rattachement a été demandé. Un seul chemin aujourd'hui. */
      linkedVia: z.literal("profile"),
    }),
  ),
  /**
   * **La première entrée d'un invité, par un autre moyen que celui de son
   * invitation** (2026-10-09, connexion par code e-mail). Le compte provisionné
   * par le staff portait l'identité à mot de passe créée à l'invitation ; la
   * personne est entrée par code, avec la même adresse prouvée, et le compte a
   * été rattaché à ce nouveau moyen au lieu d'être doublé.
   *
   * 🔴 **Pas le `sub`**, ni l'ancien ni le nouveau — même règle que
   * `user.identity_linked` : `provider` nomme le moyen sans ambiguïté.
   */
  "user.login_method_switched_at_first_entry": fact(
    payload({ subjectLabel: subjectLabel().optional(), ...loginMethod }),
  ),
  /**
   * **Une entrée refusée sur une invitation expirée** (2026-10-10,
   * `architecture-compte-client-cycle-de-vie.md` §8.1 bis). Une personne
   * invitée s'est connectée — par code, par Google ou par son lien — alors
   * qu'aucun de ses rattachements n'avait d'invitation vivante. Elle reste
   * `invited`, et aucune société ne s'ouvre.
   *
   * 🔴 **Pas le `sub`**, ni d'adresse : la personne est nommée par son nom,
   * omis si son profil n'en porte pas.
   */
  "user.entry_refused_invitation_expired": fact(
    payload({ subjectLabel: subjectLabel().optional() }),
  ),
  /**
   * Une méthode de connexion a été détachée. Seule une identité **secondaire**
   * peut l'être : la principale porte le compte et ne se délie jamais.
   */
  "user.identity_revoked": fact(
    payload({ subjectLabel: subjectLabel().optional(), ...loginMethod }),
  ),

  /**
   * Le sujet est la PERSONNE qui ouvre le panier. `subjectLabel` : son nom,
   * absent si sa fiche n'en porte pas — jamais son adresse.
   */
  "subscription.created": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      subscriptionId: ref("subscription"),
      recurrence: recurrenceSchema,
    }),
    [payload({ subscriptionId: ref("subscription"), recurrence: recurrenceSchema })],
  ),
  /** ⚠️ Sans `subjectLabel` : un panier récurrent n'a pas de nom. */
  "subscription.status_changed": fact(
    payload({ before: subscriptionStatusSchema, after: subscriptionStatusSchema }),
  ),
  "subscription.occurrence_overridden": fact(
    payload({
      date: day(),
      before: occurrenceOverride().nullable(),
      after: occurrenceOverride(),
    }),
  ),
  /**
   * Ce que le panier décidait, sans coordonnée ni texte libre. Le point de
   * retrait y est cité avec son nom du moment depuis le 2026-10-30 (§7 du plan
   * des phrases) ; les lignes d'avant gardent `pickupAddressId`, nu.
   */
  "subscription.deleted": fact(
    payload({
      recurrence: recurrenceSchema,
      status: subscriptionStatusSchema,
      startDate: day(),
      endDate: day().nullable(),
      fulfillmentMethod: fulfillmentMethodSchema,
      pickupAddress: namedOrBare("pickup_address").nullable(),
      lines: z.array(payload({ sku: z.string(), quantity: count() })),
    }),
    [
      payload({
        recurrence: recurrenceSchema,
        status: subscriptionStatusSchema,
        startDate: day(),
        endDate: day().nullable(),
        fulfillmentMethod: fulfillmentMethodSchema,
        pickupAddressId: ref("pickup_address").nullable(),
        lines: z.array(payload({ sku: z.string(), quantity: count() })),
      }),
    ],
  ),

  /**
   * Le sujet est la société, à défaut la personne. `subjectLabel` : le nom de
   * la société, ou celui de la personne — absent si elle n'en porte pas.
   */
  "support.requested": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      supportRequestId: ref("support_request"),
      channel: supportChannelSchema,
    }),
    [
      payload({
        subjectLabel: subjectLabel().optional(),
        supportRequestId: ref("support_request"),
        channel: z.string(),
      }),
      payload({ supportRequestId: ref("support_request"), channel: z.string() }),
    ],
  ),
  "support.handled": fact(
    payload({ subjectLabel: subjectLabel().optional(), supportRequestId: ref("support_request") }),
    [payload({ supportRequestId: ref("support_request") })],
  ),
  /**
   * **Une demande client traitée** (`demandes-clients.md`, 2026-10-09).
   * Le sujet est la demande ; `subjectLabel` est le libellé français de son
   * MOTIF et `kind` son formulaire, jamais l'auteur : la demande s'anonymise
   * à douze mois, et un nom recopié au journal y survivrait.
   */
  "customer_request.handled": fact(
    payload({
      subjectLabel: subjectLabel(),
      kind: z.enum(["contact", "order_problem", "order_change"]),
    }),
  ),

  /** Le sujet est la clé de la fonctionnalité ; son libellé, celui du catalogue fermé. */
  "feature_access.override_set": labelled({
    value: z.string(),
    previousValue: z.string().nullable(),
  }),
  "feature_access.override_cleared": labelled({ previousValue: z.string() }),
  /**
   * 🔴 Porte encore l'adresse exemptée en clair, contre la règle « jamais de
   * coordonnées au journal » : l'exemption retirée est SUPPRIMÉE de sa table,
   * et le journal est alors la seule mémoire de l'adresse qu'elle ouvrait.
   * Mis de côté par Hugo le 2026-09-19 (`8bef9b98`) :
   * `documentation/droits-et-permissions/todo-derogations-d-acces.md`.
   */
  "feature_access.exemption_added": labelled({
    exemptionId: ref("feature_exemption"),
    email: z.string(),
  }),
  "feature_access.exemption_removed": labelled({
    exemptionId: ref("feature_exemption"),
    email: z.string(),
  }),
  /**
   * Une société exemptée d'une clé, ou retirée de la liste. La société est
   * nommée du nom figé à l'ajout : la ligne retirée est SUPPRIMÉE, et le
   * journal est alors la seule mémoire de qui l'avait ouverte.
   */
  "feature_access.company_exemption_added": fact(
    payload({ subjectLabel: subjectLabel(), company: named("company") }),
  ),
  "feature_access.company_exemption_removed": fact(
    payload({ subjectLabel: subjectLabel(), company: named("company") }),
  ),
} as const satisfies JournalFactFamily;
