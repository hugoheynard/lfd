import { z } from "zod";

// Import de TYPE uniquement, donc effacé à la compilation : `staff-user.ts`
// importe les valeurs d'ici, et un import de valeur en retour fermerait un
// cycle à l'exécution. Les préférences vivent là-bas parce qu'elles décrivent
// la PERSONNE, pas son périmètre — mais `/admin/me` les rend, d'où le champ.
import type { StaffNavPreferences } from "./staff-user.js";

/**
 * Contrat d'**accès staff** : qui peut quoi dans le back-office.
 *
 * Modèle et justifications : `documentation/droits-et-permissions/architecture-acces-staff.md`.
 * Trois notions et une formule — un **rôle** est un paquet nommé de
 * **permissions**, qu'une **dérogation** par personne ajuste :
 *
 * ```
 * effectif = permissions(rôle) ∪ dérogations.autorise \ dérogations.refuse
 * ```
 *
 * Le catalogue vit ici, dans le code : typé, testé, diffable en revue et
 * versionné avec les écrans qu'il gouverne. Ce sont les **dérogations** qui
 * s'éditent depuis Réglages, pas les rôles.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Les briques
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Les domaines du back-office, calqués sur les surfaces `/admin/*` **réellement
 * montées**. On ne nomme pas une ressource sans routes : ce serait un droit que
 * personne ne peut ni exercer ni tester.
 *
 * ## 🔴 La ressource porte son OUTIL — `<outil>.<domaine>`
 *
 * Et les outils sont **les blocs de `src/`** : `pim`, `b2b`, `staff`, `ops`,
 * puis `production`, `delivery`, `handover`, `media` (relu le 2026-10-07 ; la
 * liste d'origine n'en nommait que quatre ; `lfc_` est un choix à part, voir
 * `lfc_price_limits`). Le
 * préfixe n'est donc pas une convention de nommage, c'est la frontière
 * d'architecture rendue lisible dans la permission — la même qu'on voit en
 * ouvrant `src/`, et la même que `lint:context-boundaries` fait respecter.
 *
 * Elles étaient douze, à plat, et « catalogue » désignait **deux choses** : le
 * référentiel produit et le catalogue vendu de la plateforme. Deux personnes
 * différentes doivent pouvoir toucher l'un sans l'autre — un commercial négocie
 * un prix, il n'édite pas une fiche produit.
 *
 * ⚠️ **Un tiret bas, ni point ni deux-points.** `StaffPermission` s'écrit déjà
 * `${resource}:${action}` : un `:` dans la ressource rendrait un futur
 * `split(":")` ambigu. Un `.` aurait été plus lisible, mais Prisma n'accepte pas
 * de point dans une valeur d'enum — il aurait fallu un `@map`, donc **deux
 * orthographes** (`pim_catalog` côté client, `pim.catalog` côté base) et une
 * couche de traduction entre les deux. Une seule orthographe partout vaut mieux
 * qu'un point.
 *
 * ⚠️ **`tech` a été SUPPRIMÉE.** Elle ne gardait aucune route — zéro
 * `@AdminSurface("tech")` dans le dépôt —, c'est-à-dire exactement le droit que
 * le premier paragraphe s'interdit de nommer.
 */
