#!/usr/bin/env node
/**
 * Gate : **un bloc n'importe un autre bloc que s'il en a le droit.**
 *
 * Aujourd'hui, ce qui empêche le PIM d'importer le moteur de prix du B2B, c'est
 * le **réseau** : les deux vivent dans deux processus. Le jour où ils se
 * rejoignent (cf. `documentation/ops/qui-lit-quelle-table.md`, étape
 * B2), ce mur disparaît — et rien ne le remplace tout seul. En six mois,
 * quelqu'un écrit l'import qui traverse, personne ne le voit en revue, et le
 * monolithe modulaire devient une god app.
 *
 * Ce gate est le mur de remplacement. Il est posé **avant** la fusion (étape
 * B1) et pas après, parce qu'un mur qu'on ajoute une fois la brèche ouverte ne
 * ferme plus rien : il ne fait que constater.
 *
 * Ce qu'il vérifie, et rien d'autre : un fichier d'un bloc n'importe un fichier
 * d'un autre bloc que si la matrice l'autorise. Il ne dit rien de la qualité de
 * l'import, ni de son sens — seulement de sa **direction**.
 *
 * Usage : `pnpm gate context-boundaries` (branché en CI).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { importsIn, resolveRelative } from "./lib/import-specifiers.mjs";
import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = process.cwd();
const SRC = "apps/lfd-api/src";

/**
 * **À quel bloc appartient chaque dossier de premier niveau.**
 *
 * C'est la seule donnée à tenir à jour : le jour où `pim/` arrive, une ligne
 * suffit. Un dossier absent de cette table fait **échouer** le gate plutôt que
 * d'être ignoré — un nouveau contexte doit choisir son camp, pas se glisser
 * entre les mailles.
 */
