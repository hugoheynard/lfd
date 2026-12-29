/**
 * Contrat de fil du **retrait en main propre** — la marchandise au labo.
 *
 * Le principe tient en une phrase : **le scan prouve la présence, la session
 * prouve l'identité**. Le QR que le client présente porte un jeton opaque
 * (`handoverToken`) ; l'attestation, elle, est l'appel authentifié que le staff
 * émet juste après. Ni l'un ni l'autre ne suffit seul.
 *
 * D'où le refus d'encoder le **numéro de commande** dans le QR : il est imprimé
 * sur le bon de livraison, séquentiel, et lisible par quiconque tient le colis.
 * Un identifiant public ne peut pas servir de preuve. Le jeton, lui, est
 * aléatoire et n'apparaît que dans l'écran du client.
 */

import type { OrderTransferView, ResupplyTransferView } from "./delivery-transfers.js";
import type { FulfillmentMethod, FulfillmentSource, OrderSaleUnit } from "./order.js";
import type { PackingAbandonedLine } from "./production-packing.js";

/**
 * **Comment** un retrait a été constaté.
 *
 * `scan` — les deux parties étaient là : l'une a présenté, l'autre a scanné.
 * C'est l'attestation forte, et la seule qui exige un secret.
 *
 * `manual` — le scan était impossible et l'équipe a saisi le retrait. Le
 * destinataire n'avait pas son courriel : un magasinier, quelqu'un d'autre à
 * l'accueil, un téléphone déchargé.
 *
 * `deposit` — **déposé** par le livreur, sans personne pour réceptionner, à
 * une adresse dont le client a autorisé le dépôt, photo à l'appui
 * (`documentation/livraisons/livreur/a-la-porte.md`, AP-D8). Il a les effets
 * d'un retrait (AP-Q5). Connu des LECTEURS d'abord : aucun chemin ne l'écrit
 * encore au 2026-10-01 — l'écrivain part dans un déploiement suivant, et
 * le premier dépôt écrit rend cette valeur irréversible. Suite, vérifiée le
 * 2026-10-07 : l'écrivain existe depuis le même jour — « Déposé avec preuve »
 * (lot B2 de la porte, `6cf9510be`) l'atteste par `DEPOSIT_VIA`, dans
 * `handover-doorstep-attestor.ts`.
 *
 * 🔴 **Les trois ne se confondent pas, et c'est tout l'objet de ce type.** Sans
 * lui, quelqu'un finirait par imprimer le code sur le colis « pour les
 * livraisons difficiles » — et un coursier scannerait son propre carton. Une
 * attestation **faible et honnête** vaut mieux qu'une forte et fausse ; encore
 * faut-il pouvoir les distinguer.
 *
 * ⚠️ Il vit ICI et non dans le domaine du serveur depuis le 2026-09-11. Il y
 * était, et le contrat portait `string` à sa place : deux définitions du même
 * ensemble, dont une qui ne définissait rien.
 */
export type HandoverVia = "scan" | "manual" | "deposit";

/** Une ligne à vérifier au comptoir : ce qu'on compte, pas ce qu'on facture. */
export interface OrderHandoverLine {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces, ou des grammes si `saleUnit = "weight"` — dits « 1,25 kg » au comptoir (P6). */
  readonly quantity: number;
  readonly saleUnit: OrderSaleUnit;
}

/**
 * Ce que le staff voit après avoir scanné, **avant** de confirmer.
 *
 * Aucun montant, délibérément — même raison que sur le bon de livraison : celui
 * qui remet un colis coche des articles, il n'a pas à faire apparaître un prix
 * négocié devant la personne qui attend au comptoir.
 *
 * `blockedReason` porte le refus **en clair** plutôt qu'un booléen : quand la
 * retrait est impossible, la seule chose utile à l'écran est *pourquoi*, et c'est
 * le serveur qui le sait (état de la commande, retrait déjà fait).
 */