export const staffResourceSchema = z.enum([
  // ── `pim.` — LE RÉFÉRENTIEL ─────────────────────────────────────────────
  /** Ce que le catalogue **contient** : produits, familles, médias, allergènes, ingrédients. */
  "pim_catalog",
  /**
   * Ce qui **en sort** : la diffusion vers les canaux, la publication, les
   * révisions.
   *
   * Détachée de `pim_catalog`, et c'est la découpe qui compte le plus de
   * toutes. Elles étaient un seul droit : qui pouvait corriger une faute de
   * frappe pouvait **pousser le catalogue chez tous les canaux**. Or éditer et
   * diffuser sont deux décisions — la seconde est irréversible pour le client,
   * la première non.
   */
  "pim_channels",
  /** Où et dans quel contexte on vend : points de vente, contextes de vente. */
  "pim_settings",
  /**
   * La **fiscalité** du référentiel : les régimes de TVA et les règles
   * comptables. Ses décideurs ne sont pas ceux du catalogue — le catalogue
   * décide de ce qui existe, la fiscalité de ce qui est taxé et à quel taux.
   */
  "pim_tax",
  /**
   * **La matrice des allergènes** — la lire et l'exporter (JSON, tableur,
   * PDF), en lecture seule (Hugo, 2026-10-20,
   * `documentation/pim/la-matrice-des-allergenes.md`). Un droit à elle,
   * et pas `pim_catalog` : afficher la matrice au comptoir n'est pas rédiger
   * une fiche. Il s'accorde à l'écran ; la graine ne le donne qu'à
   * l'administrateur.
   */
  "allergen_matrix",

  // ── LE FONDS D'IMAGES ───────────────────────────────────────────────────
  /**
   * **La médiathèque** — déposer, taguer, décrire, retirer du fonds.
   *
   * 🔴 Détachée de `pim_catalog` le 2026-09-23, et pas pour ranger : c'est une
   * séparation de MÉTIER. Celui qui alimente et tague le fonds n'est pas celui
   * qui rédige les fiches, et la bibliothèque n'appartient à aucun
   * référentiel — les fiches en portent, les familles aussi, la vitrine en
   * portera.
   *
   * ⚠️ **Ce détachement RETIRE un accès**, et c'est voulu (Hugo, 2026-09-23) :
   * seuls `admin` et `communication` l'obtiennent. Un commercial qui édite une
   * fiche ne peut donc plus y choisir d'image — illustrer est le travail de la
   * communication. C'est la seule ligne de ce fichier qui referme quelque
   * chose, et elle est délibérée.
   */
  "media_library",

  // ── `b2b.` — LA PLATEFORME MARCHANDE ────────────────────────────────────
  "b2b_companies",
  /**
   * **Les commandes du commerce** — les lister, les lire, leur bon, leur
   * traçabilité tarifaire, le rappel de retrait.
   *
   * 🔴 Elle ouvrait cinq métiers jusqu'au 2026-10-01 : les commandes, le plan
   * du soir, la fiche d'atelier, le colisage et le retrait au comptoir — si
   * bien que coliser emportait le droit de passer une commande. Chaque geste a
   * désormais sa ressource (`documentation/livraisons/droits/droits-par-geste.md`).
   */
  "b2b_orders",
  /**
   * **Passer une commande pour un client pro** — le devis, le brouillon, ce
   * qu'on peut lui vendre et son historique pour composer, puis la passation
   * (`POST /admin/orders`). Sortie de `b2b_orders` le 2026-10-01 (plan
   * `droits-par-geste.md`, 5.1 bis).
   *
   * Une ressource à **une action utile** : `write`. Il n'y a rien à « lire »
   * dans le geste de passer une commande — les routes de lecture qu'il ouvre
   * exigent l'écriture ; lire les commandes reste `b2b_orders:read`.
   */
  "b2b_place_order",
  /**
   * **Offrir une commande** — passer pour un client une commande ramenée à
   * zéro, avec son motif (doc
   * `documentation/commandes/passation/la-commande-offerte.md`, § 2.4).
   * S'ajoute à `b2b_place_order`. Une action utile, `write`. Accordée à
   * l'écran ; aucune migration ne la donne à un rôle.
   */
  "b2b_offer_order",
  /**
   * **Annuler une commande** — `POST /admin/orders/:id/cancel` (doc
   * `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.8, 2026-10-12).
   * Un geste à part, sur le modèle de `b2b_place_order` : voir les commandes
   * n'est pas pouvoir les annuler. Une action utile, `write`. Accordée à
   * l'écran ; aucune migration ne la donne à un rôle.
   */
  "b2b_cancel_order",
  /**
   * **Décider du départ incomplet** — `POST /admin/orders/:id/shortfall-decision`
   * (plan E6 (`documentation/commandes/bon-de-livraison.md`), E6b,
   * 2026-10-25). Laisser partir ce que le colisage a mis au bac et abandonner
   * le reste : le bon de livraison et les montants facturables suivent. Un
   * geste à part, `write` seul ; accordée à l'écran, aucune migration ne la
   * donne à un rôle.
   */
  "b2b_orders_shortfall",
  /**
   * **Le visa des commandes** — `POST /admin/orders/:id/review` et
   * `…/review/withdraw` (`documentation/commandes/back-office/le-visa-des-commandes.md`).
   * Un commercial relit et vise une commande qu'un client pro a passée seul :
   * une trace, rien ne se bloque. La lecture ouvre l'onglet « À vérifier » ;
   * accordée à l'écran, aucune migration ne la donne à un rôle.
   */
  "b2b_order_review",
  /**
   * **Le Comptoir** — ce qu'il faut voir d'un client pour lui vendre, rien de
   * plus : une carte de recherche, et au détail ses adresses, ses acheteurs et
   * s'il règle au compte (`documentation/comptoir/architecture-commande-au-comptoir.md`).
   *
   * Détachée de `b2b_companies` (Hugo, 2026-09-25 : « celui qui manipulera
   * comptoir ne sera pas forcément autorisé à utiliser commercial »). Sans
   * elle, le sélecteur de la commande au comptoir exigeait la lecture de la
   * fiche client ENTIÈRE — crédit, KBIS, contacts, conditions — et l'écran
   * Comptes clients à qui tape l'URL. La passation, elle, reste sous
   * `b2b_orders:write` : c'est le même geste que celui du commercial.
   */
  "b2b_counter",
  /**
   * **Les comptes du comptoir** — ouvrir au comptoir un compte pro incomplet,
   * sans SIRET ni RIB, et y commander au compte
   * (`documentation/comptes-client/plan-comptes-du-comptoir.md`, § 3.4). Un
   * crédit sans facture avant conversion : détaché de `b2b_counter`, qui ne
   * fait que lire. Ajoutée sans être accordée : elle s'accorde à l'écran ; la
   * graine ne la donne qu'à l'administrateur.
   */
  "b2b_counter_accounts",
  /**
   * **La Supervision** — une vue du jour, en lecture seule : où en est chaque
   * commande entre la passation et le retrait, et lesquelles sont en retard
   * (`documentation/supervision/architecture-supervision-du-jour.md`).
   *
   * Ce qu'elle ouvre, écrit : le NOM des clients du jour, particuliers compris,
   * toutes sociétés — ni lignes, ni montants, ni contact. C'est moins que
   * `b2b_orders:read`, mais c'est un élargissement pour qui n'a pas ce droit.
   * Accordée à l'administrateur seul (Hugo, 2026-09-25).
   */
  "b2b_supervision",
  /** Les paniers récurrents — un engagement dans la durée, pas une commande. */
  "b2b_subscriptions",
  /**
   * 🔴 **RETIRÉ** (lot L2 de `documentation/droits-et-permissions/plan-droit-lfc-catalog.md`,
   * 2026-10-16) : remplacé par `lfc_catalog`, il ne garde plus aucune route.
   *
   * Il reste dans le schéma pour une seule raison : des rôles et des
   * dérogations le portent encore en base, et une valeur inconnue ferait
   * échouer la lecture du rôle ENTIER (`roleGrantsSchema`) — ses porteurs
   * perdraient tous leurs droits. Il est dans {@link RETIRED_STAFF_RESOURCES} :
   * lu sans erreur, ignoré à la résolution, jamais accordé.
   */
  "b2b_catalog",
  /**
   * **Le catalogue publié** — ce qu'on vend, à qui (pros et public) et comment
   * ça s'affiche : masquage, mise en avant, validation des arrivées, parité
   * avec le référentiel, réception de ce qu'il diffuse. Pas le prix : il se
   * décide au référentiel depuis le lot D.
   *
   * Remplace `b2b_catalog`, dont le préfixe disait une vente aux seuls pros
   * (`documentation/droits-et-permissions/plan-droit-lfc-catalog.md`, C1,
   * 2026-10-16). Ajoutée au lot L1, elle garde les routes du catalogue depuis
   * le lot L2. Accordée à l'écran ; aucune migration ne la donne à un rôle.
   */
  "lfc_catalog",
  /**
   * La **tarification** : règles, planchers, gabarits, engagements de volume,
   * journal tarifaire.
   *
   * Elle vivait dans `settings`, avec le contenu du site et les points de
   * retrait — le cœur du métier commercial rangé avec la plomberie. Un
   * commercial avait `settings: read`, donc ne pouvait pas poser une règle de
   * prix.
   */
  "b2b_pricing",
  "b2b_growth",
  "b2b_appointments",
  /**
   * **La disponibilité des rendez-vous** — la grille de la semaine, la
   * politique de réservation, les exceptions, et l'aperçu des créneaux
   * (Commercial › Réglages › Disponibilité). Détachée de `b2b_appointments`
   * (Hugo, 2026-10-13) : les droits sont granulaires, et régler ce que les
   * prospects peuvent réserver n'est pas tenir la file des rendez-vous, qui
   * reste sous `b2b_appointments`. Ajoutée sans être accordée : elle
   * s'accorde à l'écran.
   */
  "b2b_commercial_appointment",
  /**
   * **Les règles d'alerte globales** (Commercial › Réglages › Alertes).
   * Détachée de `b2b_alerts` (Hugo, 2026-10-13) : acquitter une alerte ou
   * régler celles d'un client reste sous `b2b_alerts`. Ajoutée sans être
   * accordée : elle s'accorde à l'écran.
   */
  "b2b_commercial_alert",
  /**
   * **Le suivi commercial** — lecture seule : le tableau des fiches ouvertes,
   * leur niveau de travail, ce qui manque et les signaux, par commercial
   * (`documentation/b2b/plan-suivi-commercial.md`, § 3.3 et § 3.4). Il montre
   * le travail des salariés : réservé à la cheffe des commerciaux et à
   * l'administrateur. Ajoutée sans être accordée : elle s'accorde à l'écran ;
   * la graine ne la donne qu'à l'administrateur.
   */
  "b2b_sales_oversight",
  /** Les demandes des clients. À ne pas confondre avec `staff_notifications`. */
  "b2b_support",
  /** Les moyens de paiement : mandats de prélèvement. Pas une donnée de compte. */
  "b2b_payments",
  /**
   * **Notre propre identité d'émetteur** : entités juridiques, identifiant
   * créancier SEPA, compte où l'argent arrive, mentions légales — et, à terme,
   * les factures et les lots de prélèvement.
   *
   * Distincte de `b2b_payments`, qui enregistre le mandat d'UN CLIENT. Les deux
   * touchent au prélèvement et n'ont pourtant rien du même geste : reporter le
   * RIB d'une boulangerie est un travail de tous les jours, changer le compte
   * qui reçoit l'argent de l'entreprise est la cible numéro un de la fraude au
   * virement. Les réunir donnerait le second à qui n'a besoin que du premier.
   */
  "b2b_accounting",
  /**
   * **La finance de la société** — l'espace Finance du back-office : entités
   * juridiques, factures, export VE3, Chorus Pro, liens de paiement (décidé par
   * Hugo le 2026-12-10, `documentation/comptabilite/les-espaces-du-back-office.md`,
   * § « Le droit `company_finance` »). Elle ouvre l'espace, elle ne remplace pas les murs plus étroits
   * (`pay_link_test`, `staff_access`). Tant que la bascule n'est pas faite, les
   * routes que seul cet espace lit l'acceptent À CÔTÉ de leur droit actuel.
   * Accordée à l'écran.
   */
  "company_finance",
  /**
   * **Les factures libres** — émettre une facture saisie à la main, entité,
   * acheteur, lignes et moyen choisis
   * (`documentation/comptabilite/facturation/plan-facture-libre.md`, § 2.7).
   * Une facture émise ne se retire pas : détachée de `company_finance`.
   * Ajoutée sans être accordée : elle s'accorde à l'écran ; la graine ne la
   * donne qu'à l'administrateur.
   */
  "manual_invoices",
  /**
   * **Les rattrapages de la comptabilité** — enregistrer après coup un geste
   * que l'équipe a oublié (un retrait d'abord), avec son motif
   * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Détachée de `b2b_accounting` : un rattrapage écrit un fait chez son
   * propriétaire et fixe le mois de facture, ce que lire la comptabilité ne
   * doit pas donner. `:read` voit la page et reçoit la cloche de chaque
   * rattrapage. Ajoutée sans être accordée : elle s'accorde à l'écran ; la
   * graine ne la donne qu'à l'administrateur.
   */
  "b2b_accounting_adjustments",
  /**
   * **Valider les rattrapages d'argent des autres** — la validation à deux
   * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : un rattrapage qui change un montant (l'annulation constatée
   * d'abord) est proposé par une personne et n'a lieu qu'à la validation
   * d'une autre. `:write` valide ou refuse ; `:read` n'ouvre rien, la liste se
   * lit avec `b2b_accounting_adjustments:read`. Ajoutée sans être accordée :
   * elle s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "b2b_accounting_adjustments_approval",
  /**
   * **Valider sa propre proposition** (§ 26, « Le réglage … est retiré ») :
   * l'entorse à la validation à deux, pour une équipe d'une personne. Un
   * droit et pas un réglage, pour que l'auteur ne puisse pas se l'accorder le
   * temps d'un geste ; la trace marque la validation par son auteur. Il ne
   * suffit pas seul : valider demande aussi `…_approval:write`. Ajoutée sans
   * être accordée ; la graine ne la donne qu'à l'administrateur.
   */
  "b2b_accounting_adjustments_self_approval",
  /**
   * **Faire un geste commercial** dans « Revoir le bon remis » : offrir des
   * articles remis, ou les réduire d'un pourcentage ou à un prix
   * (`le-geste-commercial.md`). Demandé en plus de
   * `b2b_accounting_adjustments` ; la revue suit la validation à quatre yeux
   * comme les autres rattrapages. Ajoutée sans être accordée ; la graine ne la
   * donne qu'à l'administrateur.
   */
  "b2b_accounting_adjustments_gesture",
  /**
   * **Bloquer ou débloquer le prélèvement** d'une société au crédit (Hugo,
   * 2026-09-25 : « c'est rôle comptabilité seulement »).
   *
   * Distincte de `b2b_accounting`, qui ouvre tout l'espace comptable — liens de
   * paiement, entité émettrice, cycle de facturation. Suspendre le crédit d'un
   * client change la façon dont il paie ses prochaines commandes ; une
   * dérogation qui ouvre la comptabilité à quelqu'un pour relancer un lien ne
   * doit pas lui donner ce geste-là en prime. La LISTE des blocages reste sous
   * `b2b_accounting:read` : seul le geste est isolé.
   */
  "b2b_deferred_payment_block",
  /**
   * **Changer le moyen d'encaissement d'un payeur au compte** — prélèvement ou
   * virement (`le-paiement-par-virement.md`, V10). Changer de
   * moyen arrête ou démarre un prélèvement : un geste de comptabilité à part
   * de `b2b_accounting`. Lire le moyen reste sous `b2b_accounting:read`.
   * Accordée à l'écran ; aucune migration ne la donne à un rôle.
   */
  "b2b_collection_means",
  /**
   * **Marquer un payeur « maison »** — un de nos restaurants, enregistré comme
   * client (`restaurants-maison.md`). Ses commandes cesseront d'être
   * facturées : un geste à part de `b2b_companies`. Lire la nature reste sous
   * `b2b_companies:read`. Accordée à l'écran ; aucune migration ne la donne à
   * un rôle.
   */
  "b2b_in_house_payers",
  /**
   * **Le prélèvement d'essai** — déclarer nos établissements, générer un
   * fichier `pain.008` d'essai sur l'un d'eux, le télécharger, marquer un essai
   * remboursé (2026-10-22,
   * `documentation/comptabilite/prelevement/prelevement-sepa.md` § 7 bis).
   *
   * Distincte de `b2b_accounting` : c'est la ressource la plus dangereuse du
   * bloc, elle fabrique un fichier de débit réel hors de tout lot. La graine ne
   * la donne qu'à l'administrateur ; en production, elle s'accorde à l'écran.
   */
  "collection_test",
  /**
   * **Les limites de prix** — poser, confirmer, retirer une limite, porte
   * dynamique comprise, pour la clientèle pro comme pour le public
   * (`documentation/comptabilite/prix/limites-de-prix.md`).
   *
   * Détachée de `b2b_pricing` le 2026-09-26 (Hugo) : qui négocie un prix ne
   * pose plus lui-même la limite sous laquelle il ne descend pas. Accordée à
   * l'administrateur et à la comptabilité, à elles seules — les commerciaux
   * n'ont pas accès au bloc Comptabilité, et voient la limite pro par le
   * tableau de la Tarification B2B, sous `b2b_pricing:read`.
   *
   * Préfixe `lfc_` (Hugo, 2026-09-25) : la limite vaut pour toute la vente
   * LFC, pros et particuliers — ni `b2b_`, ni sans outil. C'est la première
   * ressource de cette famille ; l'écran des rôles la range sous « Vente LFC ».
   */
  "lfc_price_limits",
  /**
   * **La surtaxe de retard** — combien coûte une commande passée après l'heure
   * limite, et à quel taux de TVA (`GET`/`PUT`/`DELETE /admin/order-late-fee`).
   *
   * Détachée de `b2b_settings` le 2026-09-29 (Hugo : « c'est très spécifique
   * ça »). `b2b_settings` édite TOUTES les règles de la plateforme — contenu,
   * points de retrait, zones — et le commercial le lit : le montant d'une
   * pénalité facturée n'a rien à faire dans ce lot. Elle n'est pas non plus
   * `b2b_accounting`, qui ouvre tout l'espace comptable (entité émettrice,
   * liens de paiement) : qui règle la surtaxe n'en reçoit pas le reste, et
   * l'inverse. L'écran vit dans la Comptabilité ; le droit reste à lui seul.
   *
   * Accordée à l'administrateur et à la comptabilité, en écriture, à elles
   * seules. Afficher la surtaxe sur une commande ou un devis n'en dépend pas :
   * seul le RÉGLAGE est muré par elle.
   */
  "b2b_late_fee",
  /**
   * Les **alertes** — de compte et globales.
   *
   * Leurs trois écrans étaient répartis sur trois ressources différentes
   * (`orders`, `companies`, `settings`) : trois droits pour un seul sujet.
   */
  "b2b_alerts",
  /**
   * Les **dérogations d'heure limite** — autoriser une commande arrivée après
   * la limite, dans la fenêtre de rattrapage.
   *
   * Une ressource à elle, et pas `b2b_orders` : prendre une commande et
   * outrepasser la limite du labo ne sont pas le même geste. Quelqu'un qui
   * saisit toute la journée n'a pas à pouvoir rouvrir une journée de production
   * close. Ni `b2b_settings` non plus — ce droit-là édite **la règle**, celui-ci
   * accorde **une exception**, et la première décide pour toujours quand la
   * seconde décide pour un client et un jour.
   */
  "b2b_order_waivers",
  /**
   * **Passer outre la limite d'un produit** — en saisissant ou en modifiant
   * une commande pour un client, ignorer la limite de commande d'un produit
   * dont la case « l'équipe peut passer outre » est cochée ; l'heure limite
   * générale reste opposée (2026-11-19, plan
   * `limites-de-commande/passer-outre-la-limite-d-un-produit.md`).
   *
   * Une ressource à elle, et pas `b2b_order_waivers` : une dérogation rouvre
   * une journée pour une société pendant le rattrapage ; ce droit efface la
   * limite d'un article pour la commande en cours. Ajoutée sans être
   * accordée : elle s'accorde à l'écran ; la graine ne la donne qu'à
   * l'administrateur.
   */
  "lfc_product_limit_override",
  /**
   * L'**accès aux fonctionnalités** : fermer la boutique, la rouvrir en
   * vitrine, ouvrir la commande — et désigner les adresses qui y gardent accès
   * pour tester en production.
   *
   * Une ressource à elle, et pas `b2b_settings` (décidé le 2026-09-14, plan
   * `documentation/auth-inscription/le-profil-et-l-ouverture-de-compte-pro.md`, « L'accès aux fonctionnalités ») : ouvrir ou couper
   * la vente en ligne pèse plus que corriger une zone de livraison. L'un change
   * un frais pour un secteur ; l'autre décide si quelqu'un peut commander.
   */
  "b2b_feature_access",
  /**
   * Les **notes du commercial** sur un compte client — photos de notes papier.
   *
   * Détachée de `b2b_companies` (Hugo, 2026-09-15) : `comptabilite` et `support`
   * lisent la fiche client, et ne doivent pas lire les notes internes de la
   * commerciale. Cf. `documentation/comptes-client/notes-du-commercial.md`.
   */
  "b2b_client_notes",
  /** Le reste du paramétrage : contenu, créneaux, retraits. */
  "b2b_settings",
  /**
   * **Les sites** — nos lieux : adresse, rôles (remet, approvisionné par
   * transfert, expédie), couleurs de la logistique, archivage
   * (`documentation/sites/sites.md`,
   * §5, lot S0, 2026-10-13). Détachée de `b2b_settings` : les droits sont
   * granulaires (Hugo). Ajoutée sans être accordée : elle s'accorde à l'écran.
   */
  "lfc_site_settings",
  /**
   * **Le légal** — les mentions de la boutique (mentions légales, CGV
   * particuliers et professionnels, confidentialité, cookies, accessibilité)
   * et le PDF de référence des CGV (`documentation/legal/cgv-par-audience.md`, « Le droit `lfc_legal` »). Détachée de `b2b_settings` le 2026-10-15 : le commercial qui règle
   * les retraits n'a pas à voir une entrée « Légal ». Accordée à l'écran.
   */
  "lfc_legal",
  /**
   * **Les opérations datées** — Noël, Pâques, la galette : les préparer, les
   * dater, choisir leurs articles, les masquer ou les archiver, au commerce
   * (`documentation/operations-datees/plan-l-operation-passe-au-commerce.md`,
   * Q2, Hugo, 2026-10-15). Un droit à lui, sur le modèle de `lfc_legal` :
   * il remplacera `pim_catalog` (préparation) et `lfc_catalog` (surcharge)
   * sur tout ce qui touche une opération. Ajoutée sans être accordée : elle
   * s'accorde à l'écran.
   */
  "lfc_operations",
  /**
   * **Les offres cadeau** — créer, modifier, suspendre, archiver une offre, et
   * suivre les commandes qu'elle engage
   * (`documentation/promotions/plan-cadeaux-de-commande.md`, C10). Un droit à
   * lui : une offre engage de la marchandise, pas un prix. Accordée à l'écran.
   */
  "lfc_order_gifts",
  /**
   * **Le réglage des commandes** — l'heure limite, son rattrapage, et
   * l'annulation par le client (`documentation/commandes/passation/plan-reglages-commandes.md`).
   * Ajoutée au lot S0 ; les routes passent dessous au lot O1. Accordée à
   * l'écran.
   */
  "lfc_order_settings",
  /**
   * **L'ouverture des commandes** — ouvrir ou fermer la prise de commande,
   * par clientèle. Un droit à part (Hugo, 2026-10-13, Q5) : c'est
   * l'interrupteur qui ferme toute prise de commande. Accordée à l'écran.
   */
  "lfc_order_opening",
  /**
   * **La fidélité** — le programme de points, les soldes des clients et les
   * bons émis. Détachée de `b2b_accounting` (Hugo, 2026-10-16,
   * `documentation/comptabilite/fidelite/plan-fidelite-en-gestion-boutique.md`) :
   * la comptabilité ne garde pas la fidélité, qui passe en Gestion Boutique.
   * Ajoutée au lot F1 sans être accordée ; les gardes la portent au lot F2.
   * Elle s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "lfc_loyalty",
  /**
   * **Le sur mesure** — marquer un article sur mesure, régler sa visibilité
   * aux autres pros, le réserver à une société ou l'en retirer, et lire qui
   * en est réservataire. Détaché de `lfc_catalog` (Hugo, 2026-10-30,
   * `documentation/catalogue/le-sur-mesure.md`) : décider du
   * masquage n'emporte pas de dire à qui un article est réservé. Elle
   * s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "lfc_made_to_order",
  /**
   * **Les suggestions décidées** — « quand le client fait ceci, montre-lui
   * cela » : les règles du staff, leur ordre et leurs chiffres
   * (`documentation/recommandation-produit/suggestions-du-staff.md`, RS1,
   * Hugo, 2026-10-18). Un droit à lui, en Gestion Boutique. Elle s'accorde à
   * l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "lfc_suggestions",
  /**
   * 🔴 **RETIRÉ** (Hugo, 2026-10-19) : remplacé par `lfd_webhooks` — « l'édition
   * de la vitrine et les webhooks, c'est différent ». Il ne garde plus aucune
   * route.
   *
   * Il reste dans le schéma pour la même raison que `b2b_catalog` : des rôles
   * peuvent le porter en base, et une valeur inconnue ferait échouer la
   * lecture du rôle entier. Il est dans {@link RETIRED_STAFF_RESOURCES}.
   */
  "shop_vitrine",
  /**
   * **Les formules** — composer une offre de plusieurs articles au choix
   * (`documentation/formules/plan-les-formules.md`, lot F2a, 2026-10-19). Un
   * droit à lui, en Gestion Boutique. Il s'accorde à l'écran ; la graine ne le
   * donne qu'à l'administrateur.
   */
  "shop_bundles",
  /**
   * **Les webhooks** — les abonnés du webhook de la vitrine (l'agence du site
   * vitrine), leurs cases, la rotation de leur secret et de leur clé, le
   * journal des envois et les annonces aux abonnés
   * (`documentation/webhooks/vitrine.md`). Remplace `shop_vitrine` (Hugo,
   * 2026-10-19) : une intégration technique avec l'extérieur, pas l'édition
   * de la vitrine. Il s'accorde à l'écran ; la graine ne le donne qu'à
   * l'administrateur.
   */
  "lfd_webhooks",
  /**
   * **La vitrine** — composer les pages de la boutique : formes, positions,
   * rayons, contenus, gabarits (`documentation/commandes/boutique/boutique-rayon-layout.md`,
   * D7).
   *
   * Détachée de `b2b_settings` parce que ce n'est pas le même métier : la
   * communication compose la vitrine, elle ne règle ni les points de retrait
   * ni les heures limites. Accordée à `admin` et `communication`, et à eux
   * seuls.
   */
  "b2b_storefront",
  /**
   * **« Nous écrire »** — régler les objets de contact et la carte de contact
   * de la boutique, lire et traiter les messages reçus
   * (`documentation/demandes-client/demandes-clients.md`, §5.6, 2026-10-09).
   * Les objets (motifs) en sont sortis le 2026-10-13 : `b2b_request_reasons`.
   *
   * Ajoutée SANS être accordée par la migration : elle s'accorde à l'écran
   * (`/admin/staff-roles`). La graine ne la donne qu'à l'administrateur.
   */
  "b2b_contact",
  /**
   * **Les motifs des demandes clients** (Commercial › Réglages › Motifs des
   * demandes). Détachée de `b2b_contact` (Hugo, 2026-10-13) : lire et traiter
   * les messages reçus reste sous `b2b_contact`. Ajoutée sans être accordée :
   * elle s'accorde à l'écran.
   */
  "b2b_request_reasons",

  // ── `production.` — LE FOURNIL ──────────────────────────────────────────
  // Sortis de `b2b_orders` le 2026-10-01, un par geste
  // (`documentation/livraisons/droits/droits-par-geste.md`, DG-D1 et 5.1). La
  // version de journée du fournil s'ouvre à n'importe lequel des quatre.
  /**
   * **Le plan du soir** — l'état de la journée, le lot du jour, le prévisionnel.
   *
   * ⚠️ Son `write` ne porte plus aucun geste depuis le 2026-10-06 : l'arrêt du
   * plan a son droit, `production_count_stop` (plan
   * `documentation/fournil/arret-du-plan.md`, §6). La valeur reste,
   * une valeur d'enum ne se retire pas.
   */
  "production_plan",
  /** **La fiche d'atelier** — la lire, cocher, reprendre, régler les contenants du four. */
  "production_worksheet",
  /**
   * **Le colisage** — le poste, les lignes, les contenants, « prête », la
   * fiche derrière le QR ; et le panneau « Bacs », qui s'ouvre AUSSI à
   * `delivery_loading` (une porte élargie, aucun droit déplacé — plan 5.3).
   */
  "production_packing",
  /**
   * **Arrêter le plan** — le soir, en avance sur l'heure automatique, ou en
   * rattrapage du jour même (Hugo, 2026-10-06 : « ça ne peut pas être le même
   * droit pour une ligne du fournil et l'arrêt du compte de prod »). Sorti de
   * `production_plan:write`. Seul son `write` ouvre un geste.
   */
  "production_count_stop",
  /**
   * **Les réglages du fournil** — l'arrêt du plan automatique ou manuel, ses
   * heures, et le calendrier des jours fermés (plan
   * `documentation/fournil/arret-du-plan.md`, §2 et §6).
   */
  "production_settings",
  /**
   * **Les réassorts au fournil** — la lecture ouvre l'onglet Réassorts de Prod
   * manager (les réassorts demandés, les alertes des points) ; l'écriture
   * envoie, lance et monte (Hugo, 2026-10-21,
   * `documentation/reassort-boutiques/README.md`, R1d). Un
   * droit à part depuis le 2026-10-28 : la fiche d'atelier n'ouvre plus
   * l'onglet. Ajoutée sans être accordée : elle s'accorde à l'écran.
   */
  "production_resupply",
  /**
   * **Les postes du fournil** — la page Postes du Prod manager : nommer,
   * ordonner et archiver les postes, y placer les produits (plan
   * `documentation/fournil/les-postes-du-fournil.md`, § 3.8). Ajoutée sans
   * être accordée : elle s'accorde à l'écran ; la graine ne la donne qu'à
   * l'administrateur.
   */
  "production_workstations",

  // ── `handover.` — LE RETRAIT ────────────────────────────────────────────
  /** **Le retrait au comptoir** — la file, la remise manuelle, le scan du QR. */
  "handover_counter",
  /**
   * **Les modèles de réassort** — la bibliothèque d'un point : créer, ajuster,
   * archiver un modèle (plan `reassort-boutiques/commander.md § 6`,
   * M2, 2026-11-19). La lecture s'ouvre aussi au comptoir et au fournil.
   * Ajoutée sans être accordée : elle s'accorde à l'écran ; la graine ne la
   * donne qu'à l'administrateur.
   */
  "resupply_templates",

  // ── `delivery.` — LA LIVRAISON ──────────────────────────────────────────
  // Un droit par geste, créé quand son écran existe (Hugo, 2026-09-29 —
  // `documentation/livraisons/tournees/preparer-la-tournee.md`, Q7/Q8) : une
  // valeur de cette liste ne se retire pas, un droit créé pour un lot jamais
  // bâti resterait pour toujours.
  /**
   * **La feuille de route du jour** — les livraisons d'une journée, en lecture
   * (`GET /admin/delivery/run-sheet`).
   *
   * Sortie de `b2b_orders` le 2026-09-29 : elle montre les adresses et les
   * contacts de TOUTES les livraisons, et c'est désormais un droit qu'on donne
   * en connaissance de cause. `support` et `commercial` gardent la lecture
   * qu'ils avaient par `b2b_orders` (Hugo). Elle n'écrit rien : l'écriture
   * n'ouvre aucun geste aujourd'hui, elle n'est qu'à `admin`, par cohérence.
   */
  "delivery_run_sheet",
  /**
   * **Les réglages de la livraison** — la flotte (véhicules, plaques, retraits)
   * et le point de départ des tournées (`/admin/delivery/vehicles`,
   * `/admin/delivery/departure`).
   *
   * Pas `delivery_availability` ni `delivery_fee` : ceux-là règlent l'OFFRE
   * faite au client (à qui l'on livre, à quel prix) ; celui-ci l'EXPLOITATION
   * — avec quoi l'on tient cette offre. Lecture pour `comptoir`, écriture pour
   * `admin` seul.
   */
  "delivery_settings",
  /**
   * **La disponibilité de la livraison** — à quelle clientèle on la propose,
   * créneau ou échéance, et les marges de production
   * (`/admin/delivery-availability`).
   *
   * Sortie de `b2b_settings` le 2026-10-10 (Hugo), avec l'écran parti dans
   * Exploitation › Livraison. Ajoutée SANS être accordée par la migration :
   * elle s'accorde à l'écran (`/admin/staff-roles`). La graine ne la donne
   * qu'à l'administrateur.
   */
  "delivery_availability",
  /**
   * **Les frais de livraison** — les zones par code postal et ce qu'elles
   * ajoutent au panier (`/admin/delivery-zones`).
   *
   * Sortie de `b2b_settings` le même jour, et séparée de la disponibilité :
   * fixer un prix n'est pas décider à qui l'on livre. Accordée à l'écran.
   */
  "delivery_fee",
  /**
   * **Composer les tournées** — répartir les livraisons d'un jour entre les
   * véhicules, puis ordonner chaque tournée (`/admin/delivery/rounds`,
   * plan de tournée, lot 3).
   *
   * Lecture ET écriture pour `admin` et `comptoir` (Hugo, 2026-09-29, Q12) :
   * c'est le comptoir qui prépare les départs, il compose aussi. Pas
   * `delivery_settings` : celui-là règle la flotte, que le comptoir ne règle pas.
   */
  "delivery_rounds",
  /**
   * **Le chargement, véhicule par véhicule** — déclarer les sacs d'une
   * commande, les charger dans la tournée, faire partir le véhicule
   * (`/admin/delivery/sacs`, `/admin/delivery/loading`, plan de tournée,
   * lot 4).
   *
   * Lecture ET écriture pour `admin` et `comptoir` (Hugo, 2026-09-29, Q21) :
   * c'est au dépôt, et au comptoir, qu'on déclare les sacs et qu'on charge.
   * Pas `delivery_rounds` : composer et charger sont deux gestes, et ouvrir
   * l'un ne doit pas ouvrir l'autre.
   */
  "delivery_loading",
  /**
   * **Conduire SA tournée** — lire la tournée qui vous est affectée et la
   * commencer (`/admin/delivery/my-round`, plan « Ma tournée », MT-D1 v2).
   *
   * Le rôle `livreur` n'a pas de valeur `StaffRole` : il vit par sa clé en
   * base, créé à l'écran — sa migration a été retirée avant la mise en ligne
   * (2026-10-01, `droits-par-geste.md`, DG-D6). Le réglage visé lui
   * donne ce droit ET `delivery_doorstep`, les gestes à la porte (AP-D9) :
   * deux ressources sur le même rôle, accordées à l'écran
   * (`tableau-droits-livraison.md`). Pas `delivery_loading` : celui-là ouvre
   * le scan et le plan de chargement, donc le dépôt.
   *
   * 🔴 Depuis le 2026-10-07 (audit, B8), proposer ou affecter un livreur exige
   * les DEUX, `delivery_driving:write` ET `delivery_doorstep:write`
   * (`delivery-driver-support.ts`) : qui conduisait sans les gestes à la porte
   * était affecté, chargeait et partait, puis prenait 403 à chaque arrêt.
   */
  "delivery_driving",
  /**
   * **Les gestes à la porte** — les six routes de
   * `my-delivery-doorstep.controller.ts` (relu le 2026-10-07) : « Je suis
   * arrivé », déclarer un problème, clore un arrêt sans remise quand la
   * commande a déjà été retirée ou annulée, remettre, déposer avec preuve,
   * et « Tournée terminée » (`documentation/livraisons/livreur/a-la-porte.md`, AP-D9,
   * L6-C10).
   *
   * À part de `delivery_driving` : conduire sa tournée et attester ce qui se
   * passe à la porte sont deux gestes. Ces routes portent le MÊME mur que
   * « Ma tournée » (la tournée dont on est le livreur affecté). Aucune
   * migration ne l'accorde : il se règle à l'écran, rôle par rôle.
   */
  "delivery_doorstep",
  /**
   * **Les procédures de livraison**, côté staff — les étapes et leurs photos
   * sur la fiche d'un client. Sorties de `b2b_companies` le 2026-10-01 (plan
   * `droits-par-geste.md`, DG-D1).
   */
  "delivery_procedures",
  /**
   * **Décider à la porte** — « À décider » : les arrêts où le livreur attend
   * une décision, autoriser le dépôt, faire rapporter, voir la photo du
   * signalement ; et la notification qui prévient. Sortie de `b2b_companies`
   * le 2026-10-02 (lot « correctifs de droits ») : gérer un compte n'est pas
   * trancher pendant qu'un livreur attend. Le réglage global de la porte
   * reste sous `delivery_procedures`.
   */
  "delivery_decisions",
  /**
   * **Les preuves de livraison** — la photo et la signature d'une commande
   * livrée. Sorties de `b2b_orders` le 2026-10-02 (même lot) : voir une
   * commande n'est pas voir la porte d'un client ni sa signature. `write`
   * n'ouvre rien aujourd'hui.
   */
  "delivery_proofs",

  // ── `staff.` — LE SOCLE ─────────────────────────────────────────────────
  /**
   * L'annuaire, les invitations et **les rôles**.
   *
   * ⚠️ C'est le droit qui permet de se donner tous les autres.
   */
  "staff_access",
  /**
   * La cloche du back-office.
   *
   * Elle était sous `support` — la ressource des demandes CLIENTS. Donner le
   * support client donnait la cloche interne, et l'inverse.
   */
  "staff_notifications",
  /**
   * **Les destinataires des avis** — à quels rôles et à quels membres part un
   * avis que le système écrit à l'équipe, comme « paiement reçu par un lien »
   * (`documentation/payment/les-liens-de-paiement.md`,
   * lot P1c, 2026-11-22). `read` : voir le réglage ; `write` : le changer.
   * Ajoutée sans être accordée : elle s'accorde à l'écran ; la graine ne la
   * donne qu'à l'administrateur.
   */
  "staff_notice_audiences",

  // ── `mail.` — LES E-MAILS ───────────────────────────────────────────────
  /**
   * **Les modèles d'e-mails** — l'éditeur par blocs : lire un e-mail, son
   * document et son aperçu (`read`) ; enregistrer, publier, revenir au modèle
   * d'origine (`write`) (`documentation/mail/plan-editeur-par-blocs.md`,
   * § 5, lot S4c, 2026-11-07). Le même droit écrit et publie (§ 9, question 3,
   * défaut). Ajoutée sans être accordée : elle s'accorde à l'écran ; la
   * graine ne la donne qu'à l'administrateur.
   */
  "mail_templates",
  /**
   * **Le suivi des e-mails** — lecture seule : la liste des envois, leur
   * détail, et l'adresse révélée sur demande, tracée au journal
   * (`documentation/mail/le-suivi-des-e-mails.md`, décision 11, lot T2,
   * 2026-11-08). Un droit à part de `mail_templates` : rédiger un e-mail ne
   * donne pas à voir à qui il est parti. Ajoutée sans être accordée : elle
   * s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "mail_sends",

  // ── `card-payment` — L'ENCAISSEMENT PAR CARTE ───────────────────────────
  /**
   * **Les paiements par carte** — les routes d'équipe du bloc `card-payment` :
   * « Relancer » un remboursement, « rendu autrement », « Vérifier », le
   * balayage (`documentation/payment/le-bloc-payment.md`, lot P1, 2026-11-10). Le bandeau de la commande reste servi
   * par `orders` sous `b2b_orders:read`. Ajoutée sans être accordée : elle
   * s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "card_payments",
  /**
   * **Le lien de paiement d'essai** — envoyer un vrai lien de 1 € à un
   * membre du staff, et lister les essais
   * (`documentation/payment/les-liens-de-paiement.md`, « Le lien d'essai »).
   * À part de `card_payments` : chaque essai coûte une commission. Ajoutée
   * sans être accordée : elle s'accorde à l'écran ; la graine ne la donne
   * qu'à l'administrateur.
   */
  "pay_link_test",

  // ── `ops.` — L'EXPLOITATION ─────────────────────────────────────────────
  /** La carte de santé de l'écosystème : topologie, trafic. Staff only. */
  "ops_health",
  /**
   * **Les opérations après déploiement** — les reprises de données qu'un
   * déploiement laisse à faire (`documentation/ops/les-operations-apres-deploiement.md`).
   * `read` : voir la liste et SIMULER ; `write` : APPLIQUER, c'est-à-dire
   * écrire en production. Aucune migration ne l'accorde : il se règle à
   * l'écran, avant le déploiement qui en a besoin (§ 7.9).
   */
  "ops_post_deploy",

  // ── SANS PRÉFIXE — l'exception, et elle est écrite ──────────────────────
  /**
   * Le **journal d'activité** : qui a fait quoi, tous modules confondus.
   *
   * Seule ressource sans outil, parce qu'elle n'appartient à aucun : le lire,
   * c'est voir passer des comptes, des commandes et du référentiel à la fois.
   * Une exception nommée ne dérive pas ; une exception tacite, si.
   */
  "activity",
  /**
   * **L'export des ventes** — créer et révoquer les clés de lecture de
   * l'export (`documentation/commandes/export/plan-export-des-ventes.md`,
   * § 6.1). `read` : voir les clés, jamais leur secret ; `write` : en créer et
   * en révoquer. Sans préfixe comme le journal : l'export lit les commandes,
   * les avoirs et les remboursements à la fois. Ajoutée sans être accordée :
   * elle s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "exports",
  /**
   * **Les événements** — la table des événements, leur détail et leurs
   * fiches de fonction (`documentation/evenements/les-evenements.md`).
   * `read` : voir la table et le détail, télécharger une fiche ; `write` :
   * créer, renommer, déplacer, déposer, retirer. Sans préfixe : la clé est le
   * nom du bloc, transverse aux applications. Ajoutée sans être accordée :
   * elle s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "events",
  /**
   * **Le catalogue de la Folie Shop** — tailles, couleurs, catégories,
   * produits et déclinaisons du textile et des goodies
   * (`documentation/folie-shop/le-catalogue.md`, § 8). Une autre
   * application que le café : préfixée par son bloc, aucun droit du café ne
   * l'ouvre. Ajoutée sans être accordée : elle s'accorde à l'écran ; la
   * graine ne la donne qu'à l'administrateur.
   */
  "folie_shop_catalogue",
  /**
   * **Le stock de la Folie Shop** — emplacements, adresses, mouvements,
   * transferts, inventaires (`documentation/folie-shop/plan-stock.md`, § 2).
   * Une personne d'entrepôt compte des pièces sans voir ce qu'elles valent :
   * le coût est sous `folie_shop_stock_value`. Ajoutée sans être
   * accordée : elle s'accorde à l'écran ; la graine ne la donne qu'à
   * l'administrateur.
   */
  "folie_shop_stock",
  /**
   * **Les achats de la Folie Shop** — fournisseurs, commandes fournisseur,
   * conteneurs, saisons et budget d'achat (`plan-stock.md`, § 2). Ajoutée
   * sans être accordée : elle s'accorde à l'écran ; la graine ne la donne
   * qu'à l'administrateur.
   */
  "folie_shop_purchasing",
  /**
   * **La valeur du stock de la Folie Shop** — tout ce qui montre ou écrit un
   * coût : frais d'approche, change, factures fournisseur, valeur, marge
   * (`plan-stock.md`, § 2). Une information de direction. Ajoutée sans être
   * accordée : elle s'accorde à l'écran ; la graine ne la donne qu'à
   * l'administrateur.
   */
  "folie_shop_stock_value",
  /**
   * **Le programme de Folie Event** — événements, rendez-vous récurrents,
   * lieux et thèmes (`documentation/folie-event/plan-e1.md`, § 6). Elle ouvre
   * le geste, pas les données : seules les sociétés qu'on gère se voient.
   * Ajoutée sans être accordée : elle s'accorde à l'écran ; la graine ne la
   * donne qu'à l'administrateur.
   */
  "folie_event_programme",
  /**
   * **Les réglages de Folie Event** — qui gère quelle société (`plan-e1.md`,
   * § 6). À part du programme : préparer des soirées n'autorise pas à
   * s'ouvrir celles d'une autre société. Ajoutée sans être accordée : elle
   * s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "folie_event_settings",
  /**
   * **Les inscrits de Folie Event** — la liste des inscrits d'une soirée, avec
   * leurs noms et leurs e-mails (`documentation/folie-event/plan-e2.md`, § 3).
   * À part du programme : préparer les affiches n'ouvre pas une liste
   * d'adresses, et la porte en aura besoin sans préparer les soirées. Ajoutée
   * sans être accordée : elle s'accorde à l'écran ; la graine ne la donne qu'à
   * l'administrateur.
   */
  "folie_event_guests",
  /**
   * **La porte de Folie Event** — ouvrir et couper l'accès d'un téléphone de
   * porte pour une séance, voir le compteur (`documentation/folie-event/plan-e3.md`,
   * § 3). À part des inscrits : tenir la porte n'ouvre pas la liste des
   * e-mails. Ajoutée sans être accordée : elle s'accorde à l'écran ; la graine
   * ne la donne qu'à l'administrateur.
   */
  "folie_event_door",
  /**
   * **Les comptes d'encaissement** — rattacher un compte de carte à une
   * société (`documentation/folie-event/plan-e4.md`, § 6) : c'est décider qui
   * encaisse pour elle. À part de `card_payments`, qui suit et rembourse.
   * Ajoutée sans être accordée : elle s'accorde à l'écran ; la graine ne la
   * donne qu'à l'administrateur.
   */
  "payment_accounts",
  /**
   * **Les remboursements de Folie Event** — rembourser un billet ou une
   * commande, valider les demandes des acheteurs, suivre une annulation
   * (`documentation/folie-event/plan-e5.md`, § 3 bis). Rendre de l'argent est
   * à part du programme. Ajoutée sans être accordée : elle s'accorde à
   * l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "folie_event_refunds",
  /**
   * **L'export fiscal de Folie Event** — la liste des billets d'une société
   * sur une période, à remettre lors d'un contrôle (`plan-e5.md`, § 6.5). Elle
   * contient des noms : à part du programme. Ajoutée sans être accordée : elle
   * s'accorde à l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "folie_event_fiscal",
  /**
   * **Le plan de table** — dessiner les salles, placer les convives, réunir et
   * verrouiller des tablées (`documentation/folie-event/plan-de-table.md`,
   * § 11). Elle ouvre le geste, pas les données : l'application dit quelles
   * soirées la personne voit. Ajoutée sans être accordée : elle s'accorde à
   * l'écran ; la graine ne la donne qu'à l'administrateur.
   */
  "seating_plans",
  /**
   * 🔴 **Les allergies des convives** — des données de santé
   * (`documentation/folie-event/plan-de-table.md`, § 11). À part du plan de
   * table : placer n'ouvre aucune allergie. Elle ouvre aussi la fiche de
   * service complète. Ajoutée sans être accordée, et à n'accorder qu'une fois
   * le texte d'accord et les durées validés par un juriste.
   */
  "seating_allergies",
  /**
   * **Écrire aux inscrits d'une soirée de Folie Event**
   * (`documentation/folie-event/plan-outils-equipe.md`, § 7) : à part des
   * inscrits, parce qu'un message parti ne se reprend pas. Ajoutée sans être
   * accordée : elle s'accorde à l'écran.
   */
  "folie_event_messages",
  // Les CGV, CGU et autres textes légaux de Folie Events (`legal/les-textes-legaux.md`).
  "folie_event_legal",
  /**
   * **Les clés des billets** (`documentation/folie-event/plan-cles-des-billets.md`,
   * § 5) : à part des réglages, parce que retirer une clé annule les QR ou les
   * liens de toutes les sociétés. Ajoutée sans être accordée : elle s'accorde à l'écran.
   */
  "folie_event_keys",
  /**
   * 🔴 **RETIRÉ** (B8 du bloc invoicing, `documentation/comptabilite/facturation/le-bloc-invoicing.md`,
   * § 9.1) : la conversion des factures v1 est faite, son écran et ses routes
   * sont retirés.
   *
   * Il reste dans le schéma pour la même raison que `b2b_catalog` : des rôles
   * peuvent le porter en base, et une valeur inconnue ferait échouer la
   * lecture du rôle entier. Il est dans {@link RETIRED_STAFF_RESOURCES}.
   */
  "invoicing_v1_conversion",
]);
export type StaffResource = z.infer<typeof staffResourceSchema>;