const BLOCK_OF = {
  // ▸ LE SOCLE PARTAGÉ — il dit qui est qui et qui peut quoi.
  staff: "staff",

  // ▸ LA PLATEFORME MARCHANDE.
  lafoliecoffee: "lafoliecoffee",

  // ▸ LE RÉFÉRENTIEL — arrivé en B2c, avec sa base et ses canaux.
  pim: "pim",

  // ▸ LA MÉDIATHÈQUE — le fonds d'images, sorti du référentiel le 2026-09-23.
  //   Les fiches en portent, les familles aussi, la vitrine en portera : aucun
  //   d'eux ne la possède. Elle implémente `pim/channels/media/` — ce dont le
  //   référentiel a besoin pour décrire les images qu'il affiche — et
  //   n'atteint rien d'autre du référentiel.
  media: "media",

  // ▸ LES ALLERGÈNES — la liste, et elle seule (décidé par Hugo le 2026-12-22,
  //   `documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`). Deux
  //   usages, les fiches produit et le plan de table : elle n'est à aucun des
  //   deux. Ce qu'un produit contient reste au référentiel.
  allergens: "allergens",

  // ▸ LE FOURNIL — ce qu'on fabrique, dans son schéma à lui. Il ne connaît une
  //   commande que par un identifiant opaque et un snapshot ; le commerce le
  //   sert par le canal que la production publie (`channels/commerce/`).
  production: "production",

  // ▸ LA REMISE — le transfert de garde, au comptoir comme sur le pas d'une
  //   porte. Sorti du fournil le 2026-09-10 : sa clé d'identité est la
  //   COMMANDE, sans journée ni clôture, là où la production est en forme de
  //   jour. Il déclare `channels/commerce/` (ce que le commerce lui sert) et
  //   implémente `production/channels/handover/` (ce que le fournil lui
  //   demande) — le seul bloc du dossier à faire les deux.
  handover: "handover",

  // ▸ LA LIVRAISON — la flotte, le départ des tournées, puis les tournées
  //   elles-mêmes (2026-09-29, `preparer-la-tournee.md`, lot 2). Ses
  //   tables vivent dans SON schéma, `delivery`, depuis la migration
  //   `20260930140000_la_livraison_a_son_schema` (Q10 révisée, vérifié le
  //   2026-10-07) ; son code ici. Elle DÉCLARE `channels/commerce/` — ce que
  //   le commerce lui sert : commandes, carnet d'adresses, points de départ… —
  //   et `channels/handover/` — ce qu'elle demande au retrait, et les faits
  //   qu'elle lui publie. Elle n'atteint que le socle, la plateforme et deux
  //   canaux d'autrui : `production/channels/delivery/` (elle écoute la
  //   clôture du fournil) et `packing/channels/delivery/` (elle implémente ce
  //   que le colisage déclare) — `ALLOWED` et `PORT_SURFACE` ci-dessous,
  //   vérifié le 2026-10-07.
  delivery: "delivery",

  // ▸ LE COLISAGE — le poste qui met les commandes au bac (2026-10-04,
  //   `documentation/colisage/colisage.md`, §12–§13, lot K1). Sa
  //   clé est la commande et le bac, pas la journée. Il reçoit les faits du
  //   fournil par la boîte d'envoi, dans la forme que le fournil DÉCLARE
  //   (`production/channels/packing/`), et n'atteint rien d'autre que le socle
  //   et la plateforme. Personne ne l'importe : il publie, il ne se lit pas.
  packing: "packing",

  // ▸ LES E-MAILS — le service que tous les blocs consomment (2026-11-06,
  //   `documentation/mail/plan-service-e-mails.md`, C1–C2). Il
  //   n'a pas de métier propre : il reçoit des demandes, compose, envoie et
  //   garde le suivi. Tous les blocs métier l'atteignent par
  //   `mail/channels/` SEULEMENT ; lui n'atteint que le socle (l'autorisation
  //   de l'éditeur) et la plateforme.
  mail: "mail",

  // ▸ L'ENCAISSEMENT (`payment/`, décidé par Hugo le 2026-11-22 ;
  //   `documentation/payment/les-liens-de-paiement.md`).
  //   Sans métier propre, comme `mail` : il encaisse et rembourse pour
  //   un sujet opaque, agnostique de l'application et du moyen — la carte
  //   (`payment/card/`) aujourd'hui. Il déclare un canal qu'un autre bloc
  //   implémente (`channels/subjects/`), comme `production/channels/commerce/`.
  //   Le commerce l'atteint par `payment/channels/` SEULEMENT.
  payment: "payment",
  // ▸ LE PANIER (2026-11-20, `documentation/commandes/le-panier.md`).
  //   Son schéma `cart`, sans clé étrangère. Le commerce l'atteint par
  //   `shop-cart/channels/` SEULEMENT ; lui n'importe que la plateforme.
  "shop-cart": "shop-cart",
  // ▸ LES PANIERS RÉCURRENTS (`documentation/commandes/paniers-recurrents/
  //   commandes/paniers-recurrents/les-paniers-recurrents.md`). Son schéma `recurring`, sans clé
  //   étrangère. Il DÉCLARE ce dont il a besoin (`channels/commerce/`) et le
  //   commerce l'implémente ; `recurring → lafoliecoffee` reste INTERDIT.
  recurring: "recurring",
  // ▸ LES ÉVÉNEMENTS (`documentation/evenements/les-evenements.md`). Son
  //   schéma `events`, sans clé étrangère qui sort. Transverse aux
  //   applications : il n'importe que le socle, la plateforme et un canal du
  //   fournil. Il DÉCLARE `channels/commerce/`, que le commerce implémente ;
  //   `events → lafoliecoffee` reste INTERDIT.
  events: "events",
  // ▸ LA SOCIÉTÉ QUI VEND ET ENCAISSE
  //   (`documentation/comptabilite/facturation/plan-legal-entities.md`, § 2.1).
  //   L'entité émettrice, son compte créancier et le gel du titulaire. Il
  //   n'importe que le socle (qui propose, qui confirme) et la plateforme ;
  //   les blocs qui le lisent passent par `legal-entities/channels/`.
  "legal-entities": "legal-entities",
  // ▸ LA FACTURE (`documentation/comptabilite/facturation/le-bloc-invoicing.md`,
  //   § 2). Émet factures et avoirs pour qui le demande, sans métier propre.
  //   Il n'atteint que le socle, la plateforme et les canaux de la société
  //   et de l'encaissement ; le commerce l'atteint par `invoicing/channels/`
  //   SEULEMENT.
  invoicing: "invoicing",
  // ▸ LA FOLIE SHOP — la seconde application, textile et goodies
  //   (`documentation/folie-shop/le-catalogue.md`, § 2–3). Son schéma
  //   `folie_shop`, ses routes sous `/folie-shop`, aucune clé étrangère qui
  //   entre ou sort : le bloc doit pouvoir partir dans sa propre application.
  //   Il n'atteint que le socle, la plateforme et les canaux de la
  //   médiathèque ; seule la racine l'importe.
  "folie-shop": "folie-shop",
  // ▸ FOLIE EVENT — la billetterie événementielle
  //   (`documentation/folie-event/concept.md`, § 7). Extractible comme la
  //   Folie Shop ; distincte de `events`, qui range les journées d'event du
  //   fournil. Seule la racine l'importe.
  "folie-event": "folie-event",
  // ▸ LE PLAN DE TABLE — salles, tables, convives, pour un sujet opaque
  //   (`documentation/folie-event/plan-de-table.md`, § 9).
  seating: "seating",

  // ▸ LES TEXTES LÉGAUX — un brouillon et des versions publiées, pour une
  //   application qui les tient (`documentation/legal/les-textes-legaux.md`).
  "legal-texts": "legal-texts",

  // ▸ LA RACINE DE COMPOSITION — le seul endroit qui a le droit de connaître
  //   tout le monde, parce que son unique travail est de relier les blocs
  //   entre eux. Personne ne l'importe en retour : un contexte qui remonte
  //   vers la racine s'est mis à dépendre de l'assemblage.
  appBootstrap: "root",

  // ▸ TECHNIQUE PURE — zéro connaissance métier.
  platform: "platform",

  // ▸ L'OUTILLAGE DE DÉVELOPPEMENT — il assemble, comme la racine, et pour la
  //   même raison : semer un corpus demande de faire tourner les VRAIS handlers
  //   de commande contre la VRAIE base. Un seed qui doublerait ce qu'il sème
  //   cesserait d'éprouver ce qu'il prétend préparer.
  //
  //   Il a donc les droits de la racine, et la même contrainte : personne ne
  //   l'importe en retour. Un contexte métier qui lirait `dev/` aurait fait de
  //   son jeu de démonstration une dépendance de production.
  dev: "root",

  // ▸ LA CARTE DE SANTÉ — il OBSERVE, il ne possède rien. N'ayant aucun métier,
  //   il n'a rien à lire chez les autres blocs : sa ligne est la plus stricte
  //   de la matrice, et personne ne l'importe en retour. C'est aussi ce qui
  //   rendra son déménagement facile le jour où il deviendra sa propre app.
  ops: "ops",
};

