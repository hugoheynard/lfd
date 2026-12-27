import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les **faits des comptes clients** — ce que le journal retient d'une société.
 *
 * Ils vivent ici, chez l'émetteur, et non dans `growth/` où ils étaient nés :
 * `growth` OBSERVE les comptes, il ne les décide pas. Tant qu'il était le seul
 * à écrire, la distinction ne coûtait rien ; depuis que les handlers des comptes
 * inscrivent eux-mêmes leurs actes, laisser le vocabulaire chez l'observateur
 * ferait dépendre l'auteur de son témoin. `ACTIVITY_TYPES` les reprend pour ses
 * lectures — dans ce sens-là, la dépendance est juste.
 *
 * ## Deux natures, et elles ne se journalisent pas pareil
 *
 * **Les actes du staff** (`identity_corrected`, `payment_terms_granted`,
 * `kbis_certified`…) sont posés par un agent sur le compte de QUELQU'UN
 * D'AUTRE. Ils partent par `publishTraced` : la trace est dans la transaction,
 * une panne de journal annule l'acte. C'est le seul niveau qui rend la trace
 * opposable — sinon « qui a accordé ce délai de paiement » finit par n'avoir
 * aucune réponse le jour où on la pose.
 *
 * **Les gestes du client sur son propre compte** (adresses, contacts, identité,
 * profil) partent AUSSI par `publishTraced`, sous les mêmes noms, depuis le
 * 2026-09-19 (`documentation/journalisation/architecture-journalisation.md`
 * §3, décision 1) — sans coordonnées (`member-acts.event.ts`).
 *
 * **Les faits du parcours** (`declared`, `step_reached`) décrivent l'entonnoir
 * d'inscription. Ils s'écrivent par leurs abonnés : une table analytique
 * indisponible ne bloque pas une inscription. `step_reached` part par la boîte
 * d'envoi, dans la transaction de la pièce : il n'est pas perdu au redémarrage ;
 * `declared` part encore en mémoire.
 */