/**
 * **Les ressources retirées** — encore LISIBLES, plus jamais EFFECTIVES.
 *
 * Postgres n'ôte pas une valeur d'enum, et des droits accordés la portent
 * encore : la sortir de {@link staffResourceSchema} ferait échouer la lecture
 * de tout rôle qui la tient, et ses porteurs perdraient TOUS leurs droits
 * (contradiction de vitruve, `plan-droit-lfc-catalog.md`, 2026-10-16). Elle y
 * reste donc, et cette liste dit ce qu'on en fait :
 *
 * - ignorée à la résolution (rôles comme dérogations) — elle n'ouvre rien,
 *   pas même au sommet ;
 * - jamais proposée à l'accord ; une ligne qui la porte encore se montre
 *   « retirée », et le seul geste offert est de l'enlever.
 */
export const RETIRED_STAFF_RESOURCES = [
  "b2b_catalog",
  "shop_vitrine",
  "invoicing_v1_conversion",
] as const satisfies readonly StaffResource[];
export type RetiredStaffResource = (typeof RETIRED_STAFF_RESOURCES)[number];

/** Vrai si la ressource est retirée : lisible, jamais accordée ni résolue. */
export function isRetiredStaffResource(resource: StaffResource): boolean {
  return RETIRED_STAFF_RESOURCES.some((retired) => retired === resource);
}