/**
 * **Qui a le droit d'importer qui.** Courte exprès : si elle ne tient pas en
 * cinq lignes, le découpage est faux.
 *
 * Depuis le découpage cible, un bloc **est** un dossier de premier niveau : la
 * table ci-dessus tient en cinq lignes parce que l'arborescence la dessine. Il
 * a fallu treize entrées tant que onze contextes marchands vivaient à la racine
 * — la frontière existait, mais il fallait la lire dans un fichier de gate au
 * lieu de la voir en ouvrant `src/`.
 *
 * Les deux lectures qui comptent :
 *
 * - **`staff` ne connaît personne.** S'il connaissait le B2B, on ne pourrait
 *   plus le poser devant le PIM — or c'est précisément ce qu'on veut faire ;
 * - **`platform` ne connaît aucun contexte.** Une brique technique qui sait
 *   qu'un annuaire staff existe n'est plus une brique technique.
 *
 * `root` est l'exception qui rend les autres tenables : quelqu'un doit bien
 * relier un port à son implémentation quand les deux vivent de part et d'autre
 * d'une frontière. Ce quelqu'un est la racine de composition, et elle seule —
 * c'est pourquoi aucun bloc ne la contient en retour.
 */
const ALLOWED = {
  // `mail` depuis le 2026-11-06, par son canal SEULEMENT (`PORT_SURFACE`) :
  // l'annuaire et les invitations envoient des e-mails. `mail → staff` vit
  // dans d'autres fichiers (l'autorisation de l'éditeur), comme `handover`.
  staff: new Set(["platform", "mail"]),
  // 🔴 `pim → media` n'est autorisé que par le CANAL que la médiathèque
  // déclare : le référentiel implémente « qui affiche cette image » pour ses
  // fiches et ses familles. Il ne voit rien d'autre d'elle — ni ses tables, ni
  // ses règles. Les deux blocs sont donc des DEUX CÔTÉS d'un canal, comme
  // `handover` l'était seul à l'être.
  pim: new Set(["staff", "platform", "media", "mail", "allergens"]),
  // Le socle (l'autorisation de ses routes) et la plateforme ; aucun bloc
  // métier : la liste ne sait pas qui la lit, ni qui suit ses changements.
  allergens: new Set(["staff", "platform"]),
  // 🔴 `media → pim` est autorisé pour UNE raison : la bibliothèque implémente
  // le canal que le référentiel déclare. Le sens de la flèche est celui de
  // l'IMPORT, pas celui de la donnée — c'est le PIM qui a besoin d'images.
  //
  // ⚠️ Le référentiel, lui, n'atteint PAS `media` : il déclare son port et ne
  // sait pas qui le branche. C'est `appBootstrap` qui relie.
  media: new Set(["staff", "platform", "pim", "mail"]),
  // `packing` depuis le 2026-10-21 (réassort, R3b) : par son canal SEULEMENT
  // (`PORT_SURFACE`) — le commerce lit la quantité emballée d'un réassort.
  lafoliecoffee: new Set([
    "staff",
    "pim",
    "platform",
    "production",
    "handover",
    "delivery",
    "packing",
    "mail",
    // Le bloc qui encaisse : par son canal SEULEMENT.
    "payment",
    // Le catalogue demande au panier si un article y est (2026-11-20) : par
    // son canal SEULEMENT.
    "shop-cart",
    // Le commerce implémente ce que les paniers récurrents déclarent : par
    // leur canal SEULEMENT.
    "recurring",
    // La société qui vend et encaisse : par son canal SEULEMENT.
    "legal-entities",
    // La facture : par son canal SEULEMENT.
    "invoicing",
    // Le commerce implémente ce que les événements déclarent : par leur
    // canal SEULEMENT.
    "events",
  ]),
  production: new Set(["staff", "platform", "mail"]),
  // `delivery` depuis le 2026-10-01 (a-la-porte.md, BQ) : le retrait
  // implémente ce que la livraison déclare — par son canal SEULEMENT, cf.
  // `PORT_SURFACE`.
  handover: new Set(["staff", "platform", "production", "delivery", "mail"]),
  // Le socle (l'auteur d'un geste) et la plateforme, rien d'autre : ce dont
  // elle a besoin du commerce, elle le DÉCLARE (2026-09-29).
  // Et le fournil par son canal SEULEMENT depuis le 2026-10-04 (option B) : la
  // livraison écoute la clôture ; `production → delivery` reste interdit.
  // Et le colisage par son canal SEULEMENT depuis le 2026-10-04 (K2b,
  // `colisage/colisage.md` §5) : la livraison implémente
  // `BinDesk` et lit `ContainerManagedOrders` ; `packing → delivery` reste
  // interdit.
  delivery: new Set(["staff", "platform", "production", "packing", "mail"]),
  // Le fournil par son canal SEULEMENT (`PORT_SURFACE`) ; ⚠️ `production →
  // packing` reste interdit : le fournil publie, il ne sait pas qui écoute.
  // Et le retrait par son canal SEULEMENT depuis le 2026-11-03 (Hugo, option
  // b) : le colisage écoute `handover.handed_over` pour sortir de sa liste la
  // fiche d'un envoi déjà remis. `handover → packing` reste interdit.
  packing: new Set(["staff", "platform", "production", "handover", "mail"]),
  // Le socle pour l'autorisation de l'éditeur, la plateforme pour le reste ;
  // aucun bloc métier : `mail` ne sait pas qui lui écrit (2026-11-06).
  mail: new Set(["staff", "platform"]),
  // Le socle (l'autorisation, les cloches), la plateforme et le canal des
  // e-mails ; aucun bloc métier : il ne sait pas pour qui il encaisse, il
  // déclare `channels/subjects/` et `appBootstrap` y branche chaque sujet
  // (2026-11-09, plan M2, §3.1). Le canal `mail` : l'avis à la comptabilité
  // d'un paiement par lien, le même pour toutes les applications qui
  // encaissent (décidé par Hugo le 2026-11-22). Et les lectures de la société
  // par son canal SEULEMENT (décidé par Hugo le 2026-12-19,
  // `folie-event/plan-e4.md` § 3 bis, 8) : rattacher un compte de carte à une
  // société en service, et dire si elle peut encaisser par virement.
  payment: new Set(["staff", "platform", "mail", "legal-entities"]),
  // La plateforme seulement : le panier ne sait pas ce qu'est une commande, ni
  // qui lui demande ce qu'il contient.
  "shop-cart": new Set(["platform"]),
  // Le socle (l'autorisation de la route du staff), la plateforme, et le
  // canal des e-mails (le changement des CGV, plan § 7) ; aucun bloc métier.
  recurring: new Set(["staff", "platform", "mail"]),
  // Le socle (l'autorisation des routes du staff), la plateforme, et le
  // fournil par son canal SEULEMENT (`PORT_SURFACE`) : les événements
  // implémentent les fiches de fonction que le dossier du jour déclare.
  events: new Set(["staff", "platform", "production"]),
  // Le socle (qui propose, qui confirme un compte créancier) et la
  // plateforme ; aucun bloc métier : la société ne sait pas qui la lit.
  "legal-entities": new Set(["staff", "platform"]),
  // Le socle (l'autorisation de ses routes), la plateforme, la société
  // (l'identité imprimable) et l'encaissement (le règlement du sujet
  // `invoice`) par leurs canaux SEULEMENT ; aucun bloc métier, et pas `mail` :
  // le bloc n'envoie aucun e-mail (`le-bloc-invoicing.md`, § 1).
  invoicing: new Set(["staff", "platform", "legal-entities", "payment"]),
  // Le socle (l'autorisation de ses routes), la plateforme et la médiathèque
  // par ses canaux SEULEMENT (`PORT_SURFACE`) ; aucun bloc métier, et
  // `lafoliecoffee` ne l'importe pas non plus : les deux applications ne se
  // connaissent pas (`le-catalogue.md`, § 8.1).
  "folie-shop": new Set(["staff", "platform", "media"]),
  // Le socle, la plateforme, les lectures de la société, la médiathèque et
  // l'encaissement, par leurs canaux SEULEMENT (`PORT_SURFACE`) : quelles
  // sociétés existent, « qui montre cette image ? », à quoi ses affiches
  // répondent, le paiement de ses commandes de billets (`plan-e4.md`, § 7) et
  // les e-mails de ses billets (`plan-e2.md`, § 6), et la facture de chaque
  // achat avec l'avoir de chaque remboursement (`plan-e5.md`, § 12.5). Les
  // autres canaux s'ouvriront avec le lot qui s'en sert (`folie-event/concept.md`, § 7).
  "folie-event": new Set([
    "staff",
    "platform",
    "legal-entities",
    "media",
    "payment",
    "mail",
    "invoicing",
    "seating",
    "legal-texts",
  ]),
  // Le socle, la plateforme et la liste des allergènes. Il ne sait pas pour qui
  // il place : `seating → folie-event` reste INTERDIT.
  seating: new Set(["staff", "platform", "allergens"]),
  // La plateforme seulement : il ne sait ni qui vend, ni qui peut écrire.
  "legal-texts": new Set(["platform"]),
  platform: new Set([]),
  ops: new Set(["platform"]),
  root: new Set([
    "staff",
    "pim",
    "lafoliecoffee",
    "platform",
    "ops",
    "production",
    "handover",
    "media",
    "allergens",
    "delivery",
    "packing",
    "mail",
    "payment",
    "shop-cart",
    "recurring",
    "events",
    "legal-entities",
    "invoicing",
    "folie-shop",
    "folie-event",
    "seating",
    "legal-texts",
  ]),
};

