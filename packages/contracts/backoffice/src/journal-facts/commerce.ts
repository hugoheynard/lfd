import { z } from "zod";

import { appointmentChannelSchema } from "@lfd/contracts";
import {
  cents,
  count,
  fact,
  instant,
  millicents,
  payload,
  ref,
  retired,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";
import { COMMERCE_BUNDLE_FACTS } from "./commerce-bundles.js";
import { COMMERCE_GIFT_OFFER_FACTS } from "./commerce-gift-offers.js";
import { COMMERCE_MADE_TO_ORDER_FACTS } from "./commerce-made-to-order.js";
import { COMMERCE_OPERATION_FACTS } from "./commerce-operations.js";
import { COMMERCE_SUGGESTION_FACTS } from "./commerce-suggestions.js";

/**
 * **Le commerce et le catalogue B2B** — ce qu'on vend aux pros (prix négocié,
 * vitrine, arrivée validée du référentiel), et le travail commercial (leads,
 * rendez-vous, recommandations du cockpit). Les faits commerciaux sont écrits
 * en best-effort par la croissance ; ceux du catalogue par `publishTraced`.
 *
 * Lot B du plan des phrases (2026-09-19) : un fait porte le nom de son sujet
 * au moment du fait (`subjectLabel`, D6) — le nom de l'article, l'enseigne
 * d'un prospect. Les formes d'avant restent dans `history`.
 */

/**
 * Ajoute le nom du sujet à une charge, et garde la forme d'avant en historique :
 * la plupart des charges de la famille ont changé de cette seule façon.
 */
function labelled<S extends z.ZodRawShape>(shape: S) {
  return fact(payload({ subjectLabel: subjectLabel(), ...shape }), [payload(shape)]);
}

/**
 * Comme {@link labelled}, pour un type qui ne s'écrit plus : ses deux formes
 * restent lisibles.
 */
function retiredLabelled<S extends z.ZodRawShape>(shape: S) {
  return retired(payload({ subjectLabel: subjectLabel(), ...shape }), [payload(shape)]);
}

/** Un prix B2B unitaire, en millicentimes. */
const price = () => payload({ priceMillicents: millicents() });
/** L'étiquette publique — en CENTIMES TTC, l'unité d'un prix qu'un humain pose. */
const publicPrice = () => payload({ ttcCents: cents() });

/** L'article dont on parle — le sujet est son SKU, la charge le répète. */
const skuOnly = () => payload({ sku: z.string() });

const LEAD_STATUSES = ["contacted", "qualified", "negotiating", "converted", "lost"] as const;
const PLAYS = ["lock_in", "rescue", "upgrade", "win_back", "nurture"] as const;

export const COMMERCE_FACTS = {
  /**
   * `subjectLabel` : le nom de l'article, tel que le référentiel l'avait livré.
   *
   * ⚠️ **Les quatre faits de prix décidé sont retirés** (lot D de
   * `plan-catalogue-synchronise-par-audience.md`, 2026-10-15) : la plateforme
   * ne décide plus de prix. Ils restent ici pour que le journal passé se lise.
   */
  "catalog_item.b2b_price_set": retiredLabelled({
    sku: z.string(),
    before: price().nullable(),
    after: price(),
  }),
  "catalog_item.b2b_price_cleared": retiredLabelled({ sku: z.string(), before: price() }),
  /**
   * ⚠️ **En centimes TTC, et c'est une autre charge que sa voisine.** Le prix
   * professionnel est un hors taxe DÉRIVÉ, donc en millicentimes ; celui-ci est
   * l'étiquette qu'un humain a posée. Partager `price()` aurait fait relire
   * 299 comme des millicentimes — « 0,00299 € » sur un croissant à 2,99 €.
   */
  "catalog_item.public_price_set": retiredLabelled({
    sku: z.string(),
    before: publicPrice().nullable(),
    after: publicPrice(),
  }),
  "catalog_item.public_price_cleared": retiredLabelled({ sku: z.string(), before: publicPrice() }),
  /**
   * **Le prix du référentiel retracé** dans l'historique des prix (lot D,
   * `POST admin/catalog/prices/retrace`) : les SKU dont la dernière trace
   * différait. Sans `subjectLabel` : l'historique des prix n'a pas de nom.
   */
  "catalog_price_history.retraced": fact(payload({ skus: z.array(z.string()).min(1) })),
  "catalog_item.hidden": labelled(skuOnly().shape),
  "catalog_item.shown": labelled(skuOnly().shape),
  "catalog_item.hidden_public": labelled(skuOnly().shape),
  "catalog_item.shown_public": labelled(skuOnly().shape),
  // La mise en avant sans audience, retirée le 2026-10-18 : elle valait pour
  // les deux boutiques. Ses faits restent lisibles.
  "catalog_item.featured": retiredLabelled(skuOnly().shape),
  "catalog_item.unfeatured": retiredLabelled(skuOnly().shape),
  // Un fait par audience, comme le masquage (Hugo, 2026-10-18).
  "catalog_item.featured_pro": fact(payload({ subjectLabel: subjectLabel(), sku: z.string() })),
  "catalog_item.unfeatured_pro": fact(payload({ subjectLabel: subjectLabel(), sku: z.string() })),
  "catalog_item.featured_public": fact(payload({ subjectLabel: subjectLabel(), sku: z.string() })),
  "catalog_item.unfeatured_public": fact(
    payload({ subjectLabel: subjectLabel(), sku: z.string() }),
  ),
  // Lot 3 du plan du catalogue synchronisé : l'article arrivé récemment est
  // validé pour la boutique publique. Né avec sa forme labellisée, sans historique.
  "catalog_item.public_review_approved": fact(
    payload({ subjectLabel: subjectLabel(), sku: z.string() }),
  ),
  // Son jumeau côté pro (Hugo, 2026-10-15, option 2).
  "catalog_item.pro_review_approved": fact(
    payload({ subjectLabel: subjectLabel(), sku: z.string() }),
  ),
  /**
   * Une arrivée du référentiel validée, moins ses articles écartés.
   *
   * ⚠️ Sans `subjectLabel`, et ses trois identifiants restent nus : ni une
   * arrivée, ni une révision, ni une version n'ont de nom — ce sont des
   * instantanés datés, que la ligne date déjà (lot B, 2026-09-19).
   */
  /**
   * **La surcharge d'une opération reçue est posée** — l'état ENTIER après le
   * geste (D9 du plan des opérations datées, lot 2, 2026-09-24). Restreindre,
   * jamais étendre : la clôture appliquée est `min(référentiel, surcharge)`, la
   * clientèle l'intersection, calculées à la lecture. `null` = on garde ce que
   * le référentiel a dit. Le sujet est l'opération, par sa clé ; `subjectLabel`
   * son nom français du moment.
   */
  "catalog_operation.override_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      isHidden: z.boolean(),
      orderUntil: instant().nullable(),
      audience: z.enum(["pro", "public", "both"]).nullable(),
      hiddenSkus: z.array(z.string()),
    }),
  ),
  // Les opérations tenues AU COMMERCE (plan de l'opération au commerce, O6,
  // lot 1, 2026-10-15) — rangées dans leur fichier, comptées dans la famille.
  ...COMMERCE_OPERATION_FACTS,
  // Les suggestions décidées par le staff (plan des suggestions du staff,
  // RS1, 2026-10-18) — rangées dans leur fichier, comptées dans la famille.
  ...COMMERCE_SUGGESTION_FACTS,
  // Les formules (plan des formules, F2a, 2026-10-19) — même rangement.
  ...COMMERCE_BUNDLE_FACTS,
  // Les offres cadeau (plan des cadeaux de commande) — même rangement.
  ...COMMERCE_GIFT_OFFER_FACTS,
  // Les articles sur mesure et leur réservation (plan des articles sur mesure,
  // L1a, 2026-10-30) — même rangement.
  ...COMMERCE_MADE_TO_ORDER_FACTS,
  "catalog_delivery.accepted": fact(
    payload({
      deliveryId: ref("catalog_delivery"),
      revisionId: ref("catalog_revision"),
      versionId: ref("catalog_version"),
      excludedSkus: z.array(z.string()),
    }),
  ),

  /**
   * **La vitrine enregistrée** (`boutique-rayon-layout.md`, D6). Enregistrer
   * publie tout de suite : ce fait est la SEULE trace de qui a vidé un rayon.
   *
   * `subjectLabel` : « Vitrine » — il n'y en a qu'une. Les objets sont cités
   * par leur identifiant : ils n'ont pas de nom, seulement une forme et une
   * place. `shelves` : les rayons dont la page a changé, `all` compris.
   */
  "storefront.saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      revision: count(),
      added: z.array(z.string()),
      moved: z.array(z.string()),
      archived: z.array(z.string()),
      shelves: z.array(z.string()),
    }),
  ),

  /**
   * **Où la boutique montre les allergènes, changé** (Hugo, 2026-10-27,
   * `pim/data-model/05-allergenes-gs1-inco.md`) : `sheet` (fiche ouverte seulement) ou
   * `gallery` (aussi sur les cartes du rayon). Réglage global de la vitrine,
   * tracé à côté de ses enregistrements, sur le même sujet.
   */
  "storefront.allergen_display_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.enum(["sheet", "gallery"]),
      to: z.enum(["sheet", "gallery"]),
    }),
  ),

  /**
   * **Les textes de la boutique publiés** (`plan-textes-de-la-boutique.md`,
   * §3, §10) : UN fait par « Publier », qui porte pour chaque texte la valeur
   * publiée AVANT et APRÈS — de quoi relire, et annuler à la main. `null` =
   * le texte du code (aucun remplacement).
   *
   * `subjectLabel` : « Textes de la boutique » — il n'y a qu'un jeu publié.
   */
  "shop_copy.published": fact(
    payload({
      subjectLabel: subjectLabel(),
      version: count(),
      changes: z.array(
        payload({
          key: z.string().min(1),
          locale: z.enum(["fr", "en", "it"]),
          before: z.string().nullable(),
          after: z.string().nullable(),
        }),
      ),
    }),
  ),

  /**
   * **Les textes des e-mails publiés** (`plan-textes-des-e-mails.md`, C3) : UN
   * fait par « Publier », qui porte pour chaque texte la valeur envoyée AVANT
   * et APRÈS — de quoi relire, et annuler à la main. `null` = le texte du code.
   * Depuis E4, l'ordre des sections de chaque e-mail déplacé aussi.
   *
   * `subjectLabel` : « Textes des e-mails » — il n'y a qu'un jeu publié.
   */
  "mail_copy.published": fact(
    payload({
      subjectLabel: subjectLabel(),
      version: count(),
      changes: z.array(
        payload({
          mail: z.string().min(1),
          path: z.string().min(1),
          locale: z.enum(["fr", "en", "it"]),
          before: z.string().nullable(),
          after: z.string().nullable(),
        }),
      ),
      /**
       * L'ordre des sections de chaque e-mail déplacé (E4, S3) — `null` :
       * l'ordre du code. Absent des faits d'avant E4.
       */
      sectionOrders: z
        .array(
          payload({
            mail: z.string().min(1),
            before: z.array(z.string()).nullable(),
            after: z.array(z.string()).nullable(),
          }),
        )
        .optional(),
    }),
  ),

  /**
   * **Un essai d'e-mail est parti** (`plan-textes-des-e-mails.md`, C6) — à la
   * seule adresse de la personne qui l'a demandé, auteur du fait. `source` :
   * rendu avec les brouillons, ou avec ce qui part aujourd'hui.
   *
   * `subjectLabel` : la clé de l'e-mail au registre (`customer.order-placed`).
   */
  "mail_copy.trial_sent": fact(
    payload({
      subjectLabel: subjectLabel(),
      mail: z.string().min(1),
      locale: z.enum(["fr", "en", "it"]),
      source: z.enum(["draft", "published"]),
    }),
  ),

  /**
   * **Le brouillon de l'arrangement d'un e-mail est enregistré**
   * (`plan-editeur-par-blocs.md`, § 5, S4c). Le document lui-même n'est pas
   * dans la charge : il vit dans `mail.mail_document`, et le fait dit qui l'a
   * écrit, quand, et à quelle révision.
   *
   * `subjectLabel` : la clé de l'e-mail au registre.
   */
  "mail_copy.document_saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      mail: z.string().min(1),
      revision: count(),
    }),
  ),

  /**
   * **L'arrangement d'un e-mail est publié** (S4c) — avec ses phrases, dans
   * la même publication : `publicationVersion` est celle des textes des
   * e-mails (`mail_copy.published` l'accompagne quand une phrase change).
   * `version` désigne la version gardée en ajout seul
   * (`mail.mail_document_version`) ; `previousVersion` : celle qui partait
   * avant, `null` pour le document de départ.
   */
  "mail_copy.document_published": fact(
    payload({
      subjectLabel: subjectLabel(),
      mail: z.string().min(1),
      version: count(),
      previousVersion: count().nullable(),
      publicationVersion: count(),
    }),
  ),

  /**
   * **Un e-mail revient au modèle d'origine** (S4c) : son document publié est
   * retiré (`version`, `null` s'il n'y en avait pas) et son brouillon
   * effacé ; il repart dans l'arrangement de départ. Ses phrases n'ont jamais
   * quitté le dictionnaire.
   */
  "mail_copy.document_retracted": fact(
    payload({
      subjectLabel: subjectLabel(),
      mail: z.string().min(1),
      version: count().nullable(),
      publicationVersion: count(),
    }),
  ),

  /**
   * **Le brouillon de la charte d'un espace d'e-mails est enregistré**
   * (`plan-editeur-par-blocs.md`, § 25, C1). Les réglages ne sont pas dans la
   * charge : ils vivent dans `mail.mail_charter`.
   *
   * `subjectLabel` : le nom de l'espace (« La Folie Douce — équipe »).
   */
  "mail_copy.charter_saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      space: z.string().min(1),
      revision: count(),
    }),
  ),

  /**
   * **La charte d'un espace est publiée** (C1) : elle vaut pour tous les
   * e-mails de l'espace au prochain envoi. `version` désigne la version
   * gardée en ajout seul (`mail.mail_charter_version`) ; `previousVersion` :
   * celle qui servait avant, `null` pour la charte de départ ;
   * `publicationVersion` : la version des textes des e-mails, montée pour
   * que les autres instances voient la charte.
   */
  "mail_copy.charter_published": fact(
    payload({
      subjectLabel: subjectLabel(),
      space: z.string().min(1),
      version: count(),
      previousVersion: count().nullable(),
      publicationVersion: count(),
    }),
  ),

  /**
   * **L'identité d'envoi d'un espace d'e-mails est changée**
   * (`plan-editeur-par-blocs.md`, § 25, C3) : son domaine était vérifié chez
   * Resend et un essai est parti vers l'auteur sous elle. Les adresses ne
   * sont pas dans la charge — elles vivent dans `mail.mail_sender_identity` ;
   * le domaine d'envoi suffit à dire au nom de qui l'espace écrit.
   * `publicationVersion` : la version des textes des e-mails, montée pour que
   * les autres instances voient l'identité.
   *
   * `subjectLabel` : le nom de l'espace (« La Folie Douce — équipe »).
   * `nature` (depuis le 2026-11-09, doc `la-desinscription-et-l-accord.md`,
   * lot U5) : `transactional` ou `marketing` — absente des faits d'avant, qui
   * étaient tous transactionnels.
   */
  "mail_copy.sender_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      space: z.string().min(1),
      nature: z.enum(["transactional", "marketing"]).optional(),
      revision: count(),
      senderName: z.string().min(1),
      fromDomain: z.string().min(1),
      publicationVersion: count(),
    }),
  ),

  /**
   * **L'adresse du destinataire d'un envoi est révélée** dans le suivi des
   * e-mails (`le-suivi-des-e-mails.md`, décision 7, T2). L'acteur est celui
   * de la ligne ; le sujet, la demande d'e-mail (`mail_send`). L'adresse n'est
   * JAMAIS dans la charge : la trace dit « révélé », pas « ce qui a été lu ».
   * Pendant 5 minutes, relire l'adresse ne trace rien de plus.
   *
   * `subjectLabel` : la clé de l'e-mail (`customer.order-ready`), comme les
   * faits du document.
   */
  "mail.recipient_revealed": fact(
    payload({
      subjectLabel: subjectLabel(),
      mail: z.string().min(1),
      space: z.string().min(1),
    }),
  ),

  /**
   * **Les envois d'une adresse sont cherchés** dans le suivi des e-mails
   * (`le-suivi-des-e-mails.md`, décision 8, T2). Le sujet est la recherche
   * (`mail_recipient_search`) ; l'adresse n'est JAMAIS dans la charge — la
   * table n'en garde que l'empreinte. `found` : combien d'envois trouvés.
   */
  "mail.recipient_searched": fact(payload({ found: count() })),

  /**
   * **L'adresse d'une ligne du registre de préférence marketing est
   * révélée** (doc `la-desinscription-et-l-accord.md`, lot C4) : même
   * geste, même plafond que `mail.recipient_revealed`. Le sujet est la ligne
   * (`mail_marketing_preference`) ; l'adresse n'est JAMAIS dans la charge.
   */
  "mail.preference_recipient_revealed": fact(payload({ space: z.string().min(1) })),

  /**
   * **Le staff désinscrit une adresse à la demande du client** (plan
   * `la-desinscription-et-l-accord.md`, règle 8, lot C4) — source `staff`.
   * Le sujet est la ligne du registre ; l'adresse n'est JAMAIS dans la
   * charge. `changed` : faux si la ligne était déjà désinscrite. Il n'existe
   * pas de fait inverse : le staff ne réinscrit jamais.
   */
  /**
   * **Le registre de préférence est cherché par adresse** (plan
   * `la-desinscription-et-l-accord.md`, lot C4) : même geste, même plafond
   * que `mail.recipient_searched`. Le sujet est la recherche
   * (`mail_preference_search`) ; ni l'adresse ni son empreinte ne sont dans
   * la charge. `found` : combien de lignes trouvées.
   */
  "mail.preference_recipient_searched": fact(payload({ found: count() })),

  "mail.marketing_unsubscribed_by_staff": fact(
    payload({ space: z.string().min(1), changed: z.boolean() }),
  ),

  /**
   * Un prospect saisi à la main. L'e-mail en est sorti le 2026-09-19 (lot B) :
   * une coordonnée n'a rien à faire au journal, et le lead la garde sur sa
   * propre ligne. `subjectLabel` : son enseigne — la même que `businessName`.
   */
  "lead.captured": fact(payload({ subjectLabel: subjectLabel(), businessName: z.string() }), [
    payload({ businessName: z.string(), email: z.string() }),
  ]),
  "lead.stage_changed": labelled({ status: z.enum(LEAD_STATUSES) }),
  /**
   * Converti à la main après rendez-vous, ou rapproché à l'inscription du client.
   * ⚠️ `linkedUserId` reste un identifiant nu : à l'inscription, la personne n'a
   * pas d'autre nom que son e-mail (lot B, 2026-09-19).
   */
  "lead.converted": fact(
    z.union([
      payload({ subjectLabel: subjectLabel(), via: z.literal("manual") }),
      payload({
        subjectLabel: subjectLabel(),
        via: z.literal("registration"),
        linkedUserId: ref("user"),
      }),
    ]),
    [
      z.union([
        payload({ via: z.literal("manual") }),
        payload({ via: z.literal("registration"), linkedUserId: ref("user") }),
      ]),
    ],
  ),
  "lead.lost": labelled({}),

  /**
   * Le sujet d'un rendez-vous est la société, à défaut la personne ou le
   * prospect. `subjectLabel` : le nom de la société, sinon le nom que le contact
   * a donné — absent quand ni l'un ni l'autre n'est connu.
   */
  "appointment.requested": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      appointmentId: ref("appointment"),
      startAt: instant(),
      channel: appointmentChannelSchema,
    }),
    [
      payload({
        appointmentId: ref("appointment"),
        startAt: instant(),
        channel: appointmentChannelSchema,
      }),
    ],
  ),
  "appointment.confirmed": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      appointmentId: ref("appointment"),
      startAt: instant(),
      via: z.literal("staff"),
    }),
    [payload({ appointmentId: ref("appointment"), startAt: instant(), via: z.literal("staff") })],
  ),
  /** Annulé par le client (sans motif), ou par le commercial (avec le sien). */
  "appointment.cancelled": fact(
    z.union([
      payload({
        subjectLabel: subjectLabel().optional(),
        appointmentId: ref("appointment"),
        via: z.literal("customer"),
      }),
      payload({
        subjectLabel: subjectLabel().optional(),
        appointmentId: ref("appointment"),
        reason: z.string(),
        via: z.literal("staff"),
      }),
    ]),
    [
      z.union([
        payload({ appointmentId: ref("appointment"), via: z.literal("customer") }),
        payload({ appointmentId: ref("appointment"), reason: z.string(), via: z.literal("staff") }),
      ]),
    ],
  ),
  /**
   * Plus de `reason` depuis le 2026-09-19 (lot B) : la clé recopiait le motif
   * d'ANNULATION du rendez-vous, sans objet pour ce geste — toujours vide.
   */
  "appointment.honored": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      appointmentId: ref("appointment"),
      via: z.literal("staff"),
    }),
    [payload({ appointmentId: ref("appointment"), reason: z.string(), via: z.literal("staff") })],
  ),
  "appointment.no_show": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      appointmentId: ref("appointment"),
      via: z.literal("staff"),
    }),
    [payload({ appointmentId: ref("appointment"), reason: z.string(), via: z.literal("staff") })],
  ),

  /**
   * Une recommandation affichée au staff dans le cockpit — score sur 100. Le
   * prospect est cité par son id (le sujet de la ligne) et, en
   * `subjectLabel`, par son NOM quand il en a un : l'enseigne d'une société ou
   * d'un prospect saisi, le prénom et le nom d'une personne. Jamais le libellé
   * du cockpit tel quel : pour une personne sans nom, c'est son e-mail
   * (`lead-score.ts`), et une coordonnée n'entre pas au journal (lot B,
   * 2026-09-19). La forme d'avant, sans libellé, se lit sous la courante.
   */
  "reco.shown": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      play: z.enum(PLAYS),
      score: z.number().int(),
    }),
  ),
} as const satisfies JournalFactFamily;
