/** Ce qu'on dit d'un e-mail au staff : son intitulé, qui le reçoit, quand il part. */
export interface MailLabel {
  readonly title: string;
  readonly recipient: string;
  readonly moment: string;
}

/**
 * **Les intitulés des 33 e-mails du registre** (`B2bMails`,
 * `apps/lfd-api/src/mail/channels/templates/b2b-mails.ts`) — la seule source :
 * l'écran de l'éditeur et les textes que l'API sert au staff (la cloche d'un
 * e-mail non reçu) la lisent. Un test de l'API refuse une clé du registre
 * sans intitulé. Une clé inconnue s'affiche telle quelle (`mailLabel`).
 */
const MAIL_LABELS: Readonly<Record<string, MailLabel>> = {
  "customer.order-placed": {
    title: "Commande passée",
    recipient: "Le client",
    moment: "quand il passe sa commande",
  },
  "customer.order-ready": {
    title: "Commande prête",
    recipient: "Le client",
    moment:
      "quand sa commande est prête, au comptoir ou en livraison — et, au retrait, au « Rappel au client » de la Supervision",
  },
  "customer.order-delayed": {
    title: "Commande en retard",
    recipient: "Le client",
    moment:
      "« Avertir le client » à la Supervision, quand un retrait n’est pas prêt à la fin du créneau",
  },
  "customer.order-not-collected": {
    title: "Commande non retirée",
    recipient: "Le client",
    moment:
      "« Prévenir le client » au comptoir, décidé par la supervision après qu’une commande à régler en boutique a été déclarée non retirée",
  },
  "customer.delivery-en-route": {
    title: "Livraison en route",
    recipient: "Le client",
    moment: "au départ de la tournée qui le livre",
  },
  "customer.order-placed-with-your-email": {
    title: "Commande passée avec votre adresse",
    recipient: "Le titulaire du compte",
    moment: "quand quelqu’un commande sans se connecter avec son adresse",
  },
  "customer.payment-failed": {
    title: "Paiement refusé",
    recipient: "Le client",
    moment: "quand son paiement en ligne est refusé",
  },
  "customer.payment-expired": {
    title: "Paiement arrivé trop tard",
    recipient: "Le client",
    moment: "quand la clôture de la journée annule sa commande impayée",
  },
  "customer.order-modification-failed": {
    title: "Modification non appliquée",
    recipient: "Le client qui a modifié sa commande",
    moment:
      "quand sa modification payée ne peut plus s’appliquer, et que le complément lui est rendu",
  },
  "customer.order-payment-link": {
    title: "Lien de règlement",
    recipient: "L’acheteur",
    moment: "quand la comptabilité lui renvoie le lien pour payer",
  },
  "customer.order-cancelled": {
    title: "Commande annulée",
    recipient: "Le client",
    moment: "quand sa commande est annulée",
  },
  "customer.order-revised": {
    title: "Commande modifiée",
    recipient: "Le client qui a passé la commande",
    moment:
      "quand sa commande est modifiée, par lui ou par l’équipe, ou quand sa hausse payée par carte est appliquée — pas quand l’équipe applique sa demande",
  },
  "customer.order-change-applied": {
    title: "Modification demandée — appliquée",
    recipient: "Le client qui l’a demandée",
    moment: "quand l’équipe applique sa demande de modification",
  },
  "customer.order-change-refused": {
    title: "Modification demandée — refusée",
    recipient: "Le client qui l’a demandée",
    moment: "quand l’équipe refuse sa demande de modification, avec son mot",
  },
  "customer.order-shortfall": {
    title: "Commande incomplète — écrit par l’équipe",
    recipient: "Le client qui a passé la commande",
    moment:
      "quand l’équipe écrit au client après la décision d’un départ incomplet — jamais automatiquement ; les paragraphes sont la proposition qu’elle relit avant d’envoyer",
  },
  "customer.order-shortfall-refunded": {
    title: "Reste remboursé sur la carte",
    recipient: "Le client qui a passé la commande",
    moment:
      "quand le prestataire confirme le remboursement du reste d’un départ incomplet payé par carte — une part rendue, un e-mail ; jamais pour un remboursement réglé autrement",
  },
  "customer.invoice-issued": {
    title: "Facture émise",
    recipient: "La facturation du payeur et des sous-comptes",
    moment: "à l’émission de la facture",
  },
  "customer.quote-sent": {
    title: "Devis libre envoyé",
    recipient:
      "La facturation du client (contact de facturation, sinon le détenteur), ou l’adresse de l’acheteur ponctuel",
    moment:
      "à l’envoi d’un devis libre en envoi automatique, ou au clic « Envoyer le devis » en envoi manuel",
  },
  "customer.credit-note-issued": {
    title: "Avoir émis (facture libre)",
    recipient:
      "Les destinataires de sa facture : la facturation du client, ou l’adresse de l’acheteur ponctuel",
    moment:
      "à l’émission de l’avoir d’une facture libre en envoi automatique, ou au clic « Envoyer l’avoir » ; jamais pour l’avoir d’une facture de bons",
  },
  "customer.in-house-recap": {
    title: "Récapitulatif des BL d’un restaurant maison",
    recipient: "La facturation du restaurant, sinon son détenteur",
    moment:
      "le 1er du mois, pour le mois clos ; à la réémission d’un rectificatif, et quand l’équipe renvoie l’e-mail",
  },
  "customer.period-quote": {
    title: "Devis de période",
    recipient: "La facturation de l’organisme payeur",
    moment:
      "à la clôture d’une période d’un payeur public sur devis, et quand l’équipe renvoie le devis",
  },
  "customer.collection-notice": {
    title: "Avis de prélèvement",
    recipient: "La société payeuse",
    moment: "avant un prélèvement, à sa correction ou à son annulation",
  },
  "customer.mandate-to-sign": {
    title: "Mandat de prélèvement à signer",
    recipient: "Le client",
    moment: "quand son mandat SEPA est prêt à signer",
  },
  "customer.access-opened": {
    title: "Accès ouvert",
    recipient: "Le client",
    moment: "à l’ouverture de son accès à l’espace",
  },
  "customer.company-attached": {
    title: "Société ajoutée à l’espace",
    recipient: "Le client",
    moment: "quand une société de plus apparaît dans son espace",
  },
  "customer.holder-transferred": {
    title: "Détention de l’espace transférée",
    recipient: "L’ancien détenteur",
    moment: "quand l’équipe confie la détention de son espace à une autre adresse",
  },
  "customer.login-method-linked": {
    title: "Méthode de connexion ajoutée",
    recipient: "Le client",
    moment: "quand une méthode de connexion s’ajoute à son compte",
  },
  "customer.password-reset": {
    title: "Changement de mot de passe",
    recipient: "Le client",
    moment: "quand il le demande depuis son profil",
  },
  "customer.marketing-confirm": {
    title: "Confirmation d’inscription aux offres",
    recipient: "Le client",
    moment: "quand il coche une case d’offres avec une adresse pas encore vérifiée",
  },
  "customer.recurring-sales-terms-changed": {
    title: "Nouvelles conditions de vente d’un panier récurrent",
    recipient: "L’acheteur d’un panier récurrent actif ou en pause",
    moment: "quand le PDF des CGV de sa clientèle est déposé, 30 jours avant qu’elles s’appliquent",
  },
  "customer.sub-account-activity": {
    title: "Commande d’un site",
    recipient: "Les membres du compte principal",
    moment: "quand un de leurs sites commande, annule ou ne paie pas",
  },
  "customer.sub-account-gesture": {
    title: "Geste d’un site",
    recipient: "Les membres du compte principal",
    moment: "quand un de leurs sites change une adresse, un contact, un RIB…",
  },
  "staff.appointment-booked": {
    title: "Rendez-vous réservé",
    recipient: "La boîte de l’équipe",
    moment: "quand un client réserve un créneau",
  },
  "staff.account-alert": {
    title: "Alerte sur un compte",
    recipient: "La boîte de l’équipe",
    moment: "quand une alerte se déclenche sur un compte",
  },
  "staff.invited": {
    title: "Invitation au back-office",
    recipient: "Le membre de l’équipe",
    moment: "à l’ouverture de son accès",
  },
  "staff.password-reset": {
    title: "Nouveau mot de passe",
    recipient: "Le membre de l’équipe",
    moment: "quand on lui envoie un lien de mot de passe",
  },
  "staff.access-suspended": {
    title: "Accès suspendu",
    recipient: "Le membre de l’équipe",
    moment: "quand son accès est fermé",
  },
  "staff.access-restored": {
    title: "Accès rétabli",
    recipient: "Le membre de l’équipe",
    moment: "quand son accès est rouvert",
  },
  "staff.production-dossier": {
    title: "Dossier du fournil",
    recipient: "L’équipe du fournil",
    moment: "à l’arrêt et à l’achèvement de la journée de production",
  },
  "staff.production-dossier-updated": {
    title: "Dossier du fournil mis à jour",
    recipient: "Un destinataire du dossier dont la version est dépassée",
    moment: "quand l’équipe renvoie le dossier de la version courante",
  },
  "staff.support-requested": {
    title: "Demande de rappel",
    recipient: "La boîte de l’équipe",
    moment: "quand un client demande à être rappelé",
  },
  "staff.customer-request": {
    title: "Demande d’un client",
    recipient: "La boîte de l’équipe",
    moment: "quand un client écrit ou signale un problème",
  },
  "staff.link-payment-received": {
    title: "Paiement reçu par lien",
    recipient: "La boîte de l’équipe",
    moment: "à chaque paiement encaissé par un lien de paiement",
  },
  "staff.pay-link-test": {
    title: "Lien de paiement d’essai",
    recipient: "Le membre de l’équipe choisi",
    moment: "quand on lui envoie un lien de paiement d’essai de 1 €",
  },
  "ops.deploy-check": {
    title: "Contrôle de mise en service",
    recipient: "L’admin de secours",
    moment: "après chaque déploiement",
  },
  "agency.vitrine-notice": {
    title: "Annonce de la vitrine",
    recipient: "Le contact de l’agence",
    moment: "à chaque annonce aux abonnés de la vitrine",
  },
  "folie-event.tickets": {
    title: "Billets de Folie Events",
    recipient: "La personne inscrite ou l’acheteur",
    moment: "à l’inscription, au paiement, ou quand l’équipe renvoie les billets",
  },
  "folie-event.already-registered": {
    title: "Vous avez déjà vos billets",
    recipient: "La personne qui redemande des billets",
    moment: "quand son adresse a déjà le maximum de billets de la soirée",
  },
  "folie-event.ticket-links": {
    title: "Retrouver mes billets",
    recipient: "La personne qui demande ses liens",
    moment: "quand elle demande les liens de ses billets à venir",
  },
  "folie-event.reminder": {
    title: "Rappel de la veille",
    recipient: "La personne inscrite ou l’acheteur",
    moment: "moins de 24 heures avant la soirée",
  },
  "folie-event.ticket-cancelled": {
    title: "Billet annulé",
    recipient: "Le porteur du billet",
    moment: "quand il rend son billet, ou que l’équipe l’annule",
  },
  "folie-event.event-cancelled": {
    title: "Soirée annulée",
    recipient: "Chaque personne inscrite, acheteur ou invité",
    moment: "quand l’équipe annule la soirée",
  },
  "folie-event.session-rescheduled": {
    title: "Séance reportée",
    recipient: "Chaque personne inscrite, acheteur ou invité de la séance",
    moment: "quand l’équipe reporte la séance, avec les billets neufs",
  },
  "folie-event.offered": {
    title: "Billet offert",
    recipient: "La personne invitée",
    moment: "quand l’équipe lui offre un billet",
  },
  "folie-event.transfer-offered": {
    title: "Billet à accepter",
    recipient: "La personne à qui l’on donne un billet",
    moment: "quand un porteur lui donne son billet",
  },
  "folie-event.transfer-accepted": {
    title: "Billet donné",
    recipient: "Le porteur qui a donné son billet",
    moment: "quand la personne à qui il le donne l’accepte",
  },
  "folie-event.ticket-resold": {
    title: "Billet vendu",
    recipient: "Le porteur qui a mis son billet en vente",
    moment: "quand son billet est acheté et son remboursement demandé",
  },
  "folie-event.team-message": {
    title: "Message aux inscrits",
    recipient: "Chaque personne qui tient un billet de la séance",
    moment: "quand l’équipe écrit aux inscrits d’une soirée",
  },
};

/** L"intitulé d"un e-mail ; sa clé, faute de mieux. */
export function mailLabel(mail: string): MailLabel {
  return MAIL_LABELS[mail] ?? { title: mail, recipient: "", moment: "" };
}

/** « Le client, quand il passe sa commande » — vide pour une clé inconnue. */
export function mailWhoAndWhen(mail: string): string {
  const { recipient, moment } = mailLabel(mail);
  return recipient === "" ? "" : `${recipient}, ${moment}`;
}

/** Les clés des e-mails qui ont un intitulé — les choix du filtre « Modèle » du suivi des envois. */
export function labeledMailTemplates(): readonly string[] {
  return Object.keys(MAIL_LABELS);
}