/**
 * Les blocs qui demandent des e-mails : tous les blocs métier (2026-11-06),
 * `payment` pour l'avis à la comptabilité (décidé par Hugo le 2026-11-22), et
 * `folie-event` pour les billets de son public (`plan-e2.md`, § 6).
 */
const MAIL_CLIENTS = [
  "staff",
  "payment",
  "pim",
  "media",
  "lafoliecoffee",
  "production",
  "handover",
  "delivery",
  "packing",
  "recurring",
  "folie-event",
];

/**
 * **« Port uniquement » — la matrice le disait en prose, ceci le tient.**
 *
 * `CLAUDE.md` §3 écrit `b2b → pim : port uniquement`, et la table `ALLOWED`
 * ci-dessus ne sait dire qu'une **direction**. Elle autorisait donc `b2b → pim`
 * sans réserve, là où la règle dit « par la porte que le référentiel publie ».
 * L'écart n'était pas théorique : deux fonctions concrètes de `pim/allergens/`
 * étaient déjà importées.
 *
 * Ce que « port uniquement » veut dire concrètement, et pourquoi ce préfixe :
 * `pim/channels/b2b-platform/` **est** le canal que le référentiel publie POUR
 * la plateforme marchande. Ce qu'on y trouve est fait pour être consommé de
 * l'extérieur — `B2bCatalogDriver`, `B2bCatalogFeedPreview`,
 * `B2bDeliveryFactsReader` sont des classes abstraites. Le reste de `pim/` est
 * l'intérieur du référentiel : ses tables, ses règles, son vocabulaire.
 *
 * La frontière est donc un **chemin**, pas une convention de nommage — un
 * dossier se voit en ouvrant `src/`, un suffixe `.port.ts` se discute.
 *
 * @type {Record<string, string>}
 */
