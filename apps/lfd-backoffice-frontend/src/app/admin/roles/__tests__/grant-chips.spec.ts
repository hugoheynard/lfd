import type { RoleGrant } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { grantGroups, RESOURCE_COUNT } from '../grant-chips';

describe('grantGroups', () => {
  it("met l'écriture en premier — c'est ce qu'on cherche en auditant un rôle", () => {
    const groups = grantGroups([
      { resource: 'pim_catalog', action: 'read' },
      { resource: 'b2b_orders', action: 'write' },
    ]);
    expect(groups.map((group) => group.level)).toEqual(['write', 'read']);
  });

  it('ne montre que ce qui est ouvert', () => {
    // Sept lignes vides sur douze obligeaient le regard à trier.
    expect(grantGroups([{ resource: 'b2b_orders', action: 'write' }])).toEqual([
      { level: 'write', label: 'Écriture', resources: ['Commandes'] },
    ]);
  });

  it("range chaque groupe dans l'ordre du catalogue, pas dans celui de la saisie", () => {
    // C'est ce qui permet de comparer deux cartes côte à côte sans les lire.
    const grants: readonly RoleGrant[] = [
      { resource: 'ops_health', action: 'read' },
      { resource: 'b2b_companies', action: 'read' },
    ];
    expect(grantGroups(grants)[0]?.resources).toEqual(['Comptes clients', "Santé de l'écosystème"]);
  });

  it('omet un niveau que le rôle n’accorde nulle part', () => {
    expect(grantGroups([{ resource: 'b2b_orders', action: 'read' }]).map((g) => g.level)).toEqual([
      'read',
    ]);
  });

  it('rend une liste vide pour un rôle sans droit', () => {
    expect(grantGroups([])).toEqual([]);
  });

  /**
   * Un compte, et c'est son intérêt : ajouter une ressource sans y penser fait
   * rougir ce test. `b2b_order_waivers` l'a fait passer de 19 à 20 le
   * 2026-09-04 — accorder une dérogation d'heure limite est un droit à part de
   * la prise de commande. `b2b_accounting` l'a fait passer de 20 à 21 le
   * 2026-09-10 : enregistrer le mandat d'un client et changer le compte qui
   * reçoit l'argent de l'entreprise ne peuvent pas s'ouvrir ensemble.
   * `b2b_feature_access` l'a fait passer de 21 à 22 le 2026-09-14 : ouvrir ou
   * couper la vente en ligne pèse plus que corriger une zone de livraison.
   * `b2b_client_notes` l'a fait passer à 23 le 2026-09-15 : les notes de la
   * commerciale ne suivent pas la lecture de la fiche client.
   *
   * 🔴 `media_library` l'a fait passer à 24 le 2026-09-23, et c'est le seul
   * ajout de la liste qui RETIRE un accès : la médiathèque était murée par
   * `pim_catalog`, donc qui lisait le catalogue pouvait supprimer du fonds.
   * Alimenter et taguer n'est pas rédiger une fiche — seuls `admin` et
   * `communication` l'obtiennent.
   *
   * `b2b_storefront` l'a fait passer à 25 le 2026-09-24 : composer la vitrine
   * n'est pas régler la plateforme, et la communication doit pouvoir le faire
   * sans ouvrir `b2b_settings` (boutique-rayon-layout.md, D7).
   *
   * `b2b_deferred_payment_block` l'a fait passer à 26 le 2026-09-25 :
   * suspendre le prélèvement d'un client n'est pas ouvrir la comptabilité.
   *
   * `b2b_counter` l'a fait passer à 27 le 2026-09-25 : vendre au comptoir
   * n'est pas lire la fiche client (architecture-commande-au-comptoir.md).
   *
   * `b2b_supervision` l'a fait passer à 28 le 2026-09-25 : regarder la
   * journée entière n'est pas lire les commandes (architecture-supervision-du-jour.md).
   *
   * `lfc_price_limits` l'a fait passer à 29 le 2026-09-26 : poser une limite de
   * prix n'est pas négocier un prix (limites-de-prix.md).
   *
   * `b2b_late_fee` l'a fait passer à 30 le 2026-09-29 : régler la surtaxe de
   * retard n'est pas régler la plateforme.
   *
   * `delivery_run_sheet` et `delivery_settings` l'ont fait passer à 32 le
   * 2026-09-29 : lire la feuille de route n'est pas régler la flotte
   * (preparer-la-tournee.md, lot 2, Q7).
   *
   * `delivery_rounds` l'a fait passer à 33 le même jour : composer les tournées
   * est un droit créé avec son écran (lot 3, Q12).
   *
   * `delivery_loading` l'a fait passer à 34 le même jour : charger un véhicule
   * n'est pas composer sa tournée (lot 4, Q21).
   *
   * `delivery_driving` l'a fait passer à 35 le 2026-10-01 : conduire sa
   * tournée n'est pas la charger (app-coursier-ma-tournee.md, MT-D1 v2). Puis à 41 le
   * même jour : `b2b_orders` découpé par geste (`b2b_place_order`, le plan,
   * la fiche, le colisage, le retrait) et les procédures de livraison
   * (droits-par-geste.md, DG-D1). Puis à 42 le même jour :
   * `delivery_doorstep`, les gestes à la porte ne sont pas conduire
   * (a-la-porte.md, AP-D9). Puis à 44 le 2026-10-02 :
   * `delivery_decisions` (sorti de `b2b_companies`) et `delivery_proofs`
   * (sorti de `b2b_orders`), lot « correctifs de droits ». Puis à 46 le
   * 2026-10-06 : `production_count_stop` (l'arrêt du plan) et
   * `production_settings` (ses réglages), arret-du-plan.md, lot A1. Puis à
   * 47 le 2026-10-09 : `b2b_contact` (« Nous écrire », demandes-clients.md).
   * 49 le 2026-10-10 : `delivery_availability` et `delivery_fee`, sortis de
   * `b2b_settings` avec l'écran des zones. 50 le 2026-10-12 :
   * `b2b_cancel_order`, annuler une commande n'est pas la passer
   * (annulation-par-le-staff.md, C3.8). 52 le 2026-10-13 :
   * `lfc_site_settings` et `lfc_order_settings`, les droits granulaires des
   * réglages (sites/sites.md, lot S0). 54
   * le même jour : `b2b_commercial_appointment` et `b2b_commercial_alert`, les
   * réglages commerciaux (Hugo). 55 le même jour : `b2b_request_reasons`, les
   * motifs des demandes, sortis de `b2b_contact`. 56 le même jour :
   * `lfc_order_opening`, l'ouverture des commandes (plan-reglages-commandes.md, O0).
   * 57 le 2026-10-15 : `lfc_legal`, les mentions légales et le PDF des CGV,
   * sortis de `b2b_settings` (legal/cgv-par-audience.md, « Le droit `lfc_legal` »). 58 le même
   * jour : `lfc_operations`, les opérations datées tenues au commerce
   * (operations-datees/plan-l-operation-passe-au-commerce.md, Q2). 59 le
   * 2026-10-16 : `lfc_catalog`, le catalogue publié, qui remplacera
   * `b2b_catalog` (droits-et-permissions/plan-droit-lfc-catalog.md, L1). 58
   * le même jour : `b2b_catalog` est retiré (L2) — il reste lisible, mais ne
   * compte plus parmi les domaines qu'on accorde. 59 le même jour :
   * `lfc_loyalty`, la fidélité, détachée de `b2b_accounting`
   * (comptabilite/fidelite/plan-fidelite-en-gestion-boutique.md, F1). 60 le
   * 2026-10-18 : `lfc_suggestions`, les suggestions décidées par l'équipe
   * (recommandation-produit/suggestions-du-staff.md, RS1). 61 le même jour :
   * `shop_vitrine`, le webhook de la vitrine (webhooks/vitrine.md). 62 le
   * 2026-10-19 : `shop_bundles`, les formules (formules/plan-les-formules.md, F2a).
   * 62 encore le même jour : `lfd_webhooks` entre, `shop_vitrine` est retiré
   * (webhooks/vitrine.md) — comme `b2b_catalog`, il ne compte plus. 63 le
   * 2026-10-20 : `allergen_matrix`, la matrice des allergènes et ses exports
   * (pim/la-matrice-des-allergenes.md, AM2). 64 le 2026-10-21 :
   * `production_resupply`, le réassort envoyé par le fournil
   * (reassort-boutiques/README.md, R1d). 65 le 2026-10-22 :
   * `collection_test`, le prélèvement d'essai
   * (comptabilite/prelevement/prelevement-sepa.md § 7 bis). 66 le 2026-10-25 :
   * `b2b_orders_shortfall`, décider du départ incomplet
   * (plan E6 (`documentation/commandes/bon-de-livraison.md`), E6b). 67 le
   * 2026-10-30 : `lfc_made_to_order`, le sur mesure, détaché de `lfc_catalog`
   * (catalogue/le-sur-mesure.md). 70 le 2026-11-08 : `mail_sends`,
   * le suivi des e-mails (mail/le-suivi-des-e-mails.md, T2). 71 le 2026-11-10 :
   * `card_payments`, les paiements par carte
   * (payment/le-bloc-payment.md, P1).
   * 73 le 2026-11-14 : `b2b_sales_oversight`, le suivi commercial
   * (b2b/plan-suivi-commercial.md, S3). 74 le 2026-11-16 :
   * `production_workstations`, les postes du fournil
   * (documentation/fournil/les-postes-du-fournil.md, W1). 76 le 2026-11-19 :
   * `lfc_product_limit_override` (limites-de-commande/passer-outre-la-limite-d-un-produit.md)
   * et les modèles de réassort (reassort-boutiques). 77 le 2026-11-21 :
   * `b2b_order_review`, le visa des commandes
   * (commandes/back-office/le-visa-des-commandes.md, V1). 78 le 2026-11-22 :
   * `staff_notice_audiences`, les destinataires des avis
   * (payment/les-liens-de-paiement.md, P1c). 79 le 2026-11-23 :
   * `b2b_offer_order`, offrir une commande (commandes/passation/la-commande-offerte.md).
   * 80 le même jour : `exports`, les clés de l'export des ventes
   * (commandes/export/plan-export-des-ventes.md, E2). 81 le 2026-11-24 :
   * `pay_link_test`, le lien de paiement d'essai (payment/les-liens-de-paiement.md, § 4 bis).
   * 82 le même jour : `events`, les événements (evenements/les-evenements.md).
   * 83 : `b2b_in_house_payers`, les restaurants maison (restaurants-maison.md).
   * 84 : `b2b_counter_accounts`, les comptes du comptoir (plan-comptes-du-comptoir.md).
   * 85 le 2026-11-29 : `b2b_accounting_adjustments`, les rattrapages de la comptabilité
   * (comptabilite/facturation/le-pointage-et-les-rattrapages.md).
   * 87 le même jour : `b2b_accounting_adjustments_approval` et
   * `b2b_accounting_adjustments_self_approval`, la validation à deux (§ 29).
   * 88 le 2026-12-04 : `invoicing_v1_conversion`, la conversion des factures v1,
   * puis 87 le même jour : elle est faite, la ressource est retirée
   * (comptabilite/facturation/le-bloc-invoicing.md, § 9.1).
   * 88 le 2026-12-10 : `company_finance`, l'espace Finance de la société
   * (comptabilite/les-espaces-du-back-office.md).
   * 89 le 2026-12-12 : `manual_invoices`, la facture libre
   * (comptabilite/facturation/plan-facture-libre.md, § 2.7).
   * 90 le 2026-12-13 : `folie_shop_catalogue`, le catalogue de la Folie Shop
   * (folie-shop/le-catalogue.md, § 8).
   * 93 le 2026-12-15 : `folie_shop_stock`, `folie_shop_purchasing` et
   * `folie_shop_stock_value`, le stock de la Folie Shop (folie-shop/plan-stock.md, § 2).
   * 94 le même jour : `b2b_accounting_adjustments_gesture`, le geste commercial
   * (comptabilite/facturation/le-geste-commercial.md).
   * 96 le 2026-12-17 : `folie_event_programme` et `folie_event_settings`, la
   * billetterie Folie Event (folie-event/plan-e1.md, § 6).
   * 97 le 2026-12-18 : `folie_event_guests`, les inscrits de Folie Event
   * (folie-event/plan-e2.md, § 3).
   * 98 le 2026-12-18 : `folie_event_door`, la porte de Folie Event
   * (folie-event/plan-e3.md, § 3).
   * 99 le 2026-12-19 : `payment_accounts`, les comptes d'encaissement
   * (folie-event/plan-e4.md, § 6).
   * 101 le 2026-12-19 : `folie_event_refunds` et `folie_event_fiscal`, les
   * remboursements et l'export fiscal de Folie Event (folie-event/plan-e5.md, § 3 bis).
   * 104 le 2026-12-23 : `folie_event_messages`, écrire aux inscrits d'une soirée
   * (folie-event/plan-outils-equipe.md, § 7).
   * 105 le 2026-12-24 : `folie_event_legal`, les textes légaux de Folie Event
   * (legal/les-textes-legaux.md).
   * 106 le 2026-12-25 : `lfc_order_gifts`, les cadeaux de commande
   * (promotions/plan-cadeaux-de-commande.md, C10).
   * 107 le 2026-12-27 : `folie_event_keys`, les clés des billets de Folie Event
   * (folie-event/plan-cles-des-billets.md, § 5).
   */
  it('compte les domaines du catalogue', () => {
    expect(RESOURCE_COUNT).toBe(107);
  });
});
