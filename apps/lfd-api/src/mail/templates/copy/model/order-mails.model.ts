/**
 * Les textes des e-mails **de la commande elle-même** : la confirmation, la
 * mise à disposition, le départ en livraison, et l'alerte au propriétaire
 * d'une adresse. Section par clé du registre (`B2bMails`).
 */

/** Les régimes de règlement, tels que le client les lit. */
export interface OrderSettlementCopy {
  /** Déjà réglée par carte. */
  readonly paid: string;
  /** Enregistrée, mais il reste à payer. */
  readonly due: string;
  /** Portée au compte, rien à encaisser maintenant. */
  readonly account: string;
  /** Notée au comptoir pour un particulier : il réglera à la caisse de la boutique. */
  readonly shopTill: string;
  /** Déjà réglée à la caisse de la boutique : rien à régler au retrait. */
  readonly shopTillPrepaid: string;
  /** Réglée par une application tierce. */
  readonly thirdPartyApp: string;
  /** Facturée hors de l'application, sans rien dire du paiement. */
  readonly billedOutside: string;
  /** Offerte par l'équipe : rien n'est dû, rien ne sera facturé. */
  readonly offered: string;
  /** Une commande interne d'un de nos restaurants : ni facturée, ni encaissée. */
  readonly inHouse: string;
}

/** Ce que dit le courriel de confirmation d'une commande. */
export interface OrderPlacedCopy {
  /** Objet du message. `{ref}` = le numéro de commande. */
  readonly subject: string;
  /** Sur-titre de l'en-tête, en capitales. */
  readonly kicker: string;
  /**
   * Titre — le même quel que soit le règlement (Hugo, 2026-10-28 : « moins
   * on en dit, mieux c'est ») ; le montant dit déjà ce qui reste dû.
   */
  readonly title: string;
  /**
   * La phrase d'ouverture, la même pour toutes les commandes (plan
   * `plan-editeur-par-blocs.md`, § 23) : `{ref}` = le numéro. Le jour et le
   * trajet sont au récapitulatif (`recapDay`, `recapPickup`, `recapDelivery`).
   */
  readonly intro: string;
  /** Le créneau, accolé au trajet du récapitulatif. `{start}`, `{end}` en HH:mm. */
  readonly windowBetween: string;
  /** Le créneau sans borne basse. */
  readonly windowBefore: string;
  /** L'heure précise d'une livraison. `{end}`. */
  readonly windowExact: string;
  /** Libellé de la ligne de total, selon le même régime. */
  readonly totalLabel: OrderSettlementCopy;
  /**
   * La première ligne du récapitulatif : la référence de commande donnée par
   * le client (son bon de commande, `reference-de-commande-du-client.md`,
   * § 4) — absente d'une commande sans référence. Jamais « n° de commande » :
   * notre numéro est déjà dans l'objet et la phrase d'ouverture.
   */
  readonly recapExternalOrderNumber: string;
  /** La ligne du jour de service demandé — absente d'une commande sans jour. */
  readonly recapDay: string;
  readonly recapPickup: string;
  readonly recapDelivery: string;
  readonly recapContent: string;
  /** `{count}` = le nombre de pièces. */
  readonly recapPieces: string;
  /**
   * Une ligne au poids dans le contenu (`vente-au-poids.md`, P3) :
   * `{name}` = l'article, `{weight}` = « 500 g », « 1,25 kg ».
   */
  readonly recapWeighed: string;
  /**
   * La tête du libellé de la remise de retrait ; le point et la règle figés la
   * suivent (« Remise retrait Le Labo (5 %) »).
   */
  readonly recapDiscount: string;
  /** `{base}` = l'assiette HT, quand une ligne est exclue de la remise. */
  readonly recapDiscountBase: string;
  /** La ligne du bon de fidélité, distincte de la remise (plan des points, C7). */
  readonly recapVoucher: string;
  /**
   * La livraison offerte, quand aucune promotion ne la nomme (le franco de
   * la route) ; une promotion figée la nomme par son propre libellé.
   */
  readonly recapFreeDelivery: string;
  /**
   * `{amount}` = le barème offert. Pas de signe : la ligne est affichée, pas
   * comptable — le total n'en dépend pas, et le récapitulatif ne montre pas
   * de frais de livraison dont elle serait la déduction.
   */
  readonly recapFreeDeliveryValue: string;
  readonly recapVat: string;
  /** « dont TVA 5,5 % » — une ligne par taux d'une commande composée en TTC. */
  readonly recapVatRate: string;
  /**
   * Le total d'un pro **au compte**, hors taxe (F5, plan
   * `bons-et-facture-concordants`) : la TVA se calcule une fois sur le mois,
   * et un TTC par bon contredirait la facture de quelques centimes.
   */
  readonly totalPretax: string;
  /** La ligne qui dit où sont la TVA et le TTC : libellé, puis valeur. */
  readonly recapTaxLater: string;
  readonly recapTaxLaterValue: string;
  /** La même valeur, pour une commande qui a sa propre facture. */
  readonly recapTaxOnOwnInvoice: string;
  /**
   * Le bloc du QR de retrait. Il est **dans le corps** et non en pièce jointe :
   * c'est la seule chose qu'on vient chercher debout devant un comptoir, et un
   * PDF à ouvrir sur un téléphone, la main sur la porte, ne se scanne pas.
   */
  readonly qrTitle: string;
  readonly qrLine: string;
  /** Le texte alternatif de l'image du QR. `{ref}` — lu quand les images sont bloquées. */
  readonly qrAlt: string;
  /**
   * Le libellé du bouton « Itinéraire » d'une commande EN RETRAIT (plan
   * `plan-textes-des-e-mails.md`, E4, S7). Le lien, lui, vient des données :
   * le point GPS du site, sinon son adresse figée dans la commande.
   */
  readonly itinerary: string;
  /**
   * Le seul bouton (décision du 2026-11-07) : il mène à CETTE commande, d'où
   * on la gère ou l'annule — le lien « gérer ou annuler » qui le doublait est retiré.
   */
  readonly cta: string;
}