/** Les ressources qui s'accordent encore, dans l'ordre du catalogue. */
export const GRANTABLE_STAFF_RESOURCES: readonly StaffResource[] =
  staffResourceSchema.options.filter((resource) => !isRetiredStaffResource(resource));

/**
 * Deux niveaux, jamais trois. `delete` ou `approve` se paient en confusion bien
 * avant de se payer en sécurité, et rien dans le back-office ne les réclame.
 */
export const staffActionSchema = z.enum(["read", "write"]);
export type StaffAction = z.infer<typeof staffActionSchema>;

/** L'unité atomique d'autorisation, p. ex. `companies:write`. */
export type StaffPermission = `${StaffResource}:${StaffAction}`;

/** Construit une permission — un seul endroit sait comment elle s'écrit. */
export function staffPermission(resource: StaffResource, action: StaffAction): StaffPermission {
  return `${resource}:${action}`;
}

/**
 * Les rôles. `admin` porte tous les pouvoirs ; les autres découpent le
 * back-office par métier.
 */
export const staffRoleSchema = z.enum([
  "admin",
  "commercial",
  "comptabilite",
  /**
   * **La communication** — celle qui alimente et tague le fonds d'images.
   *
   * 🔴 Ouvert le 2026-09-23 pour un métier qu'aucun rôle ne portait. La
   * médiathèque a été bâtie sur ce constat : « la personne qui va alimenter et
   * tagger la médiathèque n'est pas forcément celle qui va faire les fiches »
   * (Hugo). Un vocabulaire de mots-clés ne vaut que si quelqu'un en a la
   * charge ; sans rôle pour le porter, le fonds se remplit d'images que
   * personne ne retrouve.
   */
  "communication",
  /**
   * **Le vendeur de comptoir** — prend la commande d'un client pro au
   * comptoir, et rien d'autre (`documentation/comptoir/architecture-commande-au-comptoir.md`).
   *
   * Ouvert le 2026-09-25 pour la phrase de Hugo qui a fait tout le plan :
   * « celui qui manipulera comptoir ne sera pas forcément autorisé à utiliser
   * commercial ». Un vendeur qui aurait dû porter `commercial` pour saisir une
   * commande aurait lu, en prime, le crédit et les conditions de tous les
   * clients.
   */
  "comptoir",
  "support",
  "dev",
]);
export type StaffRole = z.infer<typeof staffRoleSchema>;

