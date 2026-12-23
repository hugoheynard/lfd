import { SAME_SENSE, type MailValueCards } from "./mail-value-card.types.js";

/**
 * **Les fiches des valeurs de facturation et de prélèvement** — et des
 * dates et montants, que trois e-mails emploient chacun dans son sens.
 * Exemples des données d'exemple (`specimens/`), relevés le 2026-11-07.
 */
export const BILLING_VALUE_CARDS: Pick<
  MailValueCards,
  | "amount"
  | "buyer"
  | "creditor"
  | "debtor"
  | "day"
  | "document"
  | "days"
  | "due"
  | "invoice"
  | "number"
  | "numbers"
  | "period"
  | "pieces"
  | "seller"
  | "statement"
  | "title"
  | "total"
  | "validUntil"
> = {
  amount: {
    label: "Montant du prélèvement",
    description:
      "Le montant prélevé, ou annulé ; dans « annoncé précédemment », le montant annoncé avant le rectificatif.",
    example: "1 234,56 €",
    senses: {
      "customer.collection-notice": SAME_SENSE,
      "customer.order-placed": {
        label: "Livraison offerte",
        description:
          "Ce que la livraison aurait coûté, offerte par le franco ou par une promotion : affiché, jamais déduit du total.",
        example: "24,00 €",
      },
      "customer.order-cancelled": {
        label: "Montant remboursé",
        description:
          "Le montant payé par carte, pas encore remboursé, qui sera rendu sur la carte.",
        example: "13,67 €",
      },
      "customer.order-revised": {
        label: "Écart de total",
        description:
          "La différence entre le nouveau total TTC et l'ancien : réglée par carte, ou remboursée sur la carte.",
        example: "2,00 €",
      },
      "customer.order-change-applied": {
        label: "Écart de total",
        description:
          "La différence entre le nouveau total et l'ancien, en plus ou en moins : en HT pour un pro au compte, en TTC sinon.",
        example: "4,50 €",
      },
      "staff.link-payment-received": {
        label: "Montant encaissé",
        description: "Le montant payé par le lien, tel que le prestataire l'a encaissé.",
        example: "123,45 €",
      },
      "customer.order-shortfall-refunded": {
        label: "Montant remboursé",
        description:
          "Le reste d'un départ incomplet que le prestataire de paiement a rendu sur la carte — une part, telle qu'il l'a confirmée.",
        example: "11,40 €",
      },
      "folie-event.ticket-resold": {
        label: "Montant rendu au vendeur",
        description: "Ce que le vendeur d'un billet reçoit, sur la carte qui a payé ce billet.",
        example: "18,00 €",
      },
    },
  },
  buyer: {
    label: "Client facturé",
    description: "Le nom du client à qui la facture est adressée.",
    example: "EXEMPLE — SAS des Trois Ponts",
    senses: {
      "customer.invoice-issued": SAME_SENSE,
      "customer.quote-sent": {
        label: "Destinataire du devis",
        description: "Le nom du client ou de l'acheteur à qui le devis est adressé.",
        example: "EXEMPLE — SAS des Trois Ponts",
      },
      "customer.credit-note-issued": SAME_SENSE,
      "customer.period-quote": {
        label: "Organisme destinataire",
        description: "Le nom de l'organisme payeur à qui le devis de période est adressé.",
        example: "EXEMPLE — Caserne des Alpes",
      },
    },
  },
  creditor: {
    label: "Créancier",
    description: "Le nom de la société qui prélève.",
    example: "EXEMPLE — CRAZEATIVITY",
  },
  debtor: {
    label: "Titulaire du compte prélevé",
    description: "Le nom du titulaire du compte bancaire prélevé.",
    example: "EXEMPLE — SAS des Trois Ponts",
  },
  day: {
    label: "Date du prélèvement",
    description:
      "La date du prélèvement ; dans « nouvelle présentation », celle du prélèvement rejeté ; dans « annoncé précédemment », celle annoncée avant le rectificatif.",
    example: "jeudi 15 octobre 2026",
    senses: {
      "customer.collection-notice": SAME_SENSE,
      "customer.order-cancelled": {
        label: "Jour de la commande",
        description:
          "Le jour de service de la commande annulée ; dans les phrases du bon de fidélité, le dernier jour de validité du bon.",
        example: "mardi 8 septembre",
      },
      "staff.link-payment-received": {
        label: "Création du lien",
        description: "Le jour et l'heure où le lien de paiement a été créé, en heure de Paris.",
        example: "mardi 13 octobre à 10:00",
      },
      "staff.production-dossier": {
        label: "Jour de production",
        description: "Le jour du plan de production arrêté ou complété.",
        example: "mercredi 7 octobre 2026",
      },
      "staff.production-dossier-updated": {
        label: "Jour de production",
        description: "Le jour du plan de production dont le dossier est renvoyé.",
        example: "mercredi 7 octobre 2026",
      },
    },
  },
  document: {
    label: "Nom du mandat",
    description: "Le nom du mandat à signer, selon son schéma SEPA (particulier ou entreprise).",
    example: "mandat de prélèvement SEPA",
  },
  days: {
    label: "Délai de paiement",
    description:
      "Le délai légal de paiement d'un organisme public, en jours, compté à partir du dépôt de la facture sur Chorus Pro.",
    example: "30",
  },
  due: {
    label: "Échéance de la facture",
    description: "La date avant laquelle la facture au virement doit être réglée.",
    example: "jeudi 15 octobre 2026",
  },
  invoice: {
    label: "Facture corrigée",
    description: "Le numéro de la facture que l'avoir corrige.",
    example: "EXEMPLE-FA-0001",
  },
  number: {
    label: "Numéro de facture",
    description: "Le numéro de la facture.",
    example: "EXEMPLE-FA-0001",
    senses: {
      "customer.invoice-issued": SAME_SENSE,
      "customer.quote-sent": {
        label: "Numéro du devis",
        description: "Le numéro du devis libre, dans la suite des devis de la société.",
        example: "EXEMPLE-DV-0001",
      },
      "customer.credit-note-issued": {
        label: "Numéro de l'avoir",
        description: "Le numéro de l'avoir, dans la suite des factures de la société.",
        example: "EXEMPLE-AV-0001",
      },
      "customer.collection-notice": SAME_SENSE,
      "customer.in-house-recap": {
        label: "Numéro du récapitulatif",
        description: "Le numéro du récapitulatif des BL d'un restaurant maison.",
        example: "EXEMPLE-RBL-202610-0001",
      },
      "customer.period-quote": {
        label: "Numéro du devis",
        description: "Le numéro du devis de période, partagé par ses versions.",
        example: "EXEMPLE-D-20261031-1",
      },
    },
  },
  numbers: {
    label: "Numéros de facture",
    description: "Les numéros des factures que le prélèvement règle, séparés par des virgules.",
    example: "EXEMPLE-FA-0001, EXEMPLE-FA-0002",
  },
  period: {
    label: "Période facturée",
    description: "La période des commandes que la facture couvre.",
    example: "du 21 au 27 septembre 2026",
    senses: {
      "customer.invoice-issued": SAME_SENSE,
      "customer.in-house-recap": {
        label: "Mois du récapitulatif",
        description: "Le mois civil dont le récapitulatif reprend les BL remis.",
        example: "octobre 2026",
      },
      "customer.period-quote": {
        label: "Période du devis",
        description: "La période des commandes que le devis chiffre, son dernier jour compris.",
        example: "du 01/10/2026 au 31/10/2026",
      },
    },
  },
  pieces: {
    label: "Ce que le prélèvement règle",
    description:
      "L'arrêté de facturation, la facture ou les factures prélevées, déjà mis en phrase.",
    example: "de l'arrêté de facturation EXEMPLE-ARR-0001",
    senses: {
      "customer.collection-notice": SAME_SENSE,
      "staff.production-dossier": {
        label: "Nombre de pièces",
        description: "Le nombre de pièces à produire, avec son mot.",
        example: "40 pièces",
      },
    },
  },
  seller: {
    label: "Vendeur",
    description: "Le nom de la société qui émet la facture.",
    example: "EXEMPLE — CRAZEATIVITY",
    senses: {
      "customer.invoice-issued": SAME_SENSE,
      "customer.quote-sent": SAME_SENSE,
      "customer.credit-note-issued": SAME_SENSE,
      "customer.period-quote": {
        label: "Vendeur",
        description: "Le nom de la société qui adresse le devis et émettra la facture.",
        example: "EXEMPLE — CRAZEATIVITY",
      },
    },
  },
  statement: {
    label: "Référence de l'arrêté",
    description: "La référence de l'arrêté de facturation que le prélèvement règle.",
    example: "EXEMPLE-ARR-0001",
  },
  title: {
    label: "Titre de l'e-mail",
    description: "Le titre de la facture tel que l'e-mail l'affiche, repris dans l'objet.",
    example: "Votre facture EXEMPLE-FA-0001",
    senses: {
      "customer.invoice-issued": SAME_SENSE,
      "customer.quote-sent": {
        label: "Titre du devis",
        description: "« Votre devis » suivi de son numéro, repris dans l'objet.",
        example: "Votre devis EXEMPLE-DV-0001",
      },
      "customer.credit-note-issued": {
        label: "Titre de l'avoir",
        description: "« Votre avoir » suivi de son numéro, repris dans l'objet.",
        example: "Votre avoir EXEMPLE-AV-0001",
      },
      "customer.in-house-recap": {
        label: "Titre de l'e-mail",
        description: "Le titre du récapitulatif tel que l'e-mail l'affiche, repris dans l'objet.",
        example: "Récapitulatif des BL EXEMPLE-RBL-202610-0001",
      },
      "customer.period-quote": {
        label: "Titre de l'e-mail",
        description: "Le titre du devis tel que l'e-mail l'affiche, repris dans l'objet.",
        example: "Devis EXEMPLE-D-20261031-1",
      },
      "customer.collection-notice": {
        label: "Nature de l'avis",
        description:
          "Premier avis, rectificatif ou annulation : le titre de l'avis, repris dans l'objet.",
        example: "Avis de prélèvement",
      },
      "customer.sub-account-activity": {
        label: "Ce qui s'est passé",
        description: "Le titre de l'événement de commande du site, repris dans l'objet.",
        example: "Commande passée par un de vos sites",
      },
      "customer.sub-account-gesture": {
        label: "Ce qui s'est passé",
        description: "Le titre du geste du site hors commande, repris dans l'objet.",
        example: "Problème signalé par un de vos sites",
      },
      "folie-event.team-message": {
        label: "Objet du message",
        description: "L'objet que l'équipe a écrit à ses inscrits, repris en titre.",
        example: "EXEMPLE — Les portes ouvrent à 20 h",
      },
    },
  },
  validUntil: {
    label: "Validité du devis",
    description: "Le dernier jour où le devis vaut ; passé ce jour, il ne se facture plus.",
    example: "vendredi 30 octobre 2026",
  },
  total: {
    label: "Total TTC de la facture",
    description: "Le montant TTC de la facture.",
    example: "1 234,56 €",
    senses: {
      "customer.invoice-issued": SAME_SENSE,
      "customer.quote-sent": {
        label: "Montant du devis",
        description: "Le total TTC du devis, que la facture reprendra.",
        example: "123,45 €",
      },
      "customer.credit-note-issued": {
        label: "Montant de l'avoir",
        description: "Le total TTC de l'avoir.",
        example: "123,45 €",
      },
      "customer.period-quote": {
        label: "Total TTC du devis",
        description: "Le montant TTC de la facture que le devis annonce.",
        example: "1 234,56 €",
      },
      "customer.order-revised": {
        label: "Nouveau total",
        description:
          "Le total de la commande après la modification : TTC pour un particulier, HT pour un pro au compte, TTC puis HT pour un pro qui paie par carte.",
        example: "13,67 €",
      },
    },
  },
};