/**
 * Ce que dit le courriel de **mise à disposition** — celui qui part quand
 * l'atelier scanne le QR de colisage.
 *
 * Il répond à **une** question et pas deux : où et quand venir la chercher. Le
 * récapitulatif des montants était le travail de la confirmation ; le répéter
 * ici ferait relire un décompte à quelqu'un qui met son manteau.
 *
 * Deux titres et deux chapeaux, parce qu'un retrait et une livraison ne
 * demandent pas la même chose au client : l'un doit se déplacer, l'autre doit
 * être là.
 */
export interface OrderReadyCopy {
  /** Objet du message. `{ref}` = le numéro de commande. */
  readonly subject: string;
  readonly kicker: string;
  /** Le même titre en retrait et en livraison (2026-10-28). */
  readonly title: string;
  readonly introPickup: string;
  readonly introDelivery: string;
  /** Le point de retrait, ou l'adresse servie. */
  readonly whereLabel: string;
  readonly contentLabel: string;
  /** `{count}` = le nombre de pièces. */
  readonly piecesLabel: string;
  /** Une ligne au poids : `{name}`, `{weight}` — cf. `recapWeighed`. */
  readonly weighedLabel: string;
  /**
   * Le QR, **à nouveau**. Il était déjà dans la confirmation, et le répéter
   * n'est pas une redite : c'est MAINTENANT qu'on s'en sert, et personne ne
   * remonte un fil de courriels le téléphone à la main devant un comptoir.
   */
  readonly qrTitle: string;
  readonly qrLine: string;
  /** Le texte alternatif de l'image du QR. `{ref}` — lu quand les images sont bloquées. */
  readonly qrAlt: string;
  /**
   * Le libellé du bouton « Itinéraire » d'une commande EN RETRAIT (plan
   * `plan-textes-des-e-mails.md`, E4, S7). Le lien, lui, vient des données :
   * le point GPS du site, sinon son adresse figée dans la commande.
   */
  readonly itinerary: string;
  readonly cta: string;
  /**
   * Le **rappel** au client qui n'est pas venu (« Rappel au client », depuis
   * la Supervision, Hugo 2026-10-25) : le même courriel, QR compris, mais il
   * ne dit plus « c'est prêt » — il dit « elle vous attend, à tel point ».
   * `{ref}` = le numéro de commande.
   */
  readonly subjectReminder: string;
  readonly kickerReminder: string;
  readonly titleReminder: string;
  /** `{site}` = le point de retrait figé à la commande. */
  readonly introReminder: string;
  /** Le même, pour une commande qui n'a pas figé le nom de son point. */
  readonly introReminderWithoutSite: string;
}