const PORT_SURFACE = {
  "lafoliecoffee→pim": "pim/channels/b2b-platform/",
  // Même motif, sens inverse : c'est le COMMERCE qui implémente ce que la
  // production déclare. `production/channels/commerce/` ne porte que des classes
  // abstraites et les faits qu'elles rendent ; l'intérieur du fournil — son
  // agrégat, ses tables, ses règles de clôture — reste hors d'atteinte.
  //
  // ⚠️ La production, elle, n'atteint JAMAIS `b2b` : c'est ce que la ligne
  // `production: new Set(["staff", "platform"])` interdit. Un contexte qui
  // publie un port ne doit pas connaître ceux qui le branchent.
  "lafoliecoffee→production": "production/channels/commerce/",
  // Le commerce implémente ce que la REMISE déclare (`HandoverSubjectReader`) et
  // consomme le fait qu'elle publie (`OrderHandedOverEvent`). Deux natures, une
  // seule surface : un événement qu'un autre bloc consomme fait partie de ce
  // qui est publié, au même titre qu'un port.
  //
  // Deux sens sur ce canal : le retrait y publie aussi des lecteurs qu'il
  // DÉCLARE ET IMPLÉMENTE lui-même, et que le commerce lit — les preuves à la
  // porte (`HandoverProofReader`, 2026-10-02) et, depuis le 2026-10-08, le
  // retrait de chaque bon pour le dossier de facturation
  // (`OrderHandoverHistoryReader`, DF3). Le commerce n'y lit aucune table.
  "lafoliecoffee→handover": "handover/channels/commerce/",
  // 🔴 Le seul port du dossier que la remise CONSOMME. La production déclare
  // « quelles références ont été attestées depuis ma clôture » ; la remise
  // l'implémente, donc c'est ELLE qui importe. Le sens de la flèche est celui
  // de l'IMPORT, pas celui de la donnée — la donnée, elle, remonte vers le
  // fournil.
  //
  // ⚠️ `production → handover` reste INTERDIT : le fournil ne sait pas que la
  // remise existe, et c'est ce qui l'empêche de se mettre à en dépendre.
  "handover→production": "production/channels/handover/",
  // Le commerce implémente ce que la LIVRAISON déclare : les points de retrait
  // candidats au départ des tournées (2026-09-29, plan de tournée, Q9). Il ne
  // voit ni la flotte, ni ses tables, ni ses règles.
  //
  // Deux sens depuis le 2026-10-08 (DF3) : la livraison y DÉCLARE ET
  // IMPLÉMENTE aussi `OrderDeliveryHistoryReader`, que la comptabilité du
  // commerce lit pour l'historique des bons du dossier de facturation — sur
  // le modèle de `ContainerManagedOrders` (`packing/channels/delivery/`).
  "lafoliecoffee→delivery": "delivery/channels/commerce/",
  // Le commerce LIT la quantité réellement emballée d'un réassort, pour
  // pré-remplir sa réception (2026-10-21, réassort R3b,
  // `reassort-boutiques/README.md`) : le
  // colisage DÉCLARE ET IMPLÉMENTE `PackedResuppliesReader`, même figure que
  // `OrderHandoverHistoryReader`. Le commerce ne lit aucune table du colisage.
  //
  // ⚠️ `packing → b2b` reste INTERDIT : le colisage ne sait pas qui le lit.
  "lafoliecoffee→packing": "packing/channels/commerce/",
  // Le RETRAIT implémente ce que la livraison déclare (2026-10-01,
  // `a-la-porte.md`, BQ) : « lesquelles sont retenues ? » au départ, et
  // « elles sont parties » après lui. La garde passe au livreur au départ, et
  // c'est le retrait qui tient la garde — sa clé est la commande.
  //
  // ⚠️ `delivery → handover` reste INTERDIT : la livraison déclare son besoin
  // et ne sait pas qui la branche.
  "handover→delivery": "delivery/channels/handover/",
  // Le COLISAGE lit les faits que le fournil publie pour lui (2026-10-04,
  // `colisage.md`, §11 et §13) : la liste à coliser, la remise
  // d'une fournée, la demande de retour. Contrats et faits, rien de l'agrégat.
  "packing→production": "production/channels/packing/",
  // Le COLISAGE écoute le fait du RETRAIT (2026-11-03, Hugo, option b —
  // `documentation/commandes/reliquat/reliquat.md`, §8) : une commande remise
  // sans être colisée laissait sa fiche ouverte au poste, et fermer le bac
  // ensuite partait en message mort. Le fait seul, rien du retrait.
  //
  // ⚠️ `handover → packing` reste INTERDIT : le retrait publie, il ne sait pas
  // qui écoute.
  "packing→handover": "handover/channels/packing/",
  // La LIVRAISON écoute la clôture du fournil (2026-10-04, Hugo, option B,
  // `composition-automatique.md` §2.2) : le fait seul, rien de l'agrégat.
  // Le détail des commandes, elle le lit au commerce.
  "delivery→production": "production/channels/delivery/",
  // La LIVRAISON implémente ce que le COLISAGE déclare (2026-10-04, K2b,
  // `colisage/colisage.md` §5–§5.1) : `BinDesk` — déclarer,
  // annuler, partager un bac, proposer un colisage, « ces bacs sont-ils
  // vivants ? » — et lit `ContainerManagedOrders` pour refuser ses anciennes
  // routes. Même figure que `b2b → delivery`.
  //
  // ⚠️ `packing → delivery` reste INTERDIT : le colisage déclare son besoin et
  // ne sait pas qui le branche — sans quoi « Proposer » ferait un cycle.
  "delivery→packing": "packing/channels/delivery/",
  // La MÉDIATHÈQUE implémente ce que le référentiel déclare : « décris-moi ces
  // URL », « cette image existe-t-elle ». Elle ne voit rien d'autre de lui —
  // ni ses tables, ni ses règles, ni son vocabulaire.
  //
  // ✓ **Les trois emprunts sont tombés** (vérifié le 2026-10-10) :
  // `pim/database` avec le schéma `media`, `pim/journal` le 2026-09-23
  // (`platform/journal/scoped-journal.ts`), et le 2026-10-10 le texte
  // localisé et les lecteurs `jsonb` — leur mécanique est en
  // `platform/i18n/` et `platform/database/json-columns.ts`, la LISTE des
  // langues reste au contrat (`@lfd/pim-contracts`) et chaque bloc la passe en
  // donnée. La ligne se resserre donc sur le seul canal.
  "media→pim": "pim/channels/media/",
  // L'autre sens : le RÉFÉRENTIEL implémente ce que la bibliothèque déclare.
  // Elle ne peut pas lire `product_media` ni `category_media` — ce sont les
  // tables des porteurs, et `lint:prisma-model-ownership` dit qu'un modèle
  // n'est lu que par son propriétaire. Elle pose la question, ils répondent.
  "pim→media": "media/channels/carriers/",
  // Tous les blocs métier DEMANDENT un e-mail par le canal que le bloc `mail`
  // déclare ET implémente lui-même (2026-11-06, Hugo — `plan-service-e-mails.md`,
  // C2) : `mail/channels/requests/` porte `Mail`, typée par modèle.
  // Ni ses modèles, ni son rendu, ni ses tables ne sont atteignables.
  //
  // ⚠️ `mail → <bloc métier>` reste INTERDIT : le service ne sait pas qui lui
  // écrit — sauf `staff`, pour l'autorisation de l'éditeur.
  ...Object.fromEntries(MAIL_CLIENTS.map((block) => [`${block}→mail`, "mail/channels/"])),
  // Le commerce encaisse et rembourse par carte par les ports que
  // `payment` déclare ET implémente (`channels/requests/`), et implémente
  // le canal retour qu'il déclare (`channels/subjects/`) — la figure de
  // `b2b→production` (2026-11-09, plan M2, §3.3). `payment → b2b` reste
  // INTERDIT : il ne sait pas pour qui il encaisse.
  "lafoliecoffee→payment": "payment/channels/",
  // Le panier publie ce qu'il sait répondre au commerce (`channels/commerce/`),
  // déclaré et implémenté par lui. `shop-cart → lafoliecoffee` reste INTERDIT.
  "lafoliecoffee→shop-cart": "shop-cart/channels/",
  // Le commerce implémente ce que les paniers récurrents déclarent
  // (`channels/commerce/` : passer une échéance, l'acheteur, les articles,
  // les points de retrait, les CGV). `recurring → lafoliecoffee` reste INTERDIT.
  "lafoliecoffee→recurring": "recurring/channels/",
  // Les ÉVÉNEMENTS implémentent ce que le fournil déclare : les fiches de
  // fonction en vigueur d'un jour de service, pour le dossier du jour
  // (`evenements/les-evenements.md`). `production → events` reste INTERDIT :
  // le fournil ne sait pas qui lui fournit des fiches.
  "events→production": "production/channels/events/",
  // Le commerce implémente ce que les ÉVÉNEMENTS déclarent : le client servi
  // et ce que son payeur permet, le nom d'un point de retrait
  // (`evenements/les-evenements.md`, § 7). `events → lafoliecoffee` reste
  // INTERDIT.
  "lafoliecoffee→events": "events/channels/commerce/",
  // Le commerce lit la société (identité, compte créancier) et pose le gel du
  // titulaire par ce que `legal-entities` déclare ET implémente
  // (`plan-legal-entities.md`, § 2.1). `legal-entities → lafoliecoffee` reste
  // INTERDIT : la société ne sait pas qui la lit.
  "lafoliecoffee→legal-entities": "legal-entities/channels/",
  // Le commerce demande une facture et lit ce que le bloc sait répondre par
  // ce que `invoicing` déclare ET implémente (`le-bloc-invoicing.md`, § 2–3).
  // `invoicing → lafoliecoffee` reste INTERDIT : il ne sait pas qui facture.
  "lafoliecoffee→invoicing": "invoicing/channels/",
  // La facture lit la société et le règlement de son sujet par leurs canaux.
  "invoicing→legal-entities": "legal-entities/channels/",
  "invoicing→payment": "payment/channels/",
  // La Folie Shop porte des images par la médiathèque : elle implémente
  // « qui affiche cette image ? » comme le référentiel, et ne voit rien
  // d'autre d'elle (`le-catalogue.md`, § 4). `media → folie-shop` reste
  // INTERDIT : la médiathèque ne sait pas qui la branche.
  "folie-shop→media": "media/channels/",
  // Folie Event lit les sociétés qui tiennent des événements, rien de leur
  // compte (`folie-event/plan-e1.md`, § 6) : les LECTURES, pas les gestes.
  "folie-event→legal-entities": "legal-entities/channels/readings/",
  // L'encaissement relit qu'une société existe et est en service avant d'y
  // rattacher un compte, et son compte créancier (décidé par Hugo le
  // 2026-12-19). `legal-entities → payment` reste interdit.
  "payment→legal-entities": "legal-entities/channels/readings/",
  // Ses affiches viennent de la médiathèque : il implémente « qui affiche
  // cette image ? », et ne voit rien d'autre d'elle. `media → folie-event`
  // reste INTERDIT.
  "folie-event→media": "media/channels/carriers/",
  // Folie Event encaisse ses commandes de billets par ce que `payment` déclare
  // ET implémente (`channels/requests/`), et implémente le sujet
  // `folie_event_order` qu'il déclare (`channels/subjects/`) — la figure de
  // `lafoliecoffee→payment` (`folie-event/plan-e4.md`, § 7). `payment →
  // folie-event` reste INTERDIT : il ne sait pas pour qui il encaisse.
  "folie-event→payment": "payment/channels/",
  // Folie Event demande la facture de chaque achat et l'avoir de chaque
  // remboursement (`folie-event/plan-e5.md`, § 12.5), par une seule classe
  // (`EventInvoiceRequests`), et lit ce que la facture sait répondre — la
  // figure de `lafoliecoffee→invoicing`. `invoicing → folie-event` reste
  // INTERDIT : la facture ne sait pas pour qui elle émet.
  "folie-event→invoicing": "invoicing/channels/",
  // Le référentiel lit la liste (`channels/choices/`) et implémente « la liste a
  // changé » (`channels/followers/`) : il réémet ses fiches.
  // `allergens → pim` reste INTERDIT.
  "pim→allergens": "allergens/channels/",
  // Folie Event implémente ce que le plan de table demande à son application
  // (`channels/subjects/`), et lui passe les gestes de son public.
  "folie-event→seating": "seating/channels/",
  // Folie Event écrit, publie et relit ses CGV et ses CGU. `legal-texts → folie-event`
  // reste INTERDIT : le bloc ne sait pas pour qui il garde un texte.
  "folie-event→legal-texts": "legal-texts/channels/",
  // La liste à cocher d'un convive.
  "seating→allergens": "allergens/channels/choices/",
};