export interface OrderHandoverView {
  /** Pour ouvrir la fiche complète quand le comptoir ne suffit pas. */
  readonly orderId: string;
  readonly orderNumber: string;
  /** La raison sociale, ou la personne si la commande est sans entreprise. */
  readonly customerLabel: string;
  /** ISO. Passée le. */
  readonly placedAt: string;
  /** Date souhaitée (`AAAA-MM-JJ`), ou `null`. */
  readonly requestedDeliveryDate: string | null;
  /** Nom du point de retrait figé à la commande, ou `null` s'il n'en portait pas. */
  readonly pickupLabel: string | null;
  /** Somme des quantités — le chiffre qu'on recompte à voix haute. */
  readonly totalUnits: number;
  readonly lines: readonly OrderHandoverLine[];
  /** ISO du retrait déjà effectué, ou `null` s'il reste à faire. */
  readonly handedOverAt: string | null;
  /**
   * Qui l'a remis — l'id de fiche staff figé (un `sub` avant le 2026-09-18) —,
   * ou `null`.
   *
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `handedOverByName` et ne lit ce
   * champ que quand le nom manque.
   */
  readonly handedOverBy: string | null;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `handedOverBy` tel quel.
   */
  readonly handedOverByName: string | null;
  /**
   * **Comment** elle a été constatée : `scan` (les deux parties étaient là) ou
   * `manual` (le scan était impossible, l'équipe a saisi), ou `deposit`
   * (déposé par le livreur, sans personne). `null` tant qu'elle
   * n'a pas été remis — ou sur un retrait antérieur à la distinction.
   *
   * L'écran l'affiche : un retrait saisi est une attestation **plus faible**,
   * et la présenter comme un scan la rendrait fausse plutôt que faible.
   */
  readonly handedOverVia: HandoverVia | null;
  /** `null` = le retrait est possible ; sinon la raison du refus, en clair. */
  readonly blockedReason: string | null;
  /**
   * La note du client, telle qu'elle a été passée — ou `""`.
   *
   * Elle est sur le bon qu'on coche au comptoir : « sans sésame », « livrer par
   * la cour ». La lire est la seule façon de ne pas tendre un sac qui ignore ce
   * qu'on a demandé.
   */
  readonly note: string;
  /**
   * Retrait ou livraison, **typé** — c'est le même ensemble fermé que le port
   * du serveur porte déjà, et il ne se perd plus en traversant le contrat.
   */
  readonly fulfillmentMethod: FulfillmentMethod;
  /** L'envoi que cette vue montre : 1, la commande elle-même. */
  readonly rank: number;
  /** Le numéro de l'envoi : celui de la commande au rang 1, `-<rang>` au-delà. */
  readonly reference: string;
  /**
   * La commande se règle à la caisse de la boutique : le comptoir montre
   * « encaisser sur la caisse de la boutique — X € TTC ». Une **information**,
   * pas un geste : rien à cocher, rien d'écrit, et notre système ne sait
   * jamais qu'elle est payée (`commande-particulier-reglee-en-boutique.md`,
   * § 4.2). `null` pour toute autre commande.
   */
  readonly settleAtShopTill: ShopTillSettlementView | null;
  /**
   * **Réglée hors de notre système** : le mode, et pour une application tierce
   * son nom et sa référence — le comptoir dit « déjà réglé en boutique » ou
   * « réglé par {appli}, réf. … ». `null` : réglée chez nous ou au compte.
   * Facultatif : additif ; le serveur le rend toujours.
   */
  readonly settledOutside?: OutsideSettlementView | null | undefined;
}

/** Ce que le comptoir encaissera sur la caisse de la boutique : le TTC de la commande. */
export interface ShopTillSettlementView {
  readonly totalCents: number;
}

/**
 * **Une commande réglée hors de notre système**, par mode
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 8.4) :
 *
 * - `shop_till` — à encaisser à la caisse de la boutique, au retrait ;
 * - `shop_till_prepaid` — déjà réglée à la caisse de la boutique ;
 * - `third_party_app` — réglée par une application tierce : son nom figé à la
 *   passation, et sa référence, `null` tant qu'elle n'est pas notée ;
 * - `billed_outside` — facturée hors de l'application : rien à encaisser, et
 *   rien ne dit si elle est payée.
 *
 * Une union discriminée : un écran qui la lit par `switch` sur `venue`
 * apprend à la compilation qu'un mode de plus existe.
 */
export type OutsideSettlementView =
  | { readonly venue: "shop_till" }
  | { readonly venue: "shop_till_prepaid" }
  | {
      readonly venue: "third_party_app";
      readonly appName: string;
      readonly orderReference: string | null;
    }
  | { readonly venue: "billed_outside" };

/**
 * **La file du comptoir**, pour un jour de service.
 *
 * ## Pourquoi une vue à part de `OrderHandoverView`
 *
 * Les deux parlent de retrait et ne servent pas le même geste. La vue détaillée
 * répond « qu'est-ce que je tends à cette personne » — elle porte les lignes,
 * le total, la raison d'un refus. Celle-ci répond « qui attend, et depuis
 * quand » : des dizaines de lignes, aucune ligne de marchandise.
 *
 * 🔴 Les fondre reviendrait à charger le détail de quarante commandes pour
 * n'en ouvrir qu'une. C'est le coût que la séparation évite, et c'est la seule
 * raison d'avoir deux vues.
 */