/** Libellés d'écran — le code parle anglais, l'interface parle français. */
export const STAFF_ROLE_LABELS: Readonly<Record<StaffRole, string>> = {
  admin: "Administrateur",
  commercial: "Commercial",
  comptabilite: "Comptabilité",
  communication: "Communication",
  comptoir: "Vendeur comptoir",
  support: "Support",
  dev: "Technique",
};

export const STAFF_RESOURCE_LABELS: Readonly<Record<StaffResource, string>> = {
  pim_catalog: "Référentiel — Catalogue",
  pim_channels: "Référentiel — Diffusion",
  pim_settings: "Référentiel — Points et contextes de vente",
  pim_tax: "Référentiel — Fiscalité",
  allergen_matrix: "Matrice des allergènes",
  media_library: "Médiathèque",
  b2b_storefront: "Vitrine",
  b2b_contact: "Nous écrire",
  b2b_request_reasons: "Motifs des demandes",
  delivery_run_sheet: "Feuille de route",
  delivery_settings: "Réglages de livraison",
  delivery_availability: "Disponibilité de la livraison",
  delivery_fee: "Frais de livraison",
  delivery_rounds: "Tour manager",
  delivery_loading: "Chargement",
  delivery_driving: "Conduire sa tournée",
  delivery_doorstep: "Gestes à la porte",
  delivery_procedures: "Procédures de livraison",
  delivery_decisions: "Décider à la porte",
  delivery_proofs: "Preuves de livraison",
  production_plan: "Production — Plan du soir",
  production_worksheet: "Production — Fiche d'atelier",
  production_packing: "Production — Colisage",
  production_count_stop: "Production — Arrêt du plan",
  production_settings: "Production — Réglages",
  production_resupply: "Production — Réassorts",
  production_workstations: "Production — Postes",
  handover_counter: "Retrait au comptoir",
  resupply_templates: "Modèles de réassort",
  b2b_companies: "Comptes clients",
  b2b_orders: "Commandes",
  b2b_place_order: "Passer une commande pro",
  b2b_offer_order: "Offrir une commande",
  b2b_cancel_order: "Annuler une commande",
  b2b_orders_shortfall: "Décider du départ incomplet",
  b2b_order_review: "Visa des commandes",
  b2b_counter: "Comptoir",
  b2b_counter_accounts: "Comptes du comptoir",
  b2b_supervision: "Supervision",
  b2b_subscriptions: "Paniers récurrents",
  b2b_catalog: "Catalogue vendu (retiré)",
  lfc_catalog: "Catalogue publié",
  b2b_pricing: "Tarification",
  b2b_growth: "Croissance",
  b2b_appointments: "Rendez-vous",
  b2b_commercial_appointment: "Disponibilité des rendez-vous",
  b2b_commercial_alert: "Règles d'alerte globales",
  b2b_sales_oversight: "Suivi commercial",
  b2b_support: "Demandes clients",
  b2b_payments: "Moyens de paiement",
  b2b_accounting: "Comptabilité",
  company_finance: "Finance de la société",
  manual_invoices: "Factures libres",
  b2b_accounting_adjustments: "Rattrapages",
  b2b_accounting_adjustments_approval: "Validation des rattrapages",
  b2b_accounting_adjustments_self_approval: "Valider ses propres rattrapages",
  b2b_accounting_adjustments_gesture: "Geste commercial",
  b2b_deferred_payment_block: "Blocage du prélèvement",
  b2b_collection_means: "Moyen d'encaissement",
  b2b_in_house_payers: "Restaurants maison",
  collection_test: "Prélèvement d'essai",
  lfc_price_limits: "Limites de prix",
  b2b_late_fee: "Surtaxe de retard",
  b2b_alerts: "Alertes",
  b2b_order_waivers: "Dérogations d'heure limite",
  lfc_product_limit_override: "Passer outre la limite d'un produit",
  b2b_feature_access: "Accès aux fonctionnalités",
  b2b_client_notes: "Notes du commercial",
  b2b_settings: "Réglages plateforme",
  lfc_site_settings: "Sites",
  lfc_legal: "Légal",
  lfc_operations: "Opérations datées",
  lfc_order_gifts: "Cadeaux de commande",
  lfc_order_settings: "Heure limite et annulation des commandes",
  lfc_order_opening: "Ouverture des commandes",
  lfc_loyalty: "Fidélité",
  lfc_made_to_order: "Articles sur mesure",
  lfc_suggestions: "Suggestions de la boutique",
  shop_vitrine: "Webhook de la vitrine (retiré)",
  shop_bundles: "Formules",
  lfd_webhooks: "Webhooks",
  staff_access: "Équipe et accès",
  staff_notifications: "Notifications internes",
  staff_notice_audiences: "Destinataires des avis",
  mail_templates: "Modèles d'e-mails",
  mail_sends: "Suivi des e-mails",
  card_payments: "Paiements par carte",
  pay_link_test: "Lien de paiement d'essai",
  ops_health: "Santé de l'écosystème",
  ops_post_deploy: "Opérations après déploiement",
  activity: "Journal d'activité",
  exports: "Export des ventes",
  events: "Événements",
  folie_shop_catalogue: "Folie Shop — Catalogue",
  folie_shop_stock: "Folie Shop — Stock",
  folie_shop_purchasing: "Folie Shop — Achats",
  folie_shop_stock_value: "Folie Shop — Valeur du stock",
  folie_event_programme: "Folie Events — Programme",
  folie_event_settings: "Folie Events — Réglages",
  folie_event_guests: "Folie Events — Inscrits",
  folie_event_door: "Folie Events — Porte",
  payment_accounts: "Comptes d'encaissement",
  folie_event_refunds: "Folie Events — Remboursements",
  folie_event_fiscal: "Folie Events — Journal des ventes et export fiscal",
  seating_plans: "Plan de table",
  seating_allergies: "Plan de table — Allergies",
  folie_event_messages: "Folie Events — Messages aux inscrits",
  folie_event_legal: "Folie Events — Textes légaux",
  folie_event_keys: "Folie Events — Clés des billets",
  invoicing_v1_conversion: "Conversion des factures v1 (retirée)",
};