/**
 * Les franchissements **connus** : chacun porterait sa raison et sa cible.
 * Une entrée sans raison n'est pas une exception, c'est un oubli — et la
 * liste ne grandit pas : elle se vide.
 *
 * Vide. Une entrée qui réapparaît ici doit porter une décision, pas une
 * commodité, et la durée de vie d'une entrée est celle d'un arbitrage.
 *
 * @type {ReadonlyMap<string, string>}
 */
const KNOWN = new Map();

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (entry !== "node_modules" && entry !== "client" && entry !== "dist") {
        yield* walk(path);
      }
    } else if (path.endsWith(".ts")) {
      yield path;
    }
  }
}

/** Le dossier de premier niveau d'un chemin relatif à `SRC`, ou `null` à la racine. */
function topOf(relativePath) {
  const [first, ...rest] = relativePath.split("/");
  return rest.length === 0 ? null : first;
}

/**
 * La cible d'un import relatif, ramenée à un dossier de premier niveau.
 *
 * Les imports de paquets (`@lfd/…`, `@nestjs/…`) ne sont pas concernés : la
 * frontière qu'on tient ici est **interne** à l'application.
 */
function importedPath(fromRelative, specifier) {
  const path = resolveRelative(fromRelative, specifier, { root: SRC });
  const top = path === null ? null : topOf(path);
  return top === null ? null : { top, path };
}