export interface HandoverQueueView {
  /** Le jour demandé, `AAAA-MM-JJ` — renvoyé pour que l'écran sache ce qu'il montre. */
  readonly day: string;
  readonly entries: readonly HandoverQueueEntryView[];
  /**
   * Les transferts de réassort seul de la journée (R3c, R3e), tous sites :
   * l'écran les range par onglet. Absent : serveur d'avant le champ.
   */
  readonly resupplyTransfers?: readonly ResupplyTransferView[];
}

/** Qui commande : une société (`pro`) ou un particulier (`public`). */
export type OrderClientele = "pro" | "public";

/** Une ligne de la file. **Aucun montant** : on ne facture pas au comptoir. */
export interface HandoverQueueEntryView {
  /** Pour ouvrir le bon quand le comptoir ne suffit pas. */
  readonly orderId: string;
  readonly reference: string;
  readonly customerLabel: string;
  /**
   * L'**enseigne** — le nom peint sur la devanture —, ou `null` quand elle ne
   * dirait rien de plus que la raison sociale.
   *
   * 🔴 `null` et non la chaîne vide, et `null` AUSSI quand les deux noms sont
   * identiques : la colonne vaut `""` par défaut sur toute société qui n'en a
   * pas déclaré, et une maison qui a rempli les deux champs à l'identique n'a
   * pas voulu voir son nom deux fois. Le choix est fait ICI, une seule fois —
   * laissé à l'écran, chaque écran le referait, et un seul l'oublierait.
   */
  readonly tradeName: string | null;
  /**
   * QUI a commandé, figé à la passation : `pro` pour une société, `public`
   * sinon — ou `null` pour une commande d'avant la distinction, qui n'a pas de
   * badge (rien n'a été rattrapé : « sans société » ne voulait pas dire public).
   *
   * ⚠️ Pas la clientèle TARIFÉE B2B/B2C : une société en attente est `pro` ici
   * et B2C au tarif. Cf. `documentation/commandes/la-commande/architecture-ce-que-porte-la-commande.md`.
   */
  readonly clientele: OrderClientele | null;
  /** Le point de retrait figé à la commande, ou `null` en livraison. */
  readonly pickupLabel: string | null;
  /**
   * Le site qui remet, figé à la passation (lot S2) — la clé des onglets du
   * comptoir. `null` : livraison, ou commande passée avant le lot (jamais
   * rattrapée) ; le comptoir retombe alors sur `pickupLabel`. Facultatif dans
   * le TYPE pour les vues construites à la main avant lui ; le serveur le rend
   * toujours.
   */
  readonly siteId?: string | null | undefined;
  readonly fulfillmentMethod: FulfillmentMethod;
  /**
   * Le transfert interne qui porte la commande vers son site (lot T2,
   * 2026-10-13), ou `null` : aucun — elle se remet comme avant. Tant qu'il
   * n'est pas `received`, le comptoir refuse de la remettre et propose
   * « Réceptionner ». Facultatif : additif.
   */
  readonly transfer?: OrderTransferView | null | undefined;
  /**
   * La tournée qui porte cette LIVRAISON (Supervision, 2026-10-25), ou `null` :
   * pas encore dans une tournée — ou retrait. Facultatif : additif.
   */
  readonly round?: HandoverQueueRoundView | null | undefined;
  /** Le créneau convenu, ou `null` si aucune tranche n'a été demandée. */
  readonly window: HandoverQueueWindowView | null;
  /** Somme des quantités QUI PARTENT — réduite par un départ incomplet décidé. */
  readonly totalUnits: number;
  /**
   * Le reste abandonné d'un départ incomplet décidé, par article (2026-10-25) :
   * le comptoir le sait avant de tendre le sac (prévenir le client reste une décision du commerce, E6d). Vide sinon.
   */
  readonly abandonedRemainder?: readonly PackingAbandonedLine[] | undefined;
  /** ISO. Passée le. */
  readonly placedAt: string;
  /**
   * Où en est la commande, du point de vue du COMPTOIR — et pas le statut brut
   * du commerce, que personne au comptoir n'a à interpréter.
   *
   * `handed_over` gagne sur tout le reste : une commande retirée est retirée,
   * même si son statut commercial a bougé depuis.
   */
  readonly state: HandoverQueueState;
  /** ISO du retrait, ou `null`. */
  readonly handedOverAt: string | null;
  /** `scan`, `manual` ou `deposit`, ou `null` si elle reste à faire. */
  readonly handedOverVia: HandoverVia | null;
  /**
   * ISO du moment où elle est prête, ou `null`. Une commande fabriquée l'est
   * quand le fournil la déclare ; une commande prise en vitrine
   * ({@link fromShelf}), quand tous ses produits sont préparés en boutique —
   * d'office à la saisie aujourd'hui (plan
   * `documentation/limites-de-commande/jour-meme-sur-stock.md`).
   */
  readonly readyAt: string | null;
  /**
   * Prise sur la vitrine du point (`orders.supply = shelf`) : ni fournil ni
   * colisage, ses produits se préparent en boutique. Facultatif : additif ;
   * le serveur le rend toujours, et l'absence se lit « fabriquée ».
   */
  readonly fromShelf?: boolean | undefined;
  /**
   * **Retenue par un contrôle qualité** : le scan la refusera avec « Commande
   * en cours de vérification. » (`le-controle-qualite.md`, D4).
   *
   * Toujours `false` sur une ligne `handed_over` ou `cancelled` : la règle du
   * retrait dit ces refus-là d'abord. Le motif n'est pas ici — il est sur la
   * Supervision, pas devant le client.
   */
  readonly heldForQuality: boolean;
  /**
   * **Décision attendue** : le colisage a signalé un manque et le superviseur
   * n'a pas encore décidé. Le scan et la saisie la refusent avec « Il manque
   * des produits : la décision du superviseur est attendue. » ; seul un
   * départ incomplet (sous `b2b_orders_shortfall:write`) la fait partir.
   *
   * Le serveur le rend toujours ; optionnel pour que les fixtures du front
   * d'avant restent valides.
   */
  readonly awaitingShortfallDecision?: boolean;
}

