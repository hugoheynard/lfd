import type { StaffAction, StaffResource } from "./staff-access.js";

/** Ce qu'ouvre chaque niveau d'un droit, en une phrase pour qui règle les rôles. */
export type StaffResourceScope = Readonly<Record<StaffAction, string>>;

/**
 * **Ce que chaque droit ouvre, dit à qui règle les rôles** (Hugo, 2026-10-02 :
 * « pour chaque droit, une description plus claire, une phrase expliquant le
 * scope »).
 *
 * `read` dit ce que la LECTURE ouvre ; `write` ce que l'ÉCRITURE AJOUTE — elle
 * emporte toujours la lecture. Quand un niveau n'ouvre rien, la phrase le dit
 * plutôt que de rester vide : un niveau muet se lit comme un oubli.
 *
 * 🔴 Chaque phrase a été établie depuis le CODE le 2026-10-02 — les gardes des
 * routes `/admin/*` et `/pim/*` (`@AdminSurface`, `@RequirePermission`,
 * `@RequireAnyPermission`), les lectures conditionnées par `hasStaffPermission`,
 * et les gardes de route du back-office (`permissionGuard`). Une phrase qui
 * nomme un AUTRE droit nécessaire (« l'écran demande aussi… ») décrit un garde
 * de route parent tel qu'il était ce jour-là : ce n'est pas une règle, c'est
 * un constat, et il se revérifie quand le garde bouge.
 *
 * Fichier à part de `staff-access.ts`, qui dépasse déjà de loin la taille
 * admise : la table est longue et ne change pas pour les mêmes raisons que le
 * modèle — elle suit les écrans, le modèle suit les décisions d'accès.
 *
 * Le `Record` exhaustif fait qu'une ressource ajoutée sans sa phrase ne
 * compile pas.
 */