// ─────────────────────────────────────────────────────────────────────────────
// Le catalogue
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Le niveau le plus haut accordé par un rôle sur une ressource. Absent = aucun
 * accès. **`write` implique `read`** : on ne modifie pas ce qu'on ne voit pas.
 */
export type RoleGrants = Partial<Readonly<Record<StaffResource, StaffAction>>>;

/**
 * La matrice, après le découpage par outil. Ce qui mérite d'être rappelé ici,
 * parce qu'on le relira en modifiant ce tableau :
 *
 * - **`staff_access` n'est ouvert qu'à `admin`** — accorder des droits est le
 *   seul geste qui permet de s'en accorder.
 * - **`dev` ne lit pas les données clients** — un rôle « technique » qui voit
 *   tout est un `admin` qui n'ose pas dire son nom. Le diagnostic ponctuel passe
 *   par une dérogation, qui laisse une trace.
 * - **`comptabilite` ne lit pas `b2b_growth`** — le pipeline commercial n'est
 *   pas de la donnée comptable.
 * - **`pim_channels` n'est ouvert qu'à `admin`** — c'est le droit de DIFFUSER,
 *   et il est irréversible pour le client là où l'édition ne l'est pas. Il était
 *   inclus dans `catalog:write` : qui pouvait corriger une faute de frappe
 *   pouvait pousser tout le catalogue chez tous les canaux.
 * - **`b2b_pricing` et `lfc_catalog` sont en écriture pour `commercial`** — la
 *   correction que ce découpage existe pour rendre possible. La tarification
 *   dormait dans `settings: read` et le catalogue vendu dans `catalog: read` :
 *   le commercial ne pouvait ni poser une règle de prix, ni valider ce qui
 *   entre en vente. C'étaient pourtant ses deux gestes.
 * - **`activity` n'est ouvert qu'à `admin`** — le journal traverse tous les
 *   modules, donc l'ouvrir à un rôle métier lui donnerait à voir l'activité des
 *   autres par la bande. Élargir plus tard est facile ; reprendre un accès déjà
 *   donné ne l'est pas.
 * - **`pim_tax` est en écriture pour `comptabilite`** — un taux de TVA est une
 *   décision comptable, pas un choix d'assortiment. Et `pim_channels` ne l'est
 *   pas : poser un taux juste au référentiel suffit, le publieur n'a plus qu'à
 *   réconcilier. C'est exactement la phrase que l'ancienne ressource `catalog`
 *   ne permettait pas d'écrire, faute de séparer éditer et diffuser.
 * - **`staff_notifications` est ouvert à TOUS les rôles** — la cloche du
 *   back-office n'est pas un privilège, c'est la façon dont on apprend qu'il
 *   s'est passé quelque chose. Elle était sous `support`, donc réservée à ceux
 *   qui traitent les demandes clients : les autres ne recevaient rien.
 *
 * ⚠️ **Personne ne perd un accès qu'il avait**, sauf là où c'est le but :
 * `pim_channels` se referme sur `admin` (il était ouvert à qui avait
 * `catalog:write`, c'est-à-dire au seul `admin` déjà), et rien d'autre ne se
 * resserre. Tout le reste est un élargissement ou une reconduction.
 *
 * 🔴 **Une GRAINE, plus une source ni un miroir** (2026-10-01,
 * `documentation/livraisons/droits/droits-par-geste.md`, DG-D5 et 5.2). Le
 * runtime ne la lit plus : une fiche résout ses droits par la définition de
 * son rôle en base (`staff_users.role_key` est `NOT NULL`). Elle ne sert qu'à
 * semer une base vierge : celle des e2e à chaque remise à zéro, et une base de
 * dev quand on lance `db:seed:roles` à la main (`legacyRoleSeeds`, 2026-10-07). Ce qu'un rôle de
 * PRODUCTION accorde se règle à l'écran (`/admin/staff-roles`), et ce
 * tableau ne le dit pas.
 *
 * Les droits par geste du 2026-10-01 y sont posés comme la bascule les a
 * posés en base (migration `20261001130200`) : chaque rôle qui tenait
 * `b2b_orders` tient le plan, la fiche, le colisage et le retrait au même
 * niveau ; `b2b_orders:write` donne `b2b_place_order:write` ;
 * `b2b_companies` donne `delivery_procedures` au même niveau. Le réglage
 * visé (feuille `tableau-droits-livraison.md`) se fait à l'écran, pas ici.
 */