/**
 * **Le verdict sur un import**, sans lire le disque — c'est ce que les tests
 * de la porte éprouvent (`dev-toolbox/__tests__/context-boundaries.test.mjs`).
 *
 * @param {string} fromRelative chemin du fichier importeur, relatif à `SRC`
 * @param {string} specifier ce que l'import écrit après `from`
 * @returns {{ kind: "ok" }
 *   | { kind: "unknown", dir: string }
 *   | { kind: "forbidden", key: string, fromBlock: string, toBlock: string }
 *   | { kind: "off-surface", key: string, fromBlock: string, toBlock: string, surface: string }}
 */
export function judgeImport(fromRelative, specifier) {
  const fromTop = topOf(fromRelative);
  if (fromTop === null) {
    return { kind: "ok" };
  }
  const fromBlock = BLOCK_OF[fromTop];
  if (fromBlock === undefined) {
    return { kind: "unknown", dir: fromTop };
  }
  const target = importedPath(fromRelative, specifier);
  if (target === null || target.top === fromTop) {
    return { kind: "ok" };
  }
  const toBlock = BLOCK_OF[target.top];
  if (toBlock === undefined) {
    return { kind: "unknown", dir: target.top };
  }
  if (toBlock === fromBlock) {
    return { kind: "ok" };
  }
  if (!ALLOWED[fromBlock].has(toBlock)) {
    return { kind: "forbidden", key: `${fromRelative} → ${target.top}`, fromBlock, toBlock };
  }
  // La direction est permise ; reste à savoir PAR OÙ.
  const surface = PORT_SURFACE[`${fromBlock}→${toBlock}`];
  if (surface === undefined || target.path.startsWith(surface)) {
    return { kind: "ok" };
  }
  return {
    kind: "off-surface",
    key: `${fromRelative} → ${target.path}`,
    fromBlock,
    toBlock,
    surface,
  };
}