/** La place d'une livraison dans sa tournée, lue à la livraison par son port. */
export interface HandoverQueueRoundView {
  /** « Kangoo blanc », « Kangoo blanc · passage 2 ». */
  readonly label: string;
  /** Le rang de l'arrêt, à partir de 1. */
  readonly position: number;
  /** ISO du départ prévu par le calcul routier, ou `null` sans horaire posé. */
  readonly plannedDepartureAt: string | null;
  /** ISO du départ réel, ou `null` tant que la tournée est au dépôt. */
  readonly departedAt: string | null;
  /** Au moins un bac de l'arrêt est chargé. */
  readonly loaded: boolean;
}

/**
 * L'état d'une ligne de file.
 *
 * ⚠️ **`cancelled` est RENDU, pas masqué.** Une commande annulée dont le client
 * se présente quand même doit pouvoir être trouvée à l'écran : c'est la seule
 * façon que l'équipe puisse lui dire pourquoi on ne lui donne rien. Une file qui
 * la cacherait laisserait quelqu'un chercher une commande « disparue ».
 */
export type HandoverQueueState = "handed_over" | "ready" | "expected" | "cancelled";

/**
 * Le créneau, **avec sa provenance**.
 *
 * 🔴 `default` = heure d'ouverture du point, recopiée à la passation. `override`
 * = tranche réellement demandée. **Seul un `override` autorise à parler de
 * retard** : le backfill du 2026-08-15 a posé un `default` sur l'intégralité des
 * commandes antérieures, et un écran qui l'ignorerait afficherait « en retard »
 * sur tout le portefeuille d'un coup.
 */
export interface HandoverQueueWindowView {
  /** `null` = aucune borne basse, c'est-à-dire « avant `end` ». */
  readonly start: string | null;
  readonly end: string;
  /**
   * 🔴 L'union, et non `string`. Elle portait `string` jusqu'au 2026-09-11
   * alors que `FulfillmentSource` existait déjà dans ce paquet, trois fichiers
   * plus loin, et que le port du serveur la portait.
   *
   * Ce que ça coûtait : l'écran compare cette valeur au littéral `'override'`
   * pour décider s'il parle de retard. Une faute de frappe — `'overide'`,
   * `'override '` — compilait, passait le lint, et inversait la condition sur
   * TOUTE la file. Les tests ne l'auraient pas vue : leurs fixtures écrivent le
   * même littéral que le code, donc une faute des deux côtés reste verte.
   */
  readonly source: FulfillmentSource;
}