export const ACCOUNT_FACTS = {
  /** Le client s'est déclaré (`via` dit par qui : lui-même, ou le staff). */
  companyDeclared: "company.declared",
  /** Une pièce d'activation vient d'être fournie — entonnoir. */
  companyStepReached: "company.step_reached",
  companyActivated: "company.activated",
  /** Extrait KBIS **vérifié** par un agent — la porte d'activation s'ouvre. */
  kbisCertified: "company.kbis_certified",
  /** Vérification **retirée** — et accès coupé si le compte était actif. */
  kbisRevoked: "company.kbis_revoked",

  /**
   * L'extrait KBIS est déposé — par le client ou par un agent à sa place.
   *
   * S'écrivait `company.kbis_uploaded_by_staff` jusqu'au 2026-09-19 : le fait
   * nommait son auteur, alors que la ligne le porte déjà. Un geste, un nom,
   * auteur quelconque (lot 1 du plan du journal, tranche (c)). Les lignes
   * écrites avant gardent l'ancien nom — aucune migration : ni contrat ni écran
   * ne le lisait (vérifié le 2026-09-19).
   */
  kbisUploaded: "company.kbis_uploaded",
  /** Un agent corrige l'identité légale ou commerciale. */
  identityCorrected: "company.identity_corrected",
  /** Un agent relève la fiche Chorus Pro d'un organisme public. */
  chorusRoutingRecorded: "company.chorus_routing_recorded",
  /** Un agent pose la fiche du service Chorus d'une société qui commande. */
  chorusServiceRecorded: "company.chorus_service_recorded",
  /** L'équipe règle « Ce client donne une référence de commande », pour la société et ses sites. */
  externalOrderNumberSet: "company.external_order_number_set",
  /** L'équipe ouvre ou ferme « Ce client peut demander une facture à part ». */
  separateInvoiceChoiceSet: "company.separate_invoice_choice_set",
  /** Un agent accorde (ou retire) des délais de paiement. */
  paymentTermsGranted: "company.payment_terms_granted",
  /** Un agent suspend, réactive ou résilie le compte. */
  statusChanged: "company.status_changed",
  /** La comptabilité bloque le prélèvement mensuel — le crédit reste accordé. */
  directDebitBlocked: "company.direct_debit_blocked",
  /** La comptabilité rétablit le prélèvement mensuel. */
  directDebitUnblocked: "company.direct_debit_unblocked",
  /** L'équipe marque la société « maison » : un de nos restaurants. */
  inHouseDeclared: "company.in_house_declared",
  /** L'équipe retire la nature « maison ». */
  inHouseWithdrawn: "company.in_house_withdrawn",
  /** L'équipe supprime un compte qui n'a jamais commandé. */
  archived: "company.archived",
  /** L'équipe restaure un compte supprimé. */
  unarchived: "company.unarchived",
  /** Un membre de l'équipe a noté un échange avec la société — suivi commercial. */
  companyContacted: "company.contacted",
  /** Un contact noté par erreur est annulé : il ne compte plus. */
  companyContactWithdrawn: "company.contact_withdrawn",
  /** Le commercial qui suit la fiche change : confié, réattribué ou retiré. */
  companyFollowerChanged: "company.follower_changed",
  /** Sous-comptes (sous-comptes, S1) : le lien vers un principal est posé. */
  parentAttached: "company.parent_attached",
  /** Le lien est retiré ; les périodes de suivi en cours sont closes. */
  parentDetached: "company.parent_detached",
  /** Un aspect du principal commence à être suivi. */
  parentFollowed: "company.parent_followed",
  /** Un aspect du principal cesse d'être suivi. */
  parentUnfollowed: "company.parent_unfollowed",
  /** La forme de prélèvement d'un site, décidée à une date (S4, §2.1 ter). */
  collectionFormSet: "company.collection_form_set",
  /** La carte d'un sous-compte posée, entière — par le staff ou le principal. */
  subAccountMenuSet: "company.sub_account_menu_set",
  principalSitesMenuSet: "company.principal_sites_menu_set",
  subAccountMenuStateSet: "company.sub_account_menu_state_set",
  /** « Compte de groupe, sans livraison », coché ou décoché. */
  groupWithoutDeliverySet: "company.group_without_delivery_set",
  /** Un agent écrit l'adresse de facturation — celle qui part sur les factures. */
  billingAddressSaved: "company.billing_address_saved",
  deliveryAddressAdded: "company.delivery_address_added",
  deliveryAddressUpdated: "company.delivery_address_updated",
  deliveryAddressRemoved: "company.delivery_address_removed",
  /** Où l'on livre par défaut — donc où partira la prochaine commande. */
  defaultDeliverySet: "company.default_delivery_set",
  /**
   * « Dépôt autorisé » réglé sur une adresse — par le client ou par le staff
   * (`a-la-porte.md`, AP-D5). Il décide si un livreur peut laisser la
   * commande sans personne : « qui l'a autorisé » doit avoir une réponse.
   */
  deliveryDepositSet: "company.delivery_deposit_set",
  /**
   * La décision réglée d'avance à la porte, redéfinie sur une adresse par le
   * commercial (`a-la-porte.md`, B3 bis) : elle peut faire déposer ou
   * rapporter sans qu'on demande à personne — « qui l'a réglé » doit répondre.
   */
  deliveryDoorstepRuleSet: "company.delivery_doorstep_rule_set",
  deliveryCrateSet: "company.delivery_crate_set",
  /**
   * La porte ou le stationnement d'une adresse, corrigé par le bureau depuis
   * une suggestion des livraisons (`gps-y-aller-et-position.md`, §6).
   * Le livreur suivant ira à ce point : « qui l'a déplacé » doit répondre.
   */
  deliveryAddressPointCorrected: "company.delivery_address_point_corrected",
  /**
   * La procédure de livraison d'une adresse a été modifiée — ajouté,
   * refait, supprimé ou réordonné une étape. Un livreur envoyé à la mauvaise
   * porte se remonte à qui a écrit la consigne. Préfixé `company.` comme les
   * autres : le journal range un fait dans son module PAR SON PRÉFIXE
   * (`growth/domain/activity-module.ts`), et un `delivery_procedure.` n'aurait
   * appartenu à aucun — invisible dans le filtre « comptes » (vérifié le
   * 2026-09-15).
   *
   * S'écrivait `company.delivery_procedure_edited_by_staff` jusqu'au
   * 2026-09-19, quand seul le staff était journalisé : le client écrit
   * désormais le même fait, l'auteur de la ligne les distingue. Les lignes
   * écrites avant gardent l'ancien nom — aucune migration : ni contrat ni écran
   * ne le lisait (vérifié le 2026-09-19).
   */
  deliveryProcedureEdited: "company.delivery_procedure_edited",
  /** Retrait ou livraison par défaut, réglé par un agent. */
  fulfillmentPreferenceSet: "company.fulfillment_preference_set",
  contactAdded: "company.contact_added",
  contactUpdated: "company.contact_updated",
  contactRemoved: "company.contact_removed",
  /** L'interlocuteur principal change — c'est lui qui reçoit les courriers. */
  primaryContactChanged: "company.primary_contact_changed",
  /**
   * Le client édite l'identité de sa société (enseigne, TVA) et COMPLÈTE
   * l'identité légale — distinct de `identity_corrected`, que seul le staff
   * pose parce qu'il réécrit un SIRET.
   */
  identityEdited: "company.identity_edited",
  /** Le client demande un délai de paiement (ou retire sa demande). */
  paymentTermRequested: "company.payment_term_requested",
  /** Un accès à l'espace de la société est ouvert à une personne. */
  accessOpened: "company.access_opened",
  /**
   * La détention passe à un autre compte (« Changer l'adresse du détenteur ») :
   * l'ancien reste gestionnaire. Les deux personnes par leur id, jamais par
   * leur adresse.
   */
  ownershipTransferred: "company.ownership_transferred",

  /** La personne modifie son profil — les champs, pas leurs valeurs. */
  profileUpdated: "user.profile_updated",
  /** Un agent fabrique un lien de mot de passe à remettre — le geste, pas le lien. */
  passwordLinkIssued: "user.password_link_issued",
  /**
   * La personne demande elle-même à changer son mot de passe, depuis son profil.
   *
   * 🔴 **Pas `passwordLinkIssued` réutilisé** : sa phrase dit « à lui remettre
   * en personne », ce qui serait faux ici — personne ne remet rien, le lien
   * part à la boîte et l'acteur est le sujet lui-même.
   */
  passwordResetRequested: "user.password_reset_requested",
  /**
   * Une méthode de connexion de plus ouvre le compte (Google, demain Facebook).
   *
   * Préfixé `user.` et non `account.` comme l'écrivait le plan : le journal
   * range un fait dans son module PAR SON PRÉFIXE
   * (`growth/domain/activity-module.ts`), et `account.` n'appartiendrait à
   * aucun — invisible dans le filtre « comptes », exactement le piège décrit
   * plus haut pour `delivery_procedure.` (vérifié le 2026-09-22).
   */
  identityLinked: "user.identity_linked",
  /** Une méthode de connexion secondaire a été détachée. */
  identityRevoked: "user.identity_revoked",
  /** Un invité entre pour la première fois par un autre moyen que son invitation. */
  firstEntrySwitched: "user.login_method_switched_at_first_entry",
  /** Une personne invitée refusée à l'entrée : aucune invitation vivante (§8.1 bis). */
  entryRefusedInvitationExpired: "user.entry_refused_invitation_expired",
} as const satisfies Readonly<Record<string, JournalFactType>>;