/** Parcourt `SRC` et range chaque verdict défavorable. */
function scan() {
  const unknownDirs = new Set();
  const violations = [];
  const offSurface = [];
  const unusedExceptions = new Set(KNOWN.keys());

  for (const absolute of walk(join(ROOT, SRC))) {
    const fromRelative = relative(join(ROOT, SRC), absolute);
    const fromTop = topOf(fromRelative);
    if (fromTop !== null && BLOCK_OF[fromTop] === undefined) {
      unknownDirs.add(fromTop);
      continue;
    }
    const source = readFileSync(absolute, "utf8");
    for (const { specifier, index } of importsIn(source)) {
      const verdict = judgeImport(fromRelative, specifier);
      if (verdict.kind === "ok") {
        continue;
      }
      if (verdict.kind === "unknown") {
        unknownDirs.add(verdict.dir);
        continue;
      }
      if (KNOWN.has(verdict.key)) {
        unusedExceptions.delete(verdict.key);
        continue;
      }
      const line = lineAt(source, index);
      const located = { ...verdict, file: join(SRC, fromRelative), line };
      (verdict.kind === "forbidden" ? violations : offSurface).push(located);
    }
  }
  return { unknownDirs, violations, offSurface, unusedExceptions };
}

function main() {
  const { unknownDirs, violations, offSurface, unusedExceptions } = scan();
  let failed = false;

  if (unknownDirs.size > 0) {
    failed = true;
    console.error(`\n${FAIL} Dossiers de premier niveau sans bloc déclaré :\n`);
    for (const dir of [...unknownDirs].sort()) {
      console.error(`   ${SRC}/${dir}`);
    }
    console.error("\n   Un nouveau contexte choisit son camp : ajoute-le à BLOCK_OF.");
  }

  if (violations.length > 0) {
    failed = true;
    console.error(`\n${FAIL} Franchissements de frontière :\n`);
    for (const { key, fromBlock, toBlock, file, line } of violations) {
      flag({
        file,
        line,
        message: `${key} — ${fromBlock} → ${toBlock} : interdit par la matrice.`,
      });
    }
    console.error(
      "\n   Le franchissement passe par un PORT déclaré chez l'appelant, jamais par un import direct.",
    );
  }

  if (offSurface.length > 0) {
    failed = true;
    console.error(`\n${FAIL} Franchissements HORS de la surface publiée :\n`);
    for (const { key, fromBlock, toBlock, surface, file, line } of offSurface) {
      flag({
        file,
        line,
        message: `${key} — ${fromBlock} → ${toBlock} est permis, mais par ${SRC}/${surface} uniquement.`,
      });
    }
    console.error("\n   Ce qui manque se publie dans le canal, en classe ABSTRAITE — on n'atteint");
    console.error("   pas l'intérieur d'un autre bloc parce qu'on en connaît le chemin.");
  }

  if (unusedExceptions.size > 0) {
    failed = true;
    console.error(
      `\n${FAIL} Exceptions devenues inutiles — la liste doit se vider, pas mentir :\n`,
    );
    for (const key of unusedExceptions) {
      const [from] = key.split(" → ");
      // sans ligne : entrée d'une liste admise devenue inutile : elle n'a pas d'endroit dans le code scanné
      flag({ file: join(SRC, from), message: `exception inutile : ${key}` });
    }
  }

  if (failed) {
    process.exit(1);
  }

  console.log(
    KNOWN.size === 0
      ? `${OK} Frontières de contexte tenues, sans aucune exception.`
      : `${OK} Frontières de contexte tenues (${String(KNOWN.size)} exception(s) connue(s) à résorber).`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