export const ROLE_GRANTS: Readonly<Record<StaffRole, RoleGrants>> = {
  admin: {
    pim_catalog: "write",
    pim_channels: "write",
    pim_settings: "write",
    pim_tax: "write",
    // L'administrateur seul (2026-10-20, plan de la matrice des allergènes) :
    // en production, accordée à l'écran. `write` n'ouvre rien de plus, mais
    // l'administrateur tient tout (invariant de `resolveStaffPermissions`).
    allergen_matrix: "write",
    b2b_companies: "write",
    b2b_orders: "write",
    b2b_place_order: "write",
    // La graine seule (2026-10-12, plan d'annulation C3.8) : en production,
    // le geste s'accorde à l'écran.
    b2b_cancel_order: "write",
    // La graine seule : en production, le geste s'accorde à l'écran.
    b2b_offer_order: "write",
    // La graine seule (2026-10-25, plan E6b) : en production, le geste
    // s'accorde à l'écran.
    b2b_orders_shortfall: "write",
    // La graine seule (2026-11-21, plan du visa) : en production, accordée à
    // l'écran.
    b2b_order_review: "write",
    production_plan: "write",
    production_count_stop: "write",
    production_settings: "write",
    production_worksheet: "write",
    production_packing: "write",
    // L'administrateur seul (2026-10-21, réassort R1d) : en production,
    // accordée à l'écran.
    production_resupply: "write",
    // L'administrateur seul (2026-11-16, postes du fournil, W1) : en
    // production, accordée à l'écran.
    production_workstations: "write",
    handover_counter: "write",
    // L'administrateur seul (2026-11-19, modèles de réassort, T1) : en
    // production, accordée à l'écran.
    resupply_templates: "write",
    // L'administrateur seul (2026-11-19, dépassement d'une limite de produit,
    // O2) : en production, accordée à l'écran.
    lfc_product_limit_override: "write",
    delivery_procedures: "write",
    delivery_decisions: "write",
    delivery_proofs: "write",
    b2b_counter: "write",
    // L'administrateur seul (2026-11-28, comptes du comptoir, K2) : en
    // production, accordée à l'écran.
    b2b_counter_accounts: "write",
    // `write` sur une vue en lecture seule : l'administrateur couvre tout, sans
    // trou — l'invariant qu'un test du contrat exige (2026-09-25).
    b2b_supervision: "write",
    b2b_subscriptions: "write",
    // `b2b_catalog` n'est plus semé : il est retiré (2026-10-16,
    // plan-droit-lfc-catalog.md, L2).
    lfc_catalog: "write",
    b2b_pricing: "write",
    b2b_growth: "write",
    b2b_appointments: "write",
    b2b_support: "write",
    b2b_payments: "write",
    b2b_accounting: "write",
    // L'administrateur seul (2026-12-10, espace Finance, L5) : en production,
    // accordée à l'écran.
    company_finance: "write",
    // L'administrateur seul (2026-12-12, facture libre, L4) : en production,
    // accordée à l'écran.
    manual_invoices: "write",
    // L'administrateur seul (2026-12-13, Folie Shop, catalogue) : en
    // production, accordée à l'écran.
    folie_shop_catalogue: "write",
    // L'administrateur seul (2026-12-15, Folie Shop, stock S1) : en
    // production, accordées à l'écran.
    folie_shop_stock: "write",
    folie_shop_purchasing: "write",
    folie_shop_stock_value: "write",
    // L'administrateur seul (2026-12-17, Folie Event, E1.0) : en production,
    // accordées à l'écran.
    folie_event_programme: "write",
    folie_event_settings: "write",
    // L'administrateur seul (2026-12-18, Folie Event, E2.0) : en production,
    // accordée à l'écran.
    folie_event_guests: "write",
    // L'administrateur seul (2026-12-18, Folie Event, E3.0) : en production,
    // accordée à l'écran.
    folie_event_door: "write",
    // L'administrateur seul (2026-12-19, Folie Event, E4.0) : en production,
    // accordée à l'écran.
    payment_accounts: "write",
    // L'administrateur seul (2026-12-19, Folie Event, E5.0) : en production,
    // accordées à l'écran.
    folie_event_refunds: "write",
    folie_event_fiscal: "write",
    // L'administrateur seul (2026-12-23, plan de table, T1) : en production,
    // accordée à l'écran.
    seating_plans: "write",
    // L'administrateur seul (2026-12-23, plan de table, T3) : en production,
    // accordée à l'écran, après l'avis du juriste.
    seating_allergies: "write",
    // L'administrateur seul (2026-12-23, les outils de l'équipe, O6) : en
    // production, accordée à l'écran.
    folie_event_messages: "write",
    folie_event_legal: "write",
    folie_event_keys: "write",
    // L'administrateur seul (2026-11-29, rattrapages, P3) : en production,
    // accordée à l'écran.
    b2b_accounting_adjustments: "write",
    // L'administrateur seul (2026-11-29, validation à deux, V2) : en
    // production, accordées à l'écran.
    b2b_accounting_adjustments_approval: "write",
    b2b_accounting_adjustments_self_approval: "write",
    b2b_accounting_adjustments_gesture: "write",
    b2b_deferred_payment_block: "write",
    b2b_collection_means: "write",
    // La graine seule : en production, le geste s'accorde à l'écran.
    b2b_in_house_payers: "write",
    // L'administrateur seul (2026-10-22, plan du prélèvement d'essai) : en
    // production, accordée à l'écran.
    collection_test: "write",
    lfc_price_limits: "write",
    b2b_late_fee: "write",
    b2b_alerts: "write",
    b2b_order_waivers: "write",
    b2b_feature_access: "write",
    b2b_client_notes: "write",
    b2b_settings: "write",
    // La graine seule (2026-10-13, lot S0 des sites) : en production, ces
    // deux droits s'accordent à l'écran.
    lfc_site_settings: "write",
    lfc_order_settings: "write",
    // Graine seulement (2026-10-15, plan des CGV, C0) : en production,
    // accordée à l'écran.
    lfc_legal: "write",
    // Graine seulement (2026-10-15, plan de l'opération au commerce, Q2) : en
    // production, accordée à l'écran.
    lfc_operations: "write",
    // Graine seulement (plan des cadeaux de commande, C10) : en production,
    // accordée à l'écran.
    lfc_order_gifts: "write",
    // Graine seulement (2026-10-13, plan-reglages-commandes.md §3.5).
    lfc_order_opening: "write",
    // L'administrateur seul (Hugo, 2026-10-16) : la comptabilité ne garde pas
    // la fidélité, et les autres rôles la reçoivent à l'écran.
    lfc_loyalty: "write",
    // L'administrateur seul (Hugo, 2026-10-30, plan des articles sur mesure) :
    // en production, accordée à l'écran.
    lfc_made_to_order: "write",
    // L'administrateur seul (2026-10-18, plan des suggestions du staff, RS1) :
    // en production, accordée à l'écran.
    lfc_suggestions: "write",
    // `shop_vitrine` n'est plus semé : il est retiré, remplacé par
    // `lfd_webhooks` (Hugo, 2026-10-19).
    // L'administrateur seul (2026-10-19, plan des formules, F2a) : en
    // production, accordée à l'écran.
    shop_bundles: "write",
    // L'administrateur seul (2026-10-19, remplace `shop_vitrine`) : en
    // production, accordée à l'écran.
    lfd_webhooks: "write",
    // La graine seule (2026-10-13, réglages commerciaux) : en production,
    // ces deux droits s'accordent à l'écran.
    b2b_commercial_appointment: "write",
    b2b_commercial_alert: "write",
    // L'administrateur seul (2026-11-14, suivi commercial, S3) : en
    // production, accordée à l'écran. `write` sur une lecture seule :
    // l'administrateur couvre tout, sans trou.
    b2b_sales_oversight: "write",
    media_library: "write",
    b2b_storefront: "write",
    // Graine seulement (dev, e2e) : en production, accordée à l'écran (§5.6).
    b2b_contact: "write",
    // Graine seulement (2026-10-13) : en production, accordée à l'écran.
    b2b_request_reasons: "write",
    // `write` sur une lecture seule : l'administrateur couvre tout, sans trou.
    delivery_run_sheet: "write",
    delivery_settings: "write",
    // Graine seulement (dev, e2e) : en production, accordées à l'écran.
    delivery_availability: "write",
    delivery_fee: "write",
    delivery_rounds: "write",
    delivery_loading: "write",
    delivery_driving: "write",
    delivery_doorstep: "write",
    staff_access: "write",
    staff_notifications: "write",
    // L'administrateur seul (2026-11-22, lot P1c des liens de paiement) : en
    // production, accordée à l'écran.
    staff_notice_audiences: "write",
    // L'administrateur seul (2026-11-07, plan de l'éditeur par blocs, S4c) :
    // en production, accordée à l'écran.
    mail_templates: "write",
    // L'administrateur seul (2026-11-08, plan du suivi des e-mails, T2) : en
    // production, accordée à l'écran. `write` sur une lecture seule :
    // l'administrateur couvre tout, sans trou.
    mail_sends: "write",
    // L'administrateur seul (2026-11-10, plan M2, lot P1) : en production,
    // accordée à l'écran avant de rouvrir la boutique (§5.2, règle 8).
    card_payments: "write",
    // L'administrateur seul (2026-11-24, le lien de paiement d'essai) : en
    // production, accordée à l'écran.
    pay_link_test: "write",
    ops_health: "write",
    // Graine seulement (dev, e2e) : en production, accordée à l'écran
    // (plan des opérations après déploiement, § 7.9).
    ops_post_deploy: "write",
    // `write` alors qu'aucune route ne le vérifiera jamais — le journal est
    // append-only, alimenté par les handlers. C'est le prix de l'invariant qui
    // compte le plus : `admin` couvre TOUT, sans trou. Un `read` ici ferait de
    // l'administrateur le premier rôle incomplet, et c'est ce qu'un test
    // vérifie explicitement.
    activity: "write",
    // L'administrateur seul (2026-11-23, plan de l'export des ventes, E2) : en
    // production, accordée à l'écran.
    exports: "write",
    // L'administrateur seul (2026-11-24, plan des événements, E1) : en
    // production, accordée à l'écran.
    events: "write",
    // `invoicing_v1_conversion` n'est plus semé : il est retiré (B8).
  },
  commercial: {
    b2b_companies: "write",
    // `write` depuis la saisie assistée : le commercial prend les commandes au
    // téléphone, c'est son métier. L'attestation de retrait au comptoir
    // (`POST /admin/handover/:token`) n'est plus sous ce droit : elle est sous
    // `handover_counter` depuis le 2026-10-01 (DG3, `HandoverController`,
    // vérifié le 2026-10-07), que le commercial tient plus bas au même
    // niveau — celui qui prend la commande est souvent celui qui remet le sac.
    // Ce droit ne couvre TOUJOURS PAS la modification d'une commande passée :
    // aucune route ne l'expose, et ce sont les avenants qui la porteront.
    b2b_orders: "write",
    // Les gestes sortis de `b2b_orders` le 2026-10-01, reçus par la bascule.
    b2b_place_order: "write",
    // Viser les commandes passées par un client pro (plan du visa) : graine
    // seulement, en production accordée à l'écran.
    b2b_order_review: "write",
    // `read` : depuis la sortie de l'arrêt du plan (2026-10-06), aucune route
    // n'exige `production_plan:write` (vérifié le 2026-10-12) — la graine ne
    // l'accorde plus. L'arrêt a son propre droit, que la graine reconduit.
    production_plan: "read",
    production_count_stop: "write",
    production_settings: "read",
    production_worksheet: "write",
    production_packing: "write",
    handover_counter: "write",
    // Sortie de `b2b_companies`, au même niveau.
    delivery_procedures: "write",
    // « À décider » et sa notification, sortis de `b2b_companies` le
    // 2026-10-02 ; la preuve de livraison, sortie de `b2b_orders` le même
    // jour. Graine seulement : en base, l'accord se fait à l'écran.
    delivery_decisions: "write",
    delivery_proofs: "read",
    // Qui commande pour un pro garde le Comptoir, qui en est une porte de plus
    // (2026-09-25) : personne ne perd la saisie que `afa81ae34` lui ouvrait.
    b2b_counter: "read",
    b2b_subscriptions: "write",
    // 🔴 Les deux droits que le découpage lui DONNE, et qui motivaient tout.
    // Il négocie un prix et valide ce qui entre en vente — c'est son métier, et
    // il ne pouvait ni l'un ni l'autre : la tarification dormait dans
    // `settings: read`, et le catalogue vendu dans `catalog: read`.
    lfc_catalog: "write",
    // Sans les LIMITES : `lfc_price_limits` n'est pas à lui (Hugo, 2026-09-26). Il
    // voit la limite pro sur le tableau qu'il lit déjà, il ne la pose plus.
    b2b_pricing: "write",
    b2b_growth: "write",
    b2b_appointments: "write",
    b2b_support: "write",
    b2b_payments: "read",
    b2b_alerts: "write",
    // C'est lui qui décroche quand un client appelle en retard, et lui qui sait
    // s'il reste de la place — aucune capacité écrite ne le dit à sa place.
    b2b_order_waivers: "write",
    // Il LIT l'accès aux fonctionnalités, il ne le règle pas (2026-09-14) : il
    // doit pouvoir dire à un client si la boutique est ouverte, mais ouvrir ou
    // couper la vente en ligne reste une décision d'administrateur.
    b2b_feature_access: "read",
    // Les notes papier de la commerciale : elle les écrit (Hugo, 2026-09-15).
    b2b_client_notes: "write",
    b2b_settings: "read",
    // Lisent l'heure limite, l'annulation et l'ouverture comme ils les
    // lisaient par `b2b_settings` (plan-reglages-commandes.md §3.5, Q3, Q5).
    // Graine seulement : en production, accordées à l'écran.
    lfc_order_settings: "read",
    lfc_order_opening: "read",
    // Il VOIT le référentiel, il n'y touche pas. C'est exactement la séparation
    // que le découpage rend exprimable : avant, le même mot désignait le
    // référentiel et le catalogue vendu.
    pim_catalog: "read",
    pim_tax: "read",
    // Il gardait la feuille de route par `b2b_orders` : elle a son droit depuis
    // le 2026-09-29, il la lit toujours (Hugo, Q8).
    delivery_run_sheet: "read",
    staff_notifications: "write",
  },
  comptabilite: {
    b2b_companies: "read",
    // L'entité juridique émettrice est SON écran : c'est elle qui reçoit l'ICS
    // de la Banque de France et qui sait vers quel compte l'argent doit arriver.
    // Aucun autre rôle que l'administrateur ne l'obtient, pas même le
    // commercial — il n'a rien à faire de l'identifiant créancier.
    b2b_accounting: "write",
    // Suspendre le prélèvement d'un client est SA décision, et à elle seule
    // avec l'administrateur (Hugo, 2026-09-25) — pas au commercial.
    b2b_deferred_payment_block: "write",
    // Poser les limites de prix, pro et publiques : c'est elle qui les tient
    // (Hugo, 2026-09-26), et pas le commercial qui négocie au-dessus.
    lfc_price_limits: "write",
    // Régler la surtaxe de retard : un montant facturé, sorti des réglages de
    // la plateforme pour elle (Hugo, 2026-09-29).
    b2b_late_fee: "write",
    b2b_orders: "write",
    // Reçus par la bascule du 2026-10-01, comme tout rôle qui tenait
    // `b2b_orders:write` — le colisage compris (DG-Q3 : Hugo le retire à
    // l'écran s'il le veut).
    b2b_place_order: "write",
    // `read` : depuis la sortie de l'arrêt du plan (2026-10-06), aucune route
    // n'exige `production_plan:write` (vérifié le 2026-10-12) — la graine ne
    // l'accorde plus. L'arrêt a son propre droit, que la graine reconduit.
    production_plan: "read",
    production_count_stop: "write",
    production_settings: "read",
    production_worksheet: "write",
    production_packing: "write",
    handover_counter: "write",
    delivery_procedures: "read",
    // Même reconduction que pour le commercial : elle commandait pour un pro
    // depuis le Comptoir, elle le peut toujours (2026-09-25).
    b2b_counter: "read",
    b2b_subscriptions: "read",
    lfc_catalog: "read",
    b2b_pricing: "read",
    b2b_payments: "write",
    b2b_settings: "read",
    // Lisent l'heure limite, l'annulation et l'ouverture comme ils les
    // lisaient par `b2b_settings` (plan-reglages-commandes.md §3.5, Q3, Q5).
    // Graine seulement : en production, accordées à l'écran.
    lfc_order_settings: "read",
    lfc_order_opening: "read",
    pim_catalog: "read",
    // Poser un taux et le corriger. **Pas** le pousser vers un canal —
    // `pim_channels` n'est pas à elle, et c'est précisément ce que l'ancienne
    // ressource `catalog` ne permettait pas de dire.
    //
    // Ce commentaire annonçait « le seul `write` de la comptabilité en dehors
    // des commandes » : c'est faux, et ça l'était déjà. `b2b_payments: "write"`
    // ouvre `POST`/`PUT`/`DELETE .../mandate` — poser un mandat SEPA, en
    // déposer la preuve, le révoquer. Un compte de ce qui est ouvert n'a pas le
    // droit d'être approximatif : c'est ce qu'on relit pour savoir si un rôle
    // est trop large.
    pim_tax: "write",
    staff_notifications: "write",
  },
  /**
   * **La communication** — le fonds d'images, et rien d'autre à écrire.
   *
   * 🔴 `media_library: "write"` est sa raison d'être : déposer, taguer,
   * décrire, retirer. C'est le métier que la médiathèque a rendu visible —
   * alimenter et taguer n'est pas rédiger une fiche.
   *
   * ⚠️ `pim_catalog: "read"` **n'est pas une largesse**, c'est ce qui rend le
   * fonds utilisable : le panneau « voir où sert cette image » liste les
   * fiches et les familles qui la portent, et ses liens y mènent. Sans ce
   * droit, on saurait qu'une image sert sans pouvoir aller voir — donc sans
   * pouvoir décider de la remplacer. En LECTURE seule : la communication ne
   * modifie aucune fiche.
   *
   * ⚠️ Et il n'a **pas** `pim_channels` : voir le référentiel n'est pas le
   * diffuser. C'est la découpe qui compte le plus de toutes, et elle vaut
   * aussi ici.
   */
  communication: {
    media_library: "write",
    // Composer la vitrine est son métier au même titre qu'illustrer
    // (boutique-rayon-layout.md, D7 — Hugo, 2026-09-24).
    b2b_storefront: "write",
    pim_catalog: "read",
    staff_notifications: "write",
  },
  /**
   * **Le vendeur de comptoir** — le Comptoir et la passation, rien d'autre
   * (`documentation/comptoir/architecture-commande-au-comptoir.md`).
   *
   * 🔴 Pas `b2b_companies` : c'est tout l'objet du rôle. Il voit d'un client
   * ce qu'il faut pour lui vendre — `b2b_counter:read` — et non sa fiche.
   *
   * ⚠️ `b2b_orders:write` emporte `GET /admin/orders` pour toutes les sociétés,
   * le bon PDF et le rappel de retrait : c'est son métier, il sert la file de
   * tous les clients. Cette file (`comptoir/retrait`) ne lui est plus ouverte
   * par ce droit, mais par `handover_counter`, qu'il tient aussi — l'écran et
   * l'API, depuis le 2026-10-01 (DG3, vérifié le 2026-10-07).
   */
  comptoir: {
    b2b_counter: "read",
    b2b_orders: "write",
    // Reçus par la bascule du 2026-10-01.
    b2b_place_order: "write",
    // `read` : depuis la sortie de l'arrêt du plan (2026-10-06), aucune route
    // n'exige `production_plan:write` (vérifié le 2026-10-12) — la graine ne
    // l'accorde plus. L'arrêt a son propre droit, que la graine reconduit.
    production_plan: "read",
    production_count_stop: "write",
    production_settings: "read",
    production_worksheet: "write",
    production_packing: "write",
    handover_counter: "write",
    // Le comptoir prépare les départs : il lit la feuille de route, la flotte
    // et le point de départ ; il ne les règle pas (Hugo, 2026-09-29, Q7).
    delivery_run_sheet: "read",
    delivery_settings: "read",
    // Il compose aussi les tournées (Hugo, 2026-09-29, Q12) : lecture et écriture.
    delivery_rounds: "write",
    // Il déclare les sacs et charge les véhicules (Hugo, 2026-09-29, Q21).
    delivery_loading: "write",
    staff_notifications: "write",
  },
  support: {
    b2b_companies: "read",
    b2b_orders: "read",
    // Reçus par la bascule du 2026-10-01, au même niveau — en lecture.
    production_plan: "read",
    production_worksheet: "read",
    production_packing: "read",
    handover_counter: "read",
    delivery_procedures: "read",
    b2b_subscriptions: "read",
    b2b_appointments: "write",
    b2b_support: "write",
    // Reconduit de `b2b_orders:read` le 2026-09-29 (Hugo, Q8) : le support
    // répond « où en est ma livraison ».
    delivery_run_sheet: "read",
    staff_notifications: "write",
  },
  dev: {
    // **`dev` ne lit pas les données clients** — un rôle « technique » qui voit
    // tout est un `admin` qui n'ose pas dire son nom. Le diagnostic ponctuel
    // passe par une dérogation, qui laisse une trace.
    pim_catalog: "read",
    pim_tax: "read",
    b2b_settings: "read",
    // Lisent l'heure limite, l'annulation et l'ouverture comme ils les
    // lisaient par `b2b_settings` (plan-reglages-commandes.md §3.5, Q3, Q5).
    // Graine seulement : en production, accordées à l'écran.
    lfc_order_settings: "read",
    lfc_order_opening: "read",
    // `read` et pas `write` : OPS est en lecture seule en v1 (il observe, il
    // n'agit pas). Le jour où des actions murées arrivent, ce droit sera le
    // premier à devoir être re-décidé — pas élargi par habitude.
    ops_health: "read",
    staff_notifications: "write",
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Les dérogations
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Ce qu'une dérogation fait à une permission. L'absence de ligne vaut « hérite »
 * — on ne stocke que l'écart, comme pour les feature flags.
 */
export const staffOverrideEffectSchema = z.enum(["allow", "deny"]);
export type StaffOverrideEffect = z.infer<typeof staffOverrideEffectSchema>;

/**
 * Un écart au rôle, pour une personne. Répond au besoin réel du terrain — « Marc
 * est commercial **mais** il gère aussi les relances », « Léa est commerciale
 * **sauf** qu'elle ne touche pas aux prospects » — sans inventer un rôle sur
 * mesure par cas particulier.
 */
export const staffOverrideSchema = z.object({
  resource: staffResourceSchema,
  action: staffActionSchema,
  effect: staffOverrideEffectSchema,
});
export type StaffOverride = z.infer<typeof staffOverrideSchema>;

/**
 * Réduit une liste de dérogations à **au plus une par permission**, le refus
 * l'emportant sur l'autorisation.
 *
 * Sans ça, deux règles divergent : la base ne peut stocker qu'une ligne par
 * couple (contrainte d'unicité), donc « la dernière gagne », tandis que
 * {@link resolveStaffPermissions} fait gagner le refus. On validerait alors un
 * état, et on en écrirait un autre. Normaliser **une fois**, au goulot, évite
 * d'avoir à choisir laquelle des deux lectures est la vraie.
 */
export function dedupeStaffOverrides(
  overrides: readonly StaffOverride[],
): readonly StaffOverride[] {
  const byPermission = new Map<StaffPermission, StaffOverride>();
  for (const override of overrides) {
    const key = staffPermission(override.resource, override.action);
    const kept = byPermission.get(key);
    // Le refus l'emporte, quel que soit l'ordre d'arrivée.
    if (kept === undefined || override.effect === "deny") {
      byPermission.set(key, override);
    }
  }
  return [...byPermission.values()];
}

// ─────────────────────────────────────────────────────────────────────────────
// La résolution
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Toutes les permissions du catalogue, dans un ordre stable (ressource, puis
 * action) — ressources retirées EXCLUES : ce que le sommet tient, et le seul
 * ensemble que la résolution peut rendre.
 */
export const ALL_STAFF_PERMISSIONS: readonly StaffPermission[] = GRANTABLE_STAFF_RESOURCES.flatMap(
  (resource) => staffActionSchema.options.map((action) => staffPermission(resource, action)),
);

/**
 * L'effectif d'une personne. **Pure et déterministe** : ni base, ni réseau, ni
 * horloge — c'est la brique qu'on n'aura jamais à déboguer en production.
 *
 * Deux implications se propagent, et elles sont duales :
 * - **autoriser l'écriture autorise la lecture** ;
 * - **refuser la lecture refuse l'écriture** — sinon on garderait le droit de
 *   modifier une page qu'on n'a pas le droit d'ouvrir.
 *
 * **Le refus l'emporte** sur l'autorisation, quelle qu'en soit la source.
 *
 * @returns les permissions accordées, triées — comparable et sérialisable tel quel.
 */
export function resolveStaffPermissions(
  role: StaffRole,
  overrides: readonly StaffOverride[] = [],
): readonly StaffPermission[] {
  return resolvePermissionsFromGrants(ROLE_GRANTS[role], overrides);
}

/**
 * La même résolution, à partir des **droits** plutôt que du nom d'un rôle.
 *
 * C'est le pivot qui rend un rôle définissable en base : `ROLE_GRANTS` cesse
 * d'être la seule source possible de droits, sans que rien ne change pour les
 * rôles du catalogue (sept au 2026-10-07, `staffRoleSchema`) —
 * {@link resolveStaffPermissions} y délègue, à l'identique. Aucun appelant
 * n'a bougé.
 *
 * Elle reste **pure et déterministe** : ni base, ni réseau, ni horloge.
 *
 * @returns les permissions accordées, triées — comparable et sérialisable tel quel.
 */
export function resolvePermissionsFromGrants(
  grants: RoleGrants,
  overrides: readonly StaffOverride[] = [],
): readonly StaffPermission[] {
  const granted = new Set<StaffPermission>(expandGrants(grants));
  // Une dérogation sur une ressource retirée est lue, jamais appliquée — ni
  // pour accorder, ni pour refuser (`RETIRED_STAFF_RESOURCES`).
  const live = overrides.filter((entry) => !isRetiredStaffResource(entry.resource));

  for (const override of live.filter((entry) => entry.effect === "allow")) {
    for (const permission of implied(override.resource, override.action)) {
      granted.add(permission);
    }
  }
  for (const override of live.filter((entry) => entry.effect === "deny")) {
    for (const permission of deniedBy(override.resource, override.action)) {
      granted.delete(permission);
    }
  }
  return ALL_STAFF_PERMISSIONS.filter((permission) => granted.has(permission));
}

/** Vrai si l'effectif couvre cette permission. Le seul test que le code applicatif écrit. */
export function hasStaffPermission(
  permissions: readonly StaffPermission[],
  required: StaffPermission,
): boolean {
  return permissions.includes(required);
}

// ─────────────────────────────────────────────────────────────────────────────
// Ce que le front consomme
// ─────────────────────────────────────────────────────────────────────────────

/**
 * La réponse de `GET /admin/me` — **le seul point** par lequel un écran apprend
 * ce qu'il a le droit de montrer.
 *
 * Un seul point, pour que le jour où le calcul des droits change — les rôles
 * définis en base, par exemple —, on change qui répond à cette question, pas un
 * écran.
 *
 * Le `role` n'est là que pour être **affiché**. Un écran qui teste
 * `role === "admin"` pour décider quoi montrer est un écran qu'il faudra rouvrir
 * au prochain rôle : seules les `permissions` répondent.
 */
export interface StaffMeView {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  /**
   * La clé du rôle qui a résolu les droits — `superadmin` pour la fiche de
   * secours (`plan-roles-lus-en-base.md` §3.4). Une chaîne : un rôle créé à
   * l'écran n'est pas dans l'union `StaffRole`.
   */
  readonly role: string;
  /** Son libellé, lu dans la définition — ce que l'en-tête affiche. */
  readonly roleLabel: string;
  readonly permissions: readonly StaffPermission[];
  /**
   * Les préférences de navigation de la personne, **défauts déjà appliqués**.
   * Jamais `null` : chaque écran déciderait sinon pour son compte de ce que
   * « rien de choisi » veut dire, et ils divergeraient.
   */
  readonly navPrefs: StaffNavPreferences;
}

/** Développe la matrice d'un rôle en permissions atomiques. */
function expandGrants(grants: RoleGrants): readonly StaffPermission[] {
  return GRANTABLE_STAFF_RESOURCES.flatMap((resource) => {
    const action = grants[resource];
    return action === undefined ? [] : implied(resource, action);
  });
}

/** Ce qu'accorder `action` accorde vraiment : `write` traîne `read` avec lui. */
function implied(resource: StaffResource, action: StaffAction): readonly StaffPermission[] {
  return action === "write"
    ? [staffPermission(resource, "read"), staffPermission(resource, "write")]
    : [staffPermission(resource, "read")];
}

/** Ce que refuser `action` refuse vraiment : perdre `read`, c'est perdre `write`. */
function deniedBy(resource: StaffResource, action: StaffAction): readonly StaffPermission[] {
  return action === "read"
    ? [staffPermission(resource, "read"), staffPermission(resource, "write")]
    : [staffPermission(resource, "write")];
}