/**
 * Ce que dit le courriel **« Votre commande prend du retard »** — le geste
 * « Avertir le client » de la Supervision (Hugo, 2026-10-25), quand la fin du
 * créneau de retrait est passée et que la commande n'est pas prête.
 *
 * 🔴 **Aucune heure.** On ne sait pas quand elle le sera : une heure inventée
 * coûte plus qu'aucune. Le client sera prévenu par le courriel « prête ».
 */
export interface OrderDelayedCopy {
  /** Le sous-titre du bandeau d'en-tête, sous l'enseigne — rendu en capitales. */
  readonly kicker: string;
  /** Objet du message. `{ref}` = le numéro de commande. */
  readonly subject: string;
  readonly title: string;
  /** Ce qui se passe, et ce qui suit : le courriel « prête ». */
  readonly intro: string;
  readonly referenceLabel: string;
  readonly whereLabel: string;
  readonly apology: string;
  readonly cta: string;
}

/**
 * Ce que dit le courriel de **départ en livraison** — celui qui part quand la
 * tournée quitte le dépôt (`documentation/livraisons/livreur/en-route.md`, PL3-D4).
 *
 * 🔴 **Aucune heure estimée.** On n'a pas d'estimation fiable par arrêt : une
 * heure fausse coûte plus qu'aucune heure. Le seul horaire dit est le CRÉNEAU
 * choisi à la commande, quand elle en a un. Ni nom ni téléphone du livreur.
 */
export interface DeliveryEnRouteCopy {
  /** Le sous-titre du bandeau d'en-tête, sous l'enseigne — rendu en capitales. */
  readonly kicker: string;
  readonly subject: string;
  readonly title: string;
  /** « Votre livreur est parti. Il arrive bientôt. » */
  readonly intro: string;
  readonly referenceLabel: string;
  readonly addressLabel: string;
  /** Le créneau de la commande, à la suite de l'adresse. `{start}`, `{end}`. */
  readonly windowBetween: string;
  /** Le créneau « avant ». `{end}`. */
  readonly windowBefore: string;
  /** L'heure précise d'une livraison. `{end}`. */
  readonly windowExact: string;
  readonly cta: string;
}

/**
 * **« Une commande vient d'être passée avec votre adresse »** — au
 * propriétaire du compte, jamais à celui qui commande. Ni lien, ni détail de
 * la commande : le lecteur n'est pas forcément celui qui a commandé.
 */
export interface OrderPlacedWithYourEmailCopy {
  /** Le sous-titre du bandeau d'en-tête, sous l'enseigne — rendu en capitales. */
  readonly kicker: string;
  readonly subject: string;
  /** `{firstName}`. */
  readonly title: string;
  /** Le même, quand on ne connaît pas le prénom. */
  readonly titleWithoutName: string;
  readonly intro: string;
  /** « Si c'est vous, il n'y a rien à faire ». */
  readonly ifItIsYou: string;
  readonly footer: string;
}

/**
 * « Votre commande n'a pas été retirée » — « Prévenir le client », décidé par
 * la supervision du comptoir. Aucun montant ni somme due : rien n'a été
 * encaissé.
 */
export interface OrderNotCollectedCopy {
  /** Le sous-titre du bandeau d'en-tête, sous l'enseigne — rendu en capitales. */
  readonly kicker: string;
  /** Objet du message. `{ref}` = le numéro de commande. */
  readonly subject: string;
  readonly title: string;
  /** Ce qui s'est passé : le créneau est passé, rien n'a été encaissé. */
  readonly intro: string;
  /** La sortie : contacter la boutique. */
  readonly contact: string;
  readonly referenceLabel: string;
  readonly whereLabel: string;
}

/** La famille « commande », une section par clé du registre. */
export interface OrderMailsCopy {
  readonly "customer.order-placed": OrderPlacedCopy;
  readonly "customer.order-ready": OrderReadyCopy;
  readonly "customer.delivery-en-route": DeliveryEnRouteCopy;
  readonly "customer.order-delayed": OrderDelayedCopy;
  readonly "customer.order-not-collected": OrderNotCollectedCopy;
  readonly "customer.order-placed-with-your-email": OrderPlacedWithYourEmailCopy;
}