export const STAFF_RESOURCE_SCOPES: Readonly<Record<StaffResource, StaffResourceScope>> = {
  pim_catalog: {
    read: "Consulter le référentiel produit : fiches et leur historique, familles, allergènes, ingrédients, appellations, opérations, limites de commande. Ouvre aussi l'espace Référentiel, que ses autres droits supposent, et les fiches vers lesquelles mène le panneau « où sert cette image » de la Médiathèque.",
    write:
      "Créer et modifier fiches et familles, leurs allergènes, ingrédients et opérations — y compris publier ou dépublier une fiche. Ouvre aussi les outils d'agent.",
  },
  pim_channels: {
    read: "Voir ce qui sort du référentiel : les révisions du catalogue et leurs écarts, les produits proposés à la plateforme et ce qu'elle en a reçu.",
    write:
      "Diffuser : créer une révision, choisir les produits proposés à la plateforme et les y pousser — un geste que les clients voient, et qui ne se reprend pas.",
  },
  pim_settings: {
    read: "Voir les points de vente et les contextes de vente du référentiel.",
    write:
      "Créer, modifier ou retirer un point de vente ou un contexte de vente, et générer ou révoquer le QR code d'une table.",
  },
  pim_tax: {
    read: "Voir les taux de TVA et les règles comptables du référentiel (méthode et ratio du prix pro).",
    write:
      "Créer ou modifier un taux de TVA et les règles comptables — et lire le journal fiscal, qui demande ce niveau.",
  },
  allergen_matrix: {
    read: "Lire la matrice des allergènes — chaque déclinaison et les allergènes qu'elle contient ou peut contenir en traces — et l'exporter en PDF ou en tableur, sans ouvrir les fiches.",
    write:
      "Aucun geste de plus : la matrice se lit, elle se corrige dans les fiches (Référentiel — Catalogue).",
  },
  media_library: {
    read: "Ouvrir l'écran Médiathèque : parcourir le fonds d'images, ses imports en échec, et savoir quelles fiches affichent chaque image. Aller voir ces fiches demande Référentiel — Catalogue en lecture.",
    write: "Déposer des images, les taguer, les décrire et les retirer du fonds.",
  },
  b2b_companies: {
    read: "Voir tous les comptes clients : liste, fiche complète (identité, conditions, KBIS, adresses, contacts, membres), export, activations, accès à remettre. Ouvre aussi les sections Commercial et Admin du menu.",
    write:
      "Créer et modifier un compte — identité, conditions, adresses, contacts, statut, KBIS —, et rattacher un accès. Décider à la porte pour le client relève de « Décider à la porte ».",
  },
  b2b_orders: {
    read: "Voir les commandes de tous les clients, leur bon PDF et le détail des prix appliqués. Fournit aussi le catalogue vendable et l'historique du client à qui saisit une commande. La preuve de livraison d'une commande demande « Preuves de livraison ».",
    write:
      "N'ajoute qu'un geste : renvoyer au client le rappel de retrait. Passer une commande relève de « Passer une commande pro ».",
  },
  b2b_place_order: {
    read: "N'ouvre rien : il n'y a rien à lire dans ce geste, seule l'écriture compte.",
    write:
      "Composer et passer une commande au nom d'un client pro — devis, brouillon, passation. Demande aussi Commandes en lecture (catalogue et historique du client), et Comptoir en lecture pour saisir depuis le comptoir.",
  },
  b2b_offer_order: {
    read: "N'ouvre rien : il n'y a rien à lire dans ce geste, seule l'écriture compte.",
    write:
      "Passer une commande offerte : composée comme si le client la payait, puis ramenée à zéro, avec un motif obligatoire (dégustation, événement, geste commercial…). Demande aussi « Passer une commande pro ».",
  },
  b2b_cancel_order: {
    read: "N'ouvre rien : il n'y a rien à lire dans ce geste, seule l'écriture compte.",
    write:
      "Annuler une commande que le fournil n'a pas encore inscrite — total nul, ou carte pas encore payée (le paiement est alors fermé chez Stripe). Le client reçoit un courriel ; un bon de fidélité utilisé lui est rendu. Demande aussi Commandes en lecture pour ouvrir la commande.",
  },
  b2b_orders_shortfall: {
    read: "N'ouvre rien : il n'y a rien à lire dans ce geste, seule l'écriture compte.",
    write:
      "Décider du départ d'une commande dont le colisage a signalé un manque : ce qui est au bac part, le reste est abandonné, et le bon de livraison comme les montants à facturer suivent. Définitif. Demande aussi Commandes en lecture pour ouvrir la commande.",
  },
  b2b_order_review: {
    read: "Voir l'onglet « À vérifier » des commandes : celles qu'un client pro a passées seul et que personne n'a encore visées.",
    write:
      "Viser une commande passée par un client pro, avec une note facultative, ou retirer un visa. Une trace seulement : rien ne se bloque. Viser acquitte les alertes de la commande. Demande aussi Commandes en lecture pour ouvrir la commande.",
  },
  b2b_counter: {
    read: "Chercher un client au comptoir et voir ce qu'il faut pour lui vendre — adresses, acheteurs, règlement au compte — sans ouvrir sa fiche complète.",
    write:
      "N'ajoute rien : le comptoir ne fait que lire ; la vente demande « Passer une commande pro ».",
  },
  b2b_counter_accounts: {
    read: "N'ouvre rien aujourd'hui : la liste des comptes du comptoir demande Comptes clients.",
    write:
      "Ouvrir au comptoir un compte pro sans SIRET ni RIB, réglé par virement, et y commander au compte avant que le commerce l'ait converti. Un crédit sans facture : l'agent atteste à l'ouverture avoir vu, ou non, une pièce d'identité.",
  },
  b2b_supervision: {
    read: "Suivre la journée de toutes les commandes, de la passation au retrait — préparation, colisage, retards, qualité — avec le nom des clients, particuliers compris, sans montant ni contact.",
    write: "Enregistrer un contrôle qualité et ses photos, et consulter les contrôles passés.",
  },
  b2b_subscriptions: {
    read: "Voir les paniers récurrents d'un client.",
    write:
      "N'ajoute rien aujourd'hui : aucun geste ne modifie un panier récurrent depuis le back-office.",
  },
  b2b_catalog: {
    read: "Retiré : n'ouvre plus rien, remplacé par Catalogue publié. Un rôle qui le porte encore ne gagne rien à le garder ; le seul geste est de le retirer.",
    write: "Retiré : n'ouvre plus rien, remplacé par Catalogue publié. Il ne s'accorde plus.",
  },
  lfc_catalog: {
    read: "Voir le catalogue publié — masquage, mise en avant, arrivées à valider, parité avec le référentiel, réception de ce qu'il diffuse — et l'exporter, pour les pros comme pour le public. Ses écrans demandent aussi Réglages plateforme en lecture.",
    write:
      "Masquer ou mettre en avant un produit, valider ce qui arrive, accepter ce que le référentiel diffuse, ajuster une opération côté vente.",
  },
  b2b_pricing: {
    read: "Voir les règles de prix, paliers, gabarits, engagements de volume, mercuriales des clients et le journal tarifaire. L'espace Tarification demande aussi Réglages plateforme en lecture.",
    write:
      "Poser, suspendre ou archiver une règle de prix ou un palier, appliquer un gabarit, engager un volume, rédiger la mercuriale d'un client.",
  },
  b2b_growth: {
    read: "Voir le cockpit commercial, les prospects, le marché et les statistiques de vente de tous les clients.",
    write:
      "Créer et suivre un prospect, choisir les zones et secteurs du marché étudié, relancer son calcul.",
  },
  b2b_appointments: {
    read: "Voir les rendez-vous clients. Le calendrier demande aussi Croissance en lecture.",
    write: "Prendre ou modifier un rendez-vous.",
  },
  b2b_commercial_appointment: {
    read: "Voir quand un prospect peut prendre rendez-vous : la grille de la semaine, la politique de réservation, les exceptions, l'aperçu des créneaux.",
    write:
      "Régler la grille, la politique et les exceptions — ce qui change les créneaux proposés aux prospects.",
  },
  b2b_commercial_alert: {
    read: "Voir les règles d'alerte globales, qui valent pour tous les comptes clients.",
    write: "Modifier ces règles — ce qui change les alertes levées sur chaque compte.",
  },
  b2b_sales_oversight: {
    read: "Voir le suivi commercial : chaque fiche ouverte, son niveau de travail, ce qui lui manque, qui la suit et les signaux (retard, accès renvoyés, adresses multiples). Montre le travail de chaque commercial.",
    write: "Confier, réattribuer ou retirer le commercial qui suit une fiche.",
  },
  b2b_support: {
    read: "Voir les demandes envoyées par les clients.",
    write: "Marquer une demande comme traitée.",
  },
  b2b_payments: {
    read: "Voir le RIB et le mandat de prélèvement d'un client, et ses justificatifs.",
    write: "Saisir le RIB d'un client, créer, envoyer, faire signer ou révoquer son mandat.",
  },
  b2b_accounting: {
    read: "Ouvrir la Comptabilité : nos entités juridiques et leurs coordonnées bancaires, le cycle de facturation, les liens de paiement, la fidélité, la liste des prélèvements bloqués, et la planche d'exemples des documents (bons et facture rendus sur des données fictives).",
    write:
      "Modifier nos entités émettrices — dont le compte qui reçoit l'argent —, créer ou annuler un lien de paiement, régler la fidélité. Ne donne pas le blocage du prélèvement, qui a son propre droit.",
  },
  company_finance: {
    read: "Ouvrir l'espace Finance : nos entités juridiques, le récapitulatif et la fiche des factures, l'export VE3, Chorus Pro et les liens de paiement — pour les écrans dont les adresses l'acceptent déjà. Ne donne ni l'essai d'un lien, ni l'administration du personnel.",
    write:
      "Agir dans l'espace Finance là où ses adresses l'acceptent déjà. Les gestes qui ont leur propre droit le gardent.",
  },
  manual_invoices: {
    read: "Voir les factures libres, leur calcul, leurs avoirs et leur aperçu ; les articles demandent aussi Finance, qui nomme leurs activités.",
    write:
      "Émettre une facture libre : l'entité, l'acheteur (un client, ou un acheteur saisi sur place), les lignes et le moyen choisis. Une facture émise ne se retire pas.",
  },
  b2b_accounting_adjustments: {
    read: "Voir la page Rattrapages — les bons servis que personne n'a constatés — et recevoir la cloche de chaque rattrapage fait par l'équipe, avec son motif.",
    write:
      "Rattraper après coup un geste oublié — le retrait d'une commande servie, l'arrêt resté ouvert d'une tournée —, avec son motif ; pointer et dépointer les bons avant leur facture ; proposer un rattrapage d'argent (une annulation constatée), qu'une autre personne valide. Le jour de réception d'un retrait rattrapé fixe le mois de facture, et ne pourra plus changer.",
  },
  b2b_accounting_adjustments_approval: {
    read: "N'ouvre rien : les propositions se lisent avec Rattrapages.",
    write:
      "Valider ou refuser les rattrapages d'argent proposés par les autres — une annulation constatée n'a lieu qu'à la validation. Ne permet pas de valider sa propre proposition.",
  },
  b2b_accounting_adjustments_self_approval: {
    read: "N'ouvre rien.",
    write:
      "Valider sa propre proposition de rattrapage, pour une équipe d'une seule personne. Demande aussi Validation des rattrapages ; la trace dit que la proposition a été validée par son auteur.",
  },
  b2b_accounting_adjustments_gesture: {
    read: "N'ouvre rien.",
    write:
      "Faire un geste commercial dans « Revoir le bon remis » : offrir des articles remis, ou les réduire d'un pourcentage ou à un prix, jamais sous la limite de prix. Demande aussi Rattrapages ; la revue suit la validation à quatre yeux.",
  },
  b2b_deferred_payment_block: {
    read: "N'ouvre rien : la liste des blocages se lit avec Comptabilité.",
    write:
      "Bloquer ou débloquer le prélèvement d'un client au crédit. L'écran demande aussi Comptabilité en lecture.",
  },
  b2b_collection_means: {
    read: "N'ouvre rien : le moyen d'encaissement d'un payeur se lit avec Comptabilité.",
    write:
      "Passer un payeur au compte du prélèvement au virement, ou l'inverse, et annuler un changement programmé. L'écran demande aussi Comptabilité en lecture.",
  },
  b2b_in_house_payers: {
    read: "N'ouvre rien : la nature « maison » d'un client se lit sur sa fiche, avec Comptes clients.",
    write:
      "Marquer un client comme un de nos restaurants, ou retirer ce marquage. Effet immédiat : plus rien ne lui est facturé ni prélevé, commandes déjà passées comprises. L'écran demande aussi Comptes clients en lecture.",
  },
  collection_test: {
    read: "Voir nos établissements et la liste des prélèvements d'essai. L'écran vit dans la Comptabilité, qui demande aussi son droit en lecture.",
    write:
      "Déclarer ou retirer un de nos établissements, générer et télécharger un fichier de prélèvement d'essai (il porte l'IBAN), marquer un essai remboursé.",
  },
  lfc_price_limits: {
    read: "Voir les limites sous lesquelles un prix ne descend pas, pro et publiques. L'écran vit dans la Comptabilité, qui demande aussi son droit en lecture.",
    write:
      "Poser, confirmer, archiver ou retirer une limite de prix — pour toute la vente, pros et particuliers.",
  },
  b2b_late_fee: {
    read: "Voir le montant et le taux de TVA de la surtaxe de retard. L'écran vit dans la Comptabilité, qui demande aussi son droit en lecture.",
    write:
      "Fixer, modifier ou supprimer la surtaxe de retard. L'afficher sur une commande n'en dépend pas.",
  },
  b2b_alerts: {
    read: "Voir les alertes en attente et les règles d'alerte d'un client. Les règles globales relèvent de « Règles d'alerte globales ».",
    write: "Acquitter une alerte, régler les règles d'alerte d'un client.",
  },
  lfc_product_limit_override: {
    read: "Voir les dépassements de limite de produit consignés sur une commande.",
    write:
      "En saisissant ou en modifiant une commande pour un client, passer outre la limite de commande d'un produit qui le permet. L'heure limite générale reste opposée.",
  },
  b2b_order_waivers: {
    read: "Voir les dérogations d'heure limite accordées à un client.",
    write:
      "Accorder ou retirer une dérogation : laisser un client commander après l'heure limite, pour un jour donné.",
  },
  b2b_feature_access: {
    read: "Voir si la boutique est ouverte, fermée ou en vitrine, et quelles adresses y gardent accès. L'écran vit dans Admin, qui demande aussi Comptes clients en lecture.",
    write:
      "Ouvrir ou fermer la vente en ligne, la mettre en vitrine, désigner les adresses qui gardent l'accès pour tester.",
  },
  b2b_client_notes: {
    read: "Lire les notes photo du commercial sur un compte client.",
    write: "Ajouter, modifier, réordonner ou retirer une note photo.",
  },
  b2b_settings: {
    read: "Voir les réglages du commerce : points de retrait et leurs créneaux, heures limites, pied de page. Les mentions légales relèvent de « Légal ». Ouvre aussi les espaces Réglages et B2B, que Catalogue publié et Tarification supposent.",
    write: "Modifier ces réglages — ce qui change l'offre faite à tous les clients.",
  },
  lfc_legal: {
    read: "Voir les mentions légales de la boutique — mentions, CGV particuliers et professionnels, confidentialité, cookies, accessibilité — et les PDF de référence des CGV.",
    write:
      "Rédiger ces mentions et déposer un PDF de référence des CGV — ce que la boutique oppose à tous les clients.",
  },
  lfc_operations: {
    read: "N'ouvre encore aucun écran : les opérations datées (Noël, Pâques, la galette) se lisent sous Référentiel et Catalogue publié jusqu'à leur bascule au commerce.",
    write:
      "Préparer une opération, la redater, changer sa clientèle, choisir ses articles, la masquer ou l'archiver — ce qui décide de ce que la boutique annonce et vend, et jusqu'à quand. L'écriture n'ouvre qu'à la bascule des opérations au commerce.",
  },
  lfc_order_gifts: {
    read: "Suivre les offres cadeau : combien de commandes les ont, payées ou non, combien il en reste, et combien de pièces.",
    write:
      "Créer une offre cadeau, changer son seuil, sa clientèle ou ses dates, la suspendre ou l'archiver — ce qui décide de ce que la boutique offre, et à combien de commandes.",
  },
  lfc_site_settings: {
    read: "Voir les sites : adresse, rôles (remet des commandes, approvisionné sur place ou par transfert, expédie), couleurs de la logistique, mise en place du comptoir.",
    write: "Créer, modifier ou archiver un site, régler ses rôles et ses couleurs.",
  },
  lfc_order_settings: {
    read: "Voir l'heure limite de commande, son rattrapage, et jusqu'à quand un client peut annuler.",
    write:
      "Modifier l'heure limite, son rattrapage ou l'annulation par le client — ce qui change, pour chaque client, jusqu'à quand il peut commander et revenir sur sa commande.",
  },
  lfc_order_opening: {
    read: "Voir si la prise de commande est ouverte, par clientèle (pros, particuliers).",
    write:
      "Ouvrir ou fermer la prise de commande, par clientèle — fermée, plus aucun client de cette clientèle ne peut commander.",
  },
  lfc_loyalty: {
    read: "N'ouvre encore aucun écran jusqu'à la bascule (F2) : la fidélité se lit sous Comptabilité. Ensuite : voir le programme de fidélité, les soldes de points des clients et les bons émis.",
    write:
      "Régler le programme, ajuster le solde d'un client, annuler un bon. N'ouvre encore aucun geste jusqu'à la bascule (F2).",
  },
  lfc_made_to_order: {
    read: "Voir quels articles sont sur mesure, à quelles sociétés ils sont réservés, et l'onglet « Articles réservés » d'une fiche client.",
    write:
      "Marquer un article sur mesure, régler sa visibilité aux autres pros, le réserver à une société ou l'en retirer.",
  },
  lfc_suggestions: {
    read: "Voir les suggestions décidées par l'équipe — ce qui les déclenche, ce qu'elles montrent, où, à qui et quand — leur ordre, et leurs chiffres (affichée, cliquée, ajoutée).",
    write:
      "Créer, réécrire, couper, rallumer ou archiver une suggestion, et choisir l'ordre entre suggestions concurrentes — ce que la boutique conseille à chaque client.",
  },
  shop_vitrine: {
    read: "Retiré : n'ouvre plus rien, remplacé par Webhooks. Un rôle qui le porte encore ne gagne rien à le garder ; le seul geste est de le retirer.",
    write: "Retiré : n'ouvre plus rien, remplacé par Webhooks. Il ne s'accorde plus.",
  },
  shop_bundles: {
    read: "Voir les formules — leurs groupes et les articles au choix de chacun — et chercher les articles qu'on pourrait y mettre.",
    write:
      "Créer une formule, la renommer, composer ses groupes et ses choix, la retirer ou la remettre en brouillon. Elle n'est pas encore vendue : aucune formule ne paraît en boutique.",
  },
  lfd_webhooks: {
    read: "Voir les abonnés du webhook de la vitrine — leur adresse, ce qu'ils reçoivent — et le journal des envois.",
    write:
      "Créer un abonné, choisir ce qu'il reçoit, régénérer son secret et sa clé, le couper ou le rallumer, renvoyer un envoi — et écrire une annonce aux abonnés : ce qui part chez l'agence du site vitrine.",
  },
  b2b_storefront: {
    read: "Voir la composition des pages de la boutique.",
    write: "Composer la vitrine — formes, positions, rayons, contenus — et l'enregistrer.",
  },
  b2b_contact: {
    read: "Voir la carte de contact de la boutique et les messages reçus des clients et des visiteurs. Les motifs relèvent de « Motifs des demandes ».",
    write: "Régler le numéro et la carte de contact, marquer un message traité.",
  },
  b2b_request_reasons: {
    read: "Voir les motifs proposés aux clients dans « Nous écrire » et le signalement d'un problème de commande.",
    write:
      "Créer, modifier, ordonner ou archiver un motif — ce qui change les choix offerts aux clients.",
  },
  production_plan: {
    read: "Voir le plan du soir : l'état de la journée, le lot à produire et son PDF, le prévisionnel.",
    // L'arrêt est parti sous `production_count_stop` le 2026-10-06 : ce niveau
    // n'ouvre plus rien, et le dit (le modèle n'a pas de niveau « sans écriture »).
    write: "N'ajoute rien : arrêter le plan relève de « Production — Arrêt du plan ».",
  },
  production_worksheet: {
    read: "Lire la fiche d'atelier du jour, la fiche PDF d'une commande et les contenants du four.",
    write: "Cocher ce qui est fait, reprendre une ligne, régler les contenants du four.",
  },
  production_packing: {
    read: "Voir le colisage du jour, commande par commande, et ouvrir la fiche d'un bac — celle de son QR —, une lecture partagée avec Chargement.",
    write:
      "Coliser : ajuster quantités et contenants, marquer une commande colisée, et ouvrir le panneau des bacs — déclarer, partager, annuler —, partagé avec Chargement.",
  },
  production_count_stop: {
    read: "N'ouvre rien seul : l'état du plan se lit sous « Production — Plan du soir ».",
    write:
      "Arrêter le plan d'une journée — le soir pour le lendemain, en avance sur l'heure d'arrêt automatique, ou en rattrapage le jour même.",
  },
  production_settings: {
    read: "Voir si le plan s'arrête tout seul ou à la main, son heure d'arrêt ou d'alerte, l'heure limite de commande qui la borne, et les jours fermés du fournil.",
    write:
      "Choisir l'arrêt automatique ou manuel, en régler les heures, et ajouter ou retirer un jour fermé.",
  },
  production_resupply: {
    read: "Voir les points et le catalogue proposés à l'envoi d'un réassort par le fournil.",
    write:
      "Envoyer un réassort à un point depuis le fournil — pour aujourd'hui ou pour demain —, à part de la demande du comptoir.",
  },
  production_workstations: {
    read: "Voir les postes du fournil et le poste de chaque produit.",
    write:
      "Ajouter, renommer, ordonner et archiver les postes du fournil, et y placer les produits.",
  },
  handover_counter: {
    read: "Voir la file des retraits et le détail d'une commande à remettre.",
    write: "Remettre une commande au client, au scan de son QR ou à la main.",
  },
  resupply_templates: {
    read: "Voir les modèles de réassort d'un point, et leurs lignes qui ne s'appliqueraient plus.",
    write: "Créer, ajuster et archiver les modèles de réassort d'un point.",
  },
  delivery_run_sheet: {
    read: "Voir les livraisons du jour avec l'adresse et le contact de chaque client livré. Les procédures n'y paraissent qu'avec Procédures de livraison en lecture.",
    write: "N'ajoute rien : la feuille de route se lit seulement.",
  },
  delivery_settings: {
    read: "Voir la flotte, les types de sacs et leurs contenances, le point de départ et les réglages du calcul de tournée.",
    write:
      "Ajouter, modifier ou retirer un véhicule ou un type de sac, régler les contenances, le départ et le calcul.",
  },
  delivery_availability: {
    read: "Voir à quelle clientèle la livraison est proposée, si elle se demande par créneau ou par échéance, et les marges de production.",
    write:
      "Ouvrir ou fermer la livraison à une clientèle, choisir créneau ou échéance, régler les marges — ce qui change l'offre faite à tous les clients.",
  },
  delivery_fee: {
    read: "Voir les zones de livraison et le frais que chacune ajoute au panier.",
    write: "Ajouter, modifier ou retirer une zone de livraison et son frais.",
  },
  delivery_rounds: {
    read: "Voir les tournées du jour, les livreurs, les incidents et les commandes non remises, et se servir du simulateur et de l'assistant d'achat. Donne aussi la lecture de la flotte et du départ.",
    write:
      "Composer les tournées : répartir et ordonner les arrêts, affecter un livreur, constater le retour, tenir scénarios et bibliothèques d'achat.",
  },
  delivery_loading: {
    read: "Voir le chargement de chaque véhicule et son plan, et ouvrir la fiche d'un bac — celle de son QR —, une lecture partagée avec Colisage.",
    write:
      "Déclarer, partager ou annuler les bacs d'une commande, les charger ou les décharger, et faire partir le véhicule.",
  },
  delivery_driving: {
    read: "Voir SA tournée — celle dont on est le livreur affecté, et aucune autre — avec ses arrêts et ses procédures.",
    write:
      "Commencer sa tournée et charger ses propres sacs. Pour apparaître parmi les livreurs à affecter, il faut aussi Gestes à la porte : sans ce droit, on partirait sans pouvoir remettre ni clore un arrêt.",
  },
  delivery_doorstep: {
    read: "Voir les photos des incidents de sa tournée — rien d'utile sans l'écriture.",
    write:
      "À la porte, sur SA tournée seulement : signaler l'arrivée, remettre ou déposer la commande, déclarer un problème, clore un arrêt sans remise, terminer la tournée.",
  },
  delivery_procedures: {
    read: "Voir la procédure de livraison d'un client — étapes et photos — sur sa fiche et dans la feuille de route, et la décision réglée d'avance à la porte, globale et par adresse.",
    write:
      "Rédiger les étapes et photos d'une procédure, autoriser le dépôt, régler d'avance la décision à la porte, pour tous ou pour une adresse.",
  },
  delivery_decisions: {
    read: "Voir « À décider » : les arrêts où un livreur attend une décision, et la photo du signalement qui l'a ouverte.",
    write:
      "Répondre pour le client — autoriser le dépôt cette fois ou faire rapporter — et être prévenu quand un livreur attend — la notification ne va qu'à ce niveau. Le réglage d'avance de la porte relève de « Procédures de livraison ».",
  },
  delivery_proofs: {
    read: "Voir la preuve de livraison d'une commande — mode, livreur, réceptionnaire, photo et signature — sur sa fiche.",
    write: "N'ajoute rien aujourd'hui : une preuve ne se modifie pas.",
  },
  staff_access: {
    read: "Voir l'équipe, les rôles et leurs droits, et les accès à remettre. L'écran vit dans Admin, qui demande aussi Comptes clients en lecture.",
    write:
      "Inviter, modifier ou suspendre une personne, créer et régler les rôles, poser des dérogations : le droit qui permet de se donner tous les autres. Il ne s'obtient que par le rôle, jamais par dérogation.",
  },
  staff_notifications: {
    read: "Voir la cloche commune à l'équipe et en recevoir la poussée sur un appareil abonné. Les avis adressés à un droit précis, comme « À décider », arrivent sans elle.",
    write:
      "Marquer une notification traitée, pour toute l'équipe — et, depuis l'écran actuel, activer la poussée sur son appareil.",
  },
  staff_notice_audiences: {
    read: "Voir à quels rôles et à quels membres partent les avis que le système écrit à l'équipe, comme « paiement reçu par un lien ».",
    write:
      "Choisir ces rôles et ces membres. Sans personne de joignable, l'avis part à la boîte de l'équipe.",
  },
  mail_templates: {
    read: "Ouvrir l'éditeur d'e-mails : la liste des e-mails, l'arrangement de chacun, ses phrases, son historique et son aperçu.",
    write:
      "Enregistrer l'arrangement d'un e-mail, le publier avec ses phrases — il part ainsi aux clients ou à l'équipe — et revenir au modèle d'origine.",
  },
  mail_sends: {
    read: "Voir le suivi des e-mails : chaque envoi, son état et le retour du fournisseur, l'adresse masquée. Afficher une adresse en clair, ou chercher les envois d'une adresse, est inscrit au journal et limité à 30 par heure.",
    write: "N'ajoute rien : le suivi des e-mails se lit seulement.",
  },
  card_payments: {
    read: "N'ouvre rien seul aujourd'hui : les remboursements d'une commande se lisent sur sa fiche, avec Commandes.",
    write:
      "Relancer un remboursement par carte arrêté, le dire rendu autrement (motif obligatoire), vérifier un paiement chez le prestataire et lancer le balayage des remboursements à émettre.",
  },
  pay_link_test: {
    read: "Voir les liens de paiement d'essai : envoyés, payés, remboursés, et le lien à copier tant qu'il se paie.",
    write:
      "Envoyer à un membre de l'équipe un vrai lien de paiement de 1 €, remboursé tout seul une fois payé — cinq par jour au plus.",
  },
  ops_health: {
    read: "Voir la carte de santé de l'écosystème et son trafic.",
    write: "N'ajoute rien : la carte de santé se lit seulement.",
  },
  ops_post_deploy: {
    read: "Voir les reprises de données qu'un déploiement laisse à faire, et les simuler sans rien écrire.",
    write:
      "Appliquer une reprise après l'avoir simulée soi-même : elle écrit en production, sans retour arrière.",
  },
  activity: {
    read: "Voir le journal d'activité : qui a fait quoi, dans tous les outils à la fois. L'écran vit dans Admin, qui demande aussi Comptes clients en lecture.",
    write: "N'ajoute rien : le journal se lit seulement.",
  },
  exports: {
    read: "Voir les clés de lecture de l'export des ventes : leur lecteur, leur échéance, leurs adresses admises et leur révocation — jamais leur secret.",
    write:
      "Créer une clé (son secret n'est montré qu'une fois) et la révoquer : la révocation coupe l'export à l'appel suivant.",
  },
  events: {
    read: "Voir la table des événements, le détail de chacun et ses fiches de fonction, et les télécharger.",
    write:
      "Créer un événement, changer son nom ou sa date, déposer une fiche de fonction en PDF et la retirer.",
  },
  folie_shop_catalogue: {
    read: "Voir le catalogue de la Folie Shop : produits et déclinaisons avec leurs prix de vente, collections, catégories, tailles et couleurs. Le stock et les achats ont chacun leur droit.",
    write:
      "Créer et modifier les produits, leurs déclinaisons, leurs prix et leurs images, les publier ou les retirer. Tenir aussi les collections, les catégories, les grilles de tailles et les couleurs.",
  },
  folie_shop_stock: {
    read: "Voir les pièces de la Folie Shop par emplacement et par adresse, ce qui arrive, les réceptions, les transferts, les inventaires, les pertes, les ventes des boutiques et leurs écarts, les kits et les seuils de réassort. Jamais un montant : la valeur a son propre droit.",
    write:
      "Tenir les emplacements et leurs adresses, réceptionner, transférer, ranger, donner du stock au web, compter, déclarer une perte, saisir les ventes d'une boutique, assembler ou désassembler des kits et déclarer leurs recettes. Régler aussi les seuils de réassort et le rythme des comptages ; un écart ou une perte au-dessus du seuil attend l'accord d'une autre personne.",
  },
  folie_shop_purchasing: {
    read: "Voir les fournisseurs de la Folie Shop et leurs cartons, les commandes, les conteneurs, les retours, les saisons, les prévisions de vente et les propositions de commande. Jamais un prix d'achat, une facture ni un budget : ils sont sous « Valeur du stock ».",
    write:
      "Tenir les fournisseurs, leurs cartons et les saisons, préparer et passer les commandes, remplir et suivre les conteneurs, importer une liste de colisage, retourner des pièces et régler les prévisions. Choisir les pièces d'un retour demande aussi la lecture du stock, et une commande qui dépasse le budget attend un accord.",
  },
  folie_shop_stock_value: {
    read: "Voir tous les montants du stock et des achats de la Folie Shop : valeur du stock, des pertes et des kits, coût des ventes, prix d'achat, frais des conteneurs, factures fournisseur, avoirs et budget des saisons. Voir aussi ce qui attend une approbation ; le budget demande en plus la lecture des achats.",
    write:
      "Poser les prix d'achat, les frais, les taux de change et les budgets, et tenir les factures et les avoirs des fournisseurs. Approuver ou refuser un inventaire ou une perte, régler le seuil au-dessus duquel il faut un accord, et accepter une commande qui dépasse le budget.",
  },
  folie_event_programme: {
    read: "Voir les événements, les rendez-vous, les lieux et les thèmes des sociétés que la personne gère, et d'aucune autre : leurs réglages de vente, leurs codes promo et leur bilan.",
    write:
      "Préparer, publier, suspendre et reporter ces événements, et régler leur vente : TVA, compte qui encaisse, prix, codes promo. Tenir les lieux et les thèmes de ses sociétés. Annuler une soirée qui a des acheteurs demande le droit des remboursements.",
  },
  folie_event_settings: {
    read: "Voir qui gère quelle société dans Folie Events.",
    write: "Choisir les sociétés que chaque personne gère, la sienne comprise.",
  },
  folie_event_guests: {
    read: "Voir les inscrits, les acheteurs et les billets offerts des soirées des sociétés que la personne gère, avec leurs noms et leurs e-mails, et le parcours d'achat.",
    write:
      "Offrir des billets, renvoyer ses billets à une personne, dire qui vient avec un billet et l'annuler, pour les soirées de ses sociétés. Marquer une commande remboursée à la main.",
  },
  folie_event_door: {
    read: "Voir les accès des téléphones de porte et le compteur des séances des sociétés que la personne gère.",
    write: "Ouvrir l'accès d'un téléphone de porte pour une séance, et le couper.",
  },
  payment_accounts: {
    read: "Montre à quelles sociétés chaque compte d'encaissement par carte est rattaché.",
    write:
      "Permet de rattacher un compte d'encaissement par carte à une société en service : il pourra encaisser pour elle. Un rattachement ne se retire pas.",
  },
  folie_event_refunds: {
    read: "Voir les demandes de remboursement des acheteurs et le suivi des remboursements des soirées des sociétés que la personne gère.",
    write:
      "Rembourser un billet ou une commande, valider les demandes des acheteurs, et annuler une soirée payante en remboursant tout le monde : l'argent parti ne revient pas.",
  },
  folie_event_fiscal: {
    read: "Lire le journal des ventes de billets d'une société : les pièces à exporter, les fichiers et les réglages. Ouvre aussi l'export fiscal, la liste de ses billets sur une période avec les noms des porteurs.",
    write:
      "Régler le journal des ventes, ouvrir le compte d'une société cliente et générer un fichier : une pièce n'y part qu'une fois. L'export fiscal, lui, ne s'écrit pas.",
  },
  seating_plans: {
    read: "Voir les salles et les plans de table des soirées des sociétés que la personne gère, avec le nom des convives.",
    write:
      "Dessiner les salles, placer et déplacer les convives, réunir des réservations en tablées et les verrouiller, pour les soirées de ses sociétés.",
  },
  seating_allergies: {
    read: "Lire les allergies que les convives ont déclarées, sur le plan de table et la fiche de service, pour les soirées des sociétés que la personne gère. Ce sont des données de santé.",
    write:
      "Saisir ou effacer les allergies d'un convive avec son accord, par exemple au téléphone. Ce sont des données de santé.",
  },
  folie_event_messages: {
    read: "Lire les messages déjà envoyés aux inscrits des soirées des sociétés que la personne gère, et où en est leur envoi.",
    write:
      "Envoyer un e-mail à toutes les personnes qui tiennent un billet d'une séance, pour les soirées de ses sociétés : un message parti ne se reprend pas.",
  },
  folie_event_legal: {
    read: "Lire les CGV des sociétés que la personne gère et les textes légaux du site des billets, brouillons compris.",
    write:
      "Écrire et publier les CGV de ses sociétés : une version publiée ne se reprend pas, et les acheteurs l'acceptent. Les CGU, la confidentialité et les mentions légales, communes au site, demandent en plus de gérer toutes les sociétés.",
  },
  folie_event_keys: {
    read: "Voir les clés qui signent les billets et les liens de Folie Events : leur date, leur auteur et leur état, jamais leur contenu.",
    write:
      "Changer une clé, ou la retirer si elle a été volée. Retirer annule tous les QR, ou tous les liens, qu'elle a signés, pour toutes les sociétés : il faut ensuite renvoyer les billets.",
  },
  invoicing_v1_conversion: {
    read: "Retiré : n'ouvre plus rien, la conversion des factures v1 est faite. Un rôle qui le porte encore ne gagne rien à le garder ; le seul geste est de le retirer.",
    write:
      "Retiré : n'ouvre plus rien, la conversion des factures v1 est faite. Il ne s'accorde plus.",
  },
};
