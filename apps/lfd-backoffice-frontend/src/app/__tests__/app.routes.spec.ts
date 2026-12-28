import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, type Route } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { routes } from '../app.routes';
import { legacyLegalMentionRedirect } from '../b2b/b2b.routes';
import { LEGAL_MENTION_SLUGS } from '../reglages/legal-mention-slugs';
import { comptoirLanding } from '../comptoir/comptoir-landing';
import { folieEventRoutes } from '../folie-event/folie-event.routes';
import { folieShopRoutes } from '../folie-shop/folie-shop.routes';
import { toRoundsTab } from '../livraison/tour-manager/tour-manager-views';
import { prodManagerLanding } from '../production/prod-manager/prod-manager-views';
import type { AnyPermissionGuard, PermissionGuard } from '../auth/permission.guard';

/**
 * **Quel droit ouvre quel écran** — la table entière, écrite une fois.
 *
 * Ce n'est pas une paraphrase des routes : c'est la décision, et les tests plus
 * bas vérifient que le routeur s'y conforme. Ajouter un écran sans l'inscrire
 * ici fait échouer la suite — c'est tout l'intérêt, parce qu'un écran non gardé
 * ne se voit pas à la relecture. Il se voit le jour où quelqu'un l'ouvre et
 * récolte des 403 partout, ce qui ressemble à une panne bien plus qu'à un refus.
 *
 * `null` = hérite du garde de son parent, et c'est **correct** parce que
 * l'écran parle de la même ressource. « Admin → Utilisateurs » est
 * précisément le cas où ça ne l'est pas : l'annuaire de l'équipe exige
 * `staff:read`, la seule ressource que le catalogue réserve aux
 * administrateurs, alors que son parent s'ouvre sur `companies:read`. Hériter
 * y ouvrait la page à un commercial, dont chaque appel rendait ensuite 403.
 */
const OPEN = 'open';

/**
 * `null` = hérite d'un ancêtre gardé. `OPEN` = personne ne le garde, et c'est
 * VOULU. Les distinguer est tout l'intérêt : sans ce mot, un écran oublié et un
 * écran ouvert exprès s'écrivent pareil, et le test qui traque les orphelins ne
 * peut plus rien dire.
 */
type ScreenAccess =
  StaffPermission | readonly (StaffPermission | AnyOf)[] | AnyOf | null | typeof OPEN;

/** « L'un OU l'autre » — un `anyPermissionGuard`, à distinguer de deux gardes cumulés. */
interface AnyOf {
  readonly anyOf: readonly StaffPermission[];
}

const SCREENS: Readonly<Record<string, ScreenAccess>> = {
  // UN écran pour les cinq mentions, parti en Réglages › Légal le 2026-10-15
  // (Hugo) sous le droit qu'il héritait de l'espace B2B — ni élargi, ni
  // resserré. Le segment est validé par le composant, qui n'appelle rien
  // quand il ne désigne aucune mention du vocabulaire.
  'reglages/legal/:mention': 'lfc_legal:read',
  'commercial/comptes-clients': 'b2b_companies:read',
  // Qui a un détenteur, qui est entré — même droit que la liste des comptes.
  'commercial/acces-clients': 'b2b_companies:read',
  'commercial/comptes-du-comptoir': 'b2b_companies:read',
  // La page de la cheffe des commerciaux, sous sa propre ressource.
  'commercial/suivi': 'b2b_sales_oversight:read',
  'comptes-clients/nouveau': 'b2b_companies:write',
  // La liste de TOUTES les commandes (page-commandes.md, C2).
  commandes: 'b2b_orders:read',
  // Les rattrapages dans la liste des commandes (plan-rattrapages-dans-commandes.md) :
  // les deux droits, cumulés.
  'commandes/a-constater': ['b2b_orders:read', 'b2b_accounting_adjustments:read'],
  'commandes/a-reprendre': ['b2b_subscriptions:read'],
  'commandes/rattrapages-a-valider': ['b2b_orders:read', 'b2b_accounting_adjustments:read'],
  'commandes/a-pointer': [
    'b2b_orders:read',
    'b2b_accounting_adjustments:read',
    'b2b_accounting:read',
  ],
  'commandes/:orderId': 'b2b_orders:read',
  'commandes/:orderId/modifier': 'b2b_place_order:write',
  // Transformer un reliquat en commande, pro ou particulier : c'est passer une
  // commande (`documentation/commandes/reliquat/reliquat.md`).
  'commandes/:orderId/reliquat': 'b2b_place_order:write',
  'commandes/:orderId/reliquat-particulier': 'b2b_place_order:write',
  // La liste des reliquats ouverts, sous le droit de lire les commandes.
  reliquats: 'b2b_orders:read',
  // Cible du QR de colisage imprimé sur la fiche d'atelier — c'est une VALEUR
  // encodée dans du papier en circulation, pas un choix d'arborescence, d'où le
  // premier niveau.
  //
  // `:write` et non le `:read` de ses voisines du fournil, et ce n'est pas une
  // incohérence à lisser : le poste ÉCRIT — il coche des lignes, il compte des
  // containers, il déclare une commande prête. En `:read`, on serait entré dans
  // un écran dont chaque appel aurait répondu non.
  'colisage/:reference': 'production_packing:write',
  'retrait/:token': 'handover_counter:write',

  // COMPTABILITÉ — l'entité qui ÉMET : notre ICS, notre compte créancier. Le
  // droit lui est propre et n'est PAS `b2b_settings` : un commercial a
  // `b2b_settings: "read"`, et cet écran décide de la destination des virements.
  // La coquille porte le mur ; la vue hérite, comme dans l'espace B2B.
  comptabilite: 'b2b_accounting:read',
  'comptabilite/blocages-prelevement': null,
  'comptabilite/entites/:id/prelevement': null,
  'comptabilite/procedure-de-prelevement': null,
  'comptabilite/clotures': null,
  'comptabilite/procedure-de-prelevement/:id': null,
  'comptabilite/arretes-de-facturation/:id': null,
  // Le prélèvement d'essai et nos établissements (2026-10-22, prelevement-sepa.md § 7 bis).
  // Son propre droit, venu des Réglages le 2026-09-29 : ni `b2b_settings`, que
  // le commercial lit, ni `b2b_accounting`.
  'comptabilite/dossier-de-facturation': null,

  // FINANCE — la société (les-espaces-du-back-office.md) : chaque
  // écran exige ce qu'exigent ses routes d'API. L'un ou l'autre à l'entrée ;
  // `company_finance` sur les vues Finance seules ; le récap et la fiche d'une
  // facture lisent des routes partagées avec La Folie Coffee, `b2b_accounting`.
  finance: { anyOf: ['company_finance:read', 'b2b_accounting:read', 'manual_invoices:read'] },
  'finance/tableau-de-bord': 'company_finance:read',
  'finance/entites-juridiques': 'company_finance:read',
  'finance/entites-juridiques/:id': 'company_finance:read',
  'finance/recap-des-factures': 'b2b_accounting:read',
  'finance/factures/:id': 'b2b_accounting:read',
  'finance/virements-en-retard': 'b2b_accounting:read',
  'finance/prelevement-d-essai': ['b2b_accounting:read', 'collection_test:read'],
  'finance/nos-etablissements': ['b2b_accounting:read', 'collection_test:read'],
  'finance/codes-comptables': 'company_finance:read',
  // La facture libre (plan-facture-libre.md, § 2.12 septies) : la saisie et
  // les articles lisent aussi les entités ou les activités, Finance seules.
  'finance/factures-libres': 'manual_invoices:read',
  'finance/factures-libres/nouvelle': ['manual_invoices:write', 'company_finance:read'],
  'finance/factures-libres/:id': 'manual_invoices:read',
  'finance/devis': 'manual_invoices:read',
  'finance/devis/nouveau': ['manual_invoices:write', 'company_finance:read'],
  'finance/devis/:id/modifier': ['manual_invoices:write', 'company_finance:read'],
  'finance/devis/:id': 'manual_invoices:read',
  'finance/articles': ['manual_invoices:read', 'company_finance:read'],
  'finance/activites': 'company_finance:read',
  'finance/chorus-pro': 'company_finance:read',
  'finance/liens-de-paiement': 'company_finance:read',
  // Le lien de paiement d'essai (doc payment/les-liens-de-paiement.md, § 4 bis), son propre droit.
  'finance/lien-de-paiement-d-essai': 'pay_link_test:read',

  'comptes-clients/:id': 'b2b_companies:read',
  'comptes-clients/:id/dashboard': null,
  'comptes-clients/:id/informations': null,
  'comptes-clients/:id/sous-comptes': null,
  // Les notes de la commerciale : ni la comptabilité ni le support, qui lisent pourtant la fiche.
  'comptes-clients/:id/notes': 'b2b_client_notes:read',
  // Posé le 2026-10-12 : qui ne lit que les comptes prenait un 403 sur la liste.
  'comptes-clients/:id/commandes': 'b2b_orders:read',
  // La MÊME commande que `commandes/:orderId`, sous le bandeau de son compte, et
  // derrière le MÊME droit : la coquille n'ouvre que `b2b_companies:read`, et
  // hériter ici laisserait lire les commandes à qui ne le peut pas ailleurs.
  'comptes-clients/:id/commandes/:orderId': 'b2b_orders:read',
  // Le seul onglet de la fiche qui ne suit PAS le droit du parent : voir ce
  // qu'un client a négocié n'est pas voir sa fiche.
  'comptes-clients/:id/tarifs': 'b2b_pricing:read',
  // La carte d'un site : la lire demande le catalogue qu'elle restreint.
  'comptes-clients/:id/carte': 'lfc_catalog:read',
  // La carte commune des sites : le même droit que la carte d'un site.
  'comptes-clients/:id/carte-des-sites': 'lfc_catalog:read',
  // Le sur mesure a son droit à part (Hugo, 2026-10-30) : ni celui du
  // compte, ni celui du catalogue.
  'comptes-clients/:id/articles-reserves': 'lfc_made_to_order:read',
  'comptes-clients/:id/facturation': null,
  'comptes-clients/:id/stats': null,
  'comptes-clients/:id/paniers-recurrents': null,
  'comptes-clients/:id/alertes': null,
  'comptes-clients/:id/data': null,

  // ADMIN — ce qui se règle sur les GENS. Le parent s'ouvre sur le plus faible
  // des deux droits, et chaque vue porte le sien : `null` aurait donné à
  // l'annuaire de l'équipe le mur des sociétés, qui n'est pas le sien.
  // L'un QUELCONQUE des droits de ses vues (Hugo, 2026-10-19) : qui n'avait
  // que `staff_access:read` voyait l'entrée et se faisait refuser.
  admin: {
    anyOf: [
      'b2b_companies:read',
      'staff_access:read',
      'b2b_feature_access:read',
      'activity:read',
      'staff_notice_audiences:read',
      'lfd_webhooks:read',
    ],
  },
  'admin/acces-en-attente': 'b2b_companies:read',
  'admin/utilisateurs': 'staff_access:read',
  // Le MÊME droit que l'annuaire, délibérément : définir un rôle et
  // l'attribuer sont le même pouvoir. Un mur plus faible ici laisserait
  // fabriquer des droits à qui n'a pas celui de les donner.
  'admin/roles': 'staff_access:read',
  // L'éditeur exige `staff:write`, pas `staff:read` : voir un rôle et le
  // définir ne sont pas le même geste, et l'URL d'un formulaire se tape.
  'admin/roles/nouveau': 'staff_access:write',
  'admin/roles/:key': 'staff_access:write',
  // Sa propre ressource (plan inscription pro §2.4) : le parent s'ouvre sur les
  // sociétés, et couper la vente en ligne n'est pas lire une fiche client.
  'admin/feature-access': 'b2b_feature_access:read',
  // Le journal traverse les modules : il a sa propre ressource, et n'hérite
  // donc pas du `companies:read` de son parent.
  'admin/journal': 'activity:read',
  // Le webhook de la vitrine, venu de Gestion Boutique le 2026-10-19, sous le
  // droit que ses routes serveur opposent (`@AdminSurface("lfd_webhooks")`).
  'admin/webhook-vitrine': 'lfd_webhooks:read',
  // À qui part un avis de l'équipe, sous le droit que la route serveur oppose
  // (`@AdminSurface("staff_notice_audiences")`).
  'admin/destinataires-des-avis': 'staff_notice_audiences:read',

  // Son PROPRE périmètre, et pas `settings:read` : regarder la flotte n'est pas
  // la régler. Le jour où l'un s'ouvre à quelqu'un, l'autre n'a aucune raison
  // de suivre — et un écran qui expose la topologie interne mérite sa décision.
  sante: 'ops_health:read',
  'sante/apres-deploiement': 'ops_post_deploy:read',

  // Les Réglages vidés le 2026-10-10 : la facturation est une page de la
  // Documentation, les réglages commerciaux une vue de l'Exploitation.
  'documentation/facturation': OPEN,
  'documentation/mediatheque': OPEN,
  'documentation/webhook-vitrine': OPEN,
  // La même coquille, pour Réglages › Sites (S1, 2026-10-13) : elle ne
  // dessine rien, chaque écran porte son garde.
  reglages: OPEN,
  // LES SITES — sous leur propre droit (Q-S5), comme `admin/sites`. La
  // création demande l'écriture : sans elle, la page s'ouvrirait sur un
  // « Ajouter » que le serveur refuserait. `nouveau` AVANT `:id`.
  'reglages/sites': 'lfc_site_settings:read',
  'reglages/sites/nouveau': 'lfc_site_settings:write',
  'reglages/sites/:id': 'lfc_site_settings:read',
  // RÉGLAGES › COMMANDES (plan-reglages-commandes.md, O1b) — deux droits, ceux
  // des routes serveur : l'interrupteur à part (Q5), l'heure limite et
  // l'annulation ensemble.
  // « Qui commande » : l'un des droits de lecture des blocs qu'elle montre
  // (`qui-commande.md`, § 2) ; le jour même y a déménagé.
  'reglages/commandes/qui-commande': {
    anyOf: [
      'lfc_order_opening:read',
      'lfc_order_settings:read',
      'delivery_availability:read',
      'lfc_site_settings:read',
    ],
  },
  'reglages/commandes/heure-limite': { anyOf: ['lfc_order_settings:read', 'b2b_late_fee:read'] },
  'reglages/commandes/controle-qualite': 'lfc_order_settings:read',
  'reglages/commandes/annulation': 'lfc_order_settings:read',
  'reglages/commandes/applications-tierces': 'lfc_order_settings:read',

  // **Médiathèque** — hors de `pim/`, derrière SA ressource : le mur que la
  // route serveur oppose (`@AdminSurface("media_library")`). Elle a eu la
  // sienne le 2026-09-23 ; cette ligne a suivi le 2026-10-02.
  mediatheque: 'media_library:read',
  // **Matrice des allergènes** — hors de `pim/` (gardé par `pim_catalog`),
  // derrière SON droit, celui des trois routes serveur (plan Q6, 2026-10-20).
  'matrice-allergenes': 'allergen_matrix:read',
  // Les événements et leurs fiches de fonction : lire ouvre la table et le
  // détail ; les gestes demandent l'écriture, que l'écran seul propose.
  evenements: 'events:read',
  'evenements/fournisseurs': 'events:read',
  'evenements/:id/commandes/:orderId/produits': 'events:read',
  'evenements/:id': 'events:read',

  // **Folie Events** — la billetterie (folie-event/plan-e1.md). Les sociétés
  // gérées et le journal des ventes ont leur droit à eux.
  'folie-event': 'folie_event_programme:read',
  'folie-event/evenements': 'folie_event_programme:read',
  'folie-event/evenements/:id': 'folie_event_programme:read',
  'folie-event/evenements/:id/bilan': 'folie_event_programme:read',
  'folie-event/evenements/:id/vente': 'folie_event_programme:read',
  'folie-event/evenements/:id/remboursements': 'folie_event_refunds:read',
  'folie-event/rendez-vous': 'folie_event_programme:read',
  'folie-event/rendez-vous/nouveau': 'folie_event_programme:write',
  'folie-event/rendez-vous/:id': 'folie_event_programme:read',
  'folie-event/rendez-vous/:id/modifier': 'folie_event_programme:write',
  'folie-event/lieux': 'folie_event_programme:read',
  'folie-event/lieux/nouveau': 'folie_event_programme:write',
  'folie-event/lieux/:id': 'folie_event_programme:read',
  // Le plan de table a son droit à lui : placer n'est pas tenir le programme.
  'folie-event/lieux/:id/tables': 'seating_plans:read',
  'folie-event/lieux/:id/salles': 'seating_plans:read',
  'folie-event/lieux/:id/salles/nouvelle': 'seating_plans:write',
  'folie-event/lieux/:id/salles/:roomId': 'seating_plans:read',
  'folie-event/lieux/:id/salles/:roomId/mises-en-place/nouvelle': 'seating_plans:write',
  'folie-event/lieux/:id/salles/:roomId/mises-en-place/:setupId': 'seating_plans:read',
  'folie-event/evenements/:id/seances/:sessionId/plan-de-table': 'seating_plans:read',
  // Sans `seating_allergies`, la fiche s'ouvre et dit « accès réservé ».
  'folie-event/evenements/:id/seances/:sessionId/fiche-de-service': 'seating_plans:read',
  'folie-event/themes': 'folie_event_programme:read',
  'folie-event/societes': 'folie_event_settings:read',
  'folie-event/legal': 'folie_event_legal:read',
  'folie-event/legal/cgv/:companyId': 'folie_event_legal:read',
  'folie-event/legal/site/:kind': 'folie_event_legal:read',
  'folie-event/journal': 'folie_event_fiscal:read',
  'folie-event/cles': 'folie_event_keys:read',

  // **Folie Shop** — l'espace de la seconde application (folie-shop/le-catalogue.md,
  // § 8.0) : lire ouvre chaque écran, les gestes demandent l'écriture.
  'folie-shop/produits': 'folie_shop_catalogue:read',
  'folie-shop/produits/:id': 'folie_shop_catalogue:read',
  'folie-shop/collections': 'folie_shop_catalogue:read',
  'folie-shop/collections/:id': 'folie_shop_catalogue:read',
  'folie-shop/categories': 'folie_shop_catalogue:read',
  'folie-shop/categories/:id': 'folie_shop_catalogue:read',
  'folie-shop/tailles': 'folie_shop_catalogue:read',
  'folie-shop/tailles/:id': 'folie_shop_catalogue:read',
  'folie-shop/couleurs': 'folie_shop_catalogue:read',
  'folie-shop/couleurs/:id': 'folie_shop_catalogue:read',
  // Son stock, sous SON droit (folie-shop/plan-stock.md, § 14, S1).
  'folie-shop/stock/articles': 'folie_shop_stock:read',
  'folie-shop/stock/articles/:sku': 'folie_shop_stock:read',
  'folie-shop/stock/receptions': 'folie_shop_stock:read',
  'folie-shop/stock/receptions/:id': 'folie_shop_stock:read',
  'folie-shop/stock/transferts': 'folie_shop_stock:read',
  'folie-shop/stock/transferts/:id': 'folie_shop_stock:read',
  'folie-shop/stock/web': 'folie_shop_stock:read',
  'folie-shop/stock/rangement': 'folie_shop_stock:read',
  'folie-shop/stock/emplacements': 'folie_shop_stock:read',
  'folie-shop/stock/emplacements/:id': 'folie_shop_stock:read',
  'folie-shop/stock/a-surveiller': 'folie_shop_stock:read',
  'folie-shop/stock/inventaires': 'folie_shop_stock:read',
  'folie-shop/stock/inventaires/:id': 'folie_shop_stock:read',
  'folie-shop/stock/pertes': 'folie_shop_stock:read',
  'folie-shop/stock/pertes/nouvelle': 'folie_shop_stock:write',
  'folie-shop/stock/pertes/:id': 'folie_shop_stock:read',
  'folie-shop/stock/ventes': 'folie_shop_stock:read',
  'folie-shop/stock/ventes/nouvelles': 'folie_shop_stock:write',
  'folie-shop/stock/ventes/:id': 'folie_shop_stock:read',
  'folie-shop/stock/ecarts': 'folie_shop_stock:read',
  'folie-shop/stock/boutiques-en-ligne': 'folie_shop_stock:read',
  'folie-shop/stock/precommandes': 'folie_shop_stock:read',
  'folie-shop/stock/retours-clients': 'folie_shop_stock:read',
  'folie-shop/stock/retours-clients/nouveau': 'folie_shop_stock:write',
  'folie-shop/stock/retours-clients/:id': 'folie_shop_stock:read',
  'folie-shop/stock/kits': 'folie_shop_stock:read',
  'folie-shop/stock/kits/nouvelle': 'folie_shop_stock:write',
  'folie-shop/stock/kits/:id': 'folie_shop_stock:read',
  'folie-shop/stock/assemblages': 'folie_shop_stock:read',
  'folie-shop/stock/assemblages/nouveau': 'folie_shop_stock:write',
  'folie-shop/stock/assemblages/:id': 'folie_shop_stock:read',
  'folie-shop/stock/reassort': 'folie_shop_stock:read',
  'folie-shop/stock/seuils': 'folie_shop_stock:read',
  'folie-shop/stock/etiquettes': 'folie_shop_stock:read',
  'folie-shop/stock/a-compter': 'folie_shop_stock:read',
  'folie-shop/stock/valeur': 'folie_shop_stock_value:read',
  'folie-shop/stock/periode': 'folie_shop_stock_value:read',
  'folie-shop/stock/approbations': 'folie_shop_stock_value:read',
  'folie-shop/stock/approbations/:kind/:id': 'folie_shop_stock_value:read',
  // Ses achats, sous LEUR droit ; l'import est un geste, donc `:write`.
  'folie-shop/achats/commandes': 'folie_shop_purchasing:read',
  'folie-shop/achats/commandes/:id': 'folie_shop_purchasing:read',
  'folie-shop/achats/conteneurs': 'folie_shop_purchasing:read',
  'folie-shop/achats/conteneurs/:id': 'folie_shop_purchasing:read',
  'folie-shop/achats/conteneurs/:id/liste-de-colisage': 'folie_shop_purchasing:write',
  'folie-shop/achats/factures': 'folie_shop_stock_value:read',
  'folie-shop/achats/factures/:id': 'folie_shop_stock_value:read',
  'folie-shop/achats/retours': 'folie_shop_purchasing:read',
  'folie-shop/achats/retours/:id': 'folie_shop_purchasing:read',
  'folie-shop/achats/fournisseurs': 'folie_shop_purchasing:read',
  'folie-shop/achats/fournisseurs/:id': 'folie_shop_purchasing:read',
  'folie-shop/achats/propositions': 'folie_shop_purchasing:read',
  'folie-shop/achats/saisons': 'folie_shop_purchasing:read',
  'folie-shop/achats/saisons/:id': 'folie_shop_purchasing:read',
  // Ses montants, et la liste des saisons pour en choisir une : deux droits.
  'folie-shop/achats/budget': ['folie_shop_stock_value:read', 'folie_shop_purchasing:read'],
  'folie-shop/achats/previsions': 'folie_shop_purchasing:read',
  'folie-shop/achats/reglages': 'folie_shop_purchasing:read',

  // **Opérations datées** et **Promotions** — premier niveau depuis le
  // 2026-10-13 (Hugo), sous le mur des espaces qu'elles ont quittés :
  // préparer une opération, c'est choisir des articles et fixer des dates
  // (`pim_catalog`) ; la frise LIT la même chose que la grille (`b2b_settings`).
  // Les opérations sont tenues au commerce, sous LEUR droit (Q2 du plan de
  // bascule) depuis le retrait de l'écran du référentiel (2026-10-16).
  operations: 'lfc_operations:read',
  fidelite: 'lfc_loyalty:read',
  // En Gestion Boutique depuis le 2026-10-26 (décision de Hugo), sous LEUR droit.
  'limites-de-prix': 'lfc_price_limits:read',
  suggestions: 'lfc_suggestions:read',
  // Les formules (2026-10-19, F2a), sous LEUR droit.
  formules: 'shop_bundles:read',
  'formules/:key': 'shop_bundles:read',
  // La mise en avant par audience (2026-10-18), sous le droit que la route
  // serveur oppose (`@AdminSurface("lfc_catalog")`).
  'mise-en-avant': 'lfc_catalog:read',
  'operations/:key': 'lfc_operations:read',
  promotions: 'b2b_settings:read',
  // **Catalogue publié** — parti de l'espace E-commerce le 2026-10-15 (H9),
  // sous le mur qu'il y avait : le paramétrage de ce que la boutique vend.
  'catalogue-publie': 'b2b_settings:read',
  'promotions/frise': 'b2b_settings:read',
  'promotions/simulateur': 'b2b_settings:read',
  // **Promotions ciblées** (plan des promotions, L7) — lues sous l'un OU l'autre droit,
  // comme la route serveur.
  'promotions-ciblees': { anyOf: ['b2b_pricing:read', 'lfc_site_settings:read'] },
  // Écrites sous b2b_pricing seul : un seul endroit (promotions.md, § 2.15, 2026-10-31).
  'promotions-ciblees/nouvelle': 'b2b_pricing:write',
  'promotions-ciblees/:id': { anyOf: ['b2b_pricing:read', 'lfc_site_settings:read'] },
  // Les cadeaux de commande, sous LEUR droit.
  'cadeaux-de-commande': 'lfc_order_gifts:read',

  // **Vitrine** — hors de l'espace B2B, derrière SA ressource : sous `b2b`, le
  // mur `b2b_settings` l'aurait fermée à la communication, qui la compose
  // (boutique-rayon-layout.md, D7). L'ancienne adresse redirige.
  vitrine: 'b2b_storefront:read',

  // **Textes de la boutique** — même métier et même mur que la vitrine
  // (`@AdminSurface("b2b_storefront")`, plan-textes-de-la-boutique.md, §7).
  'textes-boutique': 'b2b_storefront:read',

  // **Les e-mails** — l'éditeur par blocs, derrière le mur des routes
  // `/admin/mail-templates` (plan-editeur-par-blocs.md, § 6, S4c).
  emails: 'mail_templates:read',
  'emails/:template': 'mail_templates:read',
  'emails/:template/historique': 'mail_templates:read',
  // Les trois onglets d'un espace (§ 25, retouche du 2026-11-07) ; la racine
  // de l'espace redirige vers Templates.
  'emails/espaces/:space/templates': 'mail_templates:read',
  'emails/espaces/:space/charte': 'mail_templates:read',
  'emails/espaces/:space/expediteur': 'mail_templates:read',
  // Le suivi des envois et le registre des accords : lire ce qui est parti,
  // pas écrire un modèle — d'où leur droit propre (le-suivi-des-e-mails.md,
  // la-desinscription-et-l-accord.md, C4).
  'emails/envois': 'mail_sends:read',
  'emails/desinscriptions': 'mail_sends:read',

  // **Pied de page** et **Contact** — partis de l'espace E-commerce pour la
  // section Communication le 2026-10-15 (Hugo), chacun sous le droit qu'il y
  // avait : le pied de page héritait de `b2b_settings` (le mur que sa route
  // serveur oppose) ; le contact garde le sien — répondre aux messages n'est
  // pas régler la vente (demandes-clients.md, §5.6).
  'pied-de-page': 'b2b_settings:read',
  contact: 'b2b_contact:read',

  // **Outils agent** — hors de `pim/`, et gardé PLUS SERRÉ que lui : le
  // référentiel s'ouvre en lecture (`pim_catalog:read`), cet atelier écrit. Il
  // ne peut donc pas hériter, sinon un lecteur du catalogue armerait des outils
  // d'écriture et récolterait des 403 — ce que la table existe pour empêcher.
  // Deux trousses depuis le 2026-10-11 : le référentiel OU la médiathèque,
  // chacune en écriture ; la page ne déclare que celle dont on a le droit.
  // Trois depuis le 2026-10-11 : l'exploitation, en lecture (`ops_health:read`).
  // Cinq depuis le 2026-10-14 : la flotte, en lecture (`delivery_settings:read`).
  // Six depuis le 2026-10-15 : les droits, en lecture (`staff_access:read`).
  // Sept depuis le 2026-10-18 : les suggestions, en lecture (`lfc_suggestions:read`).
  // Huit le même jour : les audiences, en lecture de la croissance (`b2b_growth:read`).
  // Neuf depuis le 2026-10-20 : les ingrédients, en lecture du référentiel
  // (`pim_catalog:read`) ; leurs écritures ne se déclarent qu'avec `:write`.
  'outils-agent': {
    anyOf: [
      'pim_catalog:write',
      'media_library:write',
      'ops_health:read',
      'b2b_companies:read',
      'delivery_settings:read',
      'staff_access:read',
      'lfc_suggestions:read',
      'b2b_growth:read',
      'pim_catalog:read',
    ],
  },

  pim: 'pim_catalog:read',
  // La SEULE vue du PIM à ne pas hériter : poser un taux de TVA est une
  // décision comptable, et `catalog:write` est réservé à l'admin. La ressource
  // `tax` existe pour ça — sans retirer de lecture à qui l'avait.
  'pim/tva': 'pim_tax:read',
  // L'ÉCRITURE, pas la lecture de ses voisins : la tranche fiscale du journal
  // est servie sous `pim_tax:write` (plan journal, lot 4) — en `read`, le
  // commercial ouvrirait un écran dont chaque appel rendrait 403.
  'pim/journal-fiscal': 'pim_tax:write',
  'pim/catalogue': null,
  'pim/revisions': null,
  // Le diff vivant : même mur que les ancres elles-mêmes — c'est une LECTURE du
  // catalogue, elle ne pose rien et ne publie rien.
  // La famille se règle sur SA page depuis c-0 : même droit que la liste, elle
  // n'ouvre rien de plus — le référentiel garde chaque écriture de son côté.
  'pim/categories/nouveau': null,
  'pim/categories/:id': null,
  'pim/categories': null,
  // Le registre décide de ce qu'on peut VENDRE, mais ne porte aucun taux :
  // `catalog:read` suffit, et `tax:read` serait un mur pour rien.
  'pim/contextes': null,
  // La PROVENANCE ne touche à aucun prix : `catalog:read` suffit, et `tax:read`
  // serait un mur pour rien.
  'pim/ingredients': null,
  'pim/appellations': null,
  'pim/allergenes': null,
  'pim/conditionnements': null,
  'pim/options-de-commande': null,
  'pim/limites-de-commande': null,
  'pim/produits/nouveau': null,
  'pim/produits/:id': null,
  'pim/produits': null,
  // LA PRODUCTION est un ESPACE dont la coquille n'est PAS gardée depuis le
  // 2026-10-01 (droits-par-geste.md, DG-D1) : le plan du soir, la fiche
  // d'atelier et le colisage sont trois droits, et chaque vue porte le sien.
  production: OPEN,
  // LE FOURNIL, sorti de la Production le 2026-10-06, sous la fiche d'atelier.
  fournil: 'production_worksheet:read',
  // UN ESPACE depuis le lot R3d (2026-10-21) : coquille ouverte, onglets gardés.
  'prod-manager': OPEN,
  'prod-manager/previsionnel': 'production_plan:read',
  // Les réassorts (ancien « Réassorts à produire », lot R1) : la fournée OU le prévisionnel.
  'prod-manager/reassorts': 'production_resupply:read',
  'prod-manager/reassorts/nouveau': 'production_resupply:write',
  'prod-manager/reassorts/brouillon/:draftId': 'production_resupply:write',
  // Partis en Réglages › Production le 2026-10-13 (Hugo).
  'reglages/production/fournil': 'production_settings:read',
  // Les raccourcis du fournil (plan des raccourcis, S1, 2026-10-28).
  'reglages/production/raccourcis': 'production_settings:read',
  // Le Plan de production et ses onglets (Hugo, 2026-12-17) : coquille
  // ouverte, chaque onglet gardé — les postes ont leur droit à part.
  'reglages/production/plan': OPEN,
  'reglages/production/plan/arret': 'production_settings:read',
  'reglages/production/plan/dossier': 'production_settings:read',
  'reglages/production/plan/envoi': 'production_settings:read',
  // Les postes du fournil (plan des postes, § 3.8), un réglage depuis le 2026-11-17.
  'reglages/production/plan/postes': 'production_workstations:read',
  // La simulation du dossier de prod, une page des Réglages (2026-11-17).
  'reglages/production/plan/simulation': 'production_workstations:read',
  'reglages/niveau-de-suivi': 'production_settings:read',
  'reglages/niveau-de-suivi/apercu': 'production_settings:read',
  // LE COMPTOIR non plus : la file de retrait (`handover_counter`) et la
  // commande pro (`b2b_place_order`) sont deux droits. Attester un retrait
  // passe par `retrait/:token`, qui exige l'écriture.
  // UNE VUE à part des espaces, sous son propre droit : elle montre le nom des
  // clients du jour sans ouvrir les commandes (architecture-supervision-du-jour.md).
  supervision: 'b2b_supervision:read',
  comptoir: OPEN,
  'comptoir/retrait': 'handover_counter:read',
  // Le réassort (2026-10-12, pas encore construit) : le poste du retrait.
  'comptoir/reassort': 'handover_counter:read',
  // Les modèles de réassort : leur propre droit (commander.md § 6, § 6).
  'comptoir/modeles-reassort': 'resupply_templates:read',
  'comptoir/modeles-reassort/:siteId/nouveau': 'resupply_templates:write',
  'comptoir/modeles-reassort/:siteId/:templateId': 'resupply_templates:write',
  // Lire les clients du comptoir ET commander : deux gardes, deux droits
  // (architecture-commande-au-comptoir.md). `b2b_companies` n'y apparaît pas — c'est le
  // point : le vendeur de comptoir n'a pas la fiche client.
  // L'onglet du comptoir n'est qu'un relais vers la page à part, sous les
  // mêmes deux droits que la saisie qu'il ouvre.
  'comptoir/nouvelle-commande': ['b2b_counter:read', 'b2b_place_order:write'],
  // La saisie, page à part (décidé par Hugo le 2026-11-21) : le choix « pro ou
  // particulier » et les deux saisies du comptoir sous ses deux droits
  // (commande-particulier-reglee-en-boutique.md). `:id` est LA saisie d'un
  // compte, pour toute l'équipe qui passe commande : la fiche ou le comptoir
  // pour lire le client (`plan-une-seule-saisie.md`).
  'nouvelle-commande': ['b2b_counter:read', 'b2b_place_order:write'],
  'nouvelle-commande/pro': ['b2b_counter:read', 'b2b_place_order:write'],
  'nouvelle-commande/particulier': ['b2b_counter:read', 'b2b_place_order:write'],
  'nouvelle-commande/:id': [
    'b2b_place_order:write',
    { anyOf: ['b2b_companies:read', 'b2b_counter:read'] },
  ],
  // LA LIVRAISON est un ESPACE dont la coquille n'est PAS gardée : ses vues
  // relèvent de deux droits distincts, et un garde commun fermerait l'une à qui
  // ne tient que l'autre (preparer-la-tournee.md, lot 2). La coquille ne
  // montre rien d'elle-même ; chaque vue porte son garde.
  // LE COURSIER (2026-10-03) : la page du livreur, hors de la Livraison.
  coursier: 'delivery_driving:read',
  colisage: 'production_packing:read',
  'coursier/:roundId/chargement': 'delivery_driving:read',
  // Le texte d'information du livreur (rgpd-livreur.md §7) : le droit de la page.
  'coursier/mes-donnees': 'delivery_driving:read',
  livraison: OPEN,
  // Coquille ouverte, l'écran gardé ; la « Feuille de route » est retirée
  // (Hugo, 2026-10-26) et son adresse redirige.
  'tour-manager': OPEN,
  'tour-manager/tournees': 'delivery_rounds:read',
  'tour-manager/adresses': 'delivery_rounds:read',
  'livraison/non-remis': 'delivery_rounds:read',
  // « À décider » (a-la-porte.md, B3) : le droit de décider, pas celui des
  // tournées ni des comptes (2026-10-02) ; la page s'ouvre en lecture, les
  // réponses demandent l'écriture (2026-10-07, audit Q5).
  'livraison/a-decider': 'delivery_decisions:read',
  // Tiré des positions des livreurs : l'écriture des tournées, lecture comprise.
  'livraison/carnet-a-corriger': 'delivery_rounds:write',
  'livraison/simulateur': 'delivery_rounds:read',
  'livraison/assistant-achat': 'delivery_rounds:read',
  // Le chargement (lot 4) : ouvrir un bac, une tournée, des étiquettes est une
  // LECTURE ; les gestes demandent l'écriture, que l'écran seul propose.
  'livraison/chargement': 'delivery_loading:read',
  'livraison/chargement/:roundId': 'delivery_loading:read',
  // La fiche d'un bac se lit sous le colisage OU le chargement (2026-10-02).
  'livraison/bac/:binId': { anyOf: ['production_packing:read', 'delivery_loading:read'] },
  // Les RÉGLAGES de la livraison, partis en Réglages › Livraison le
  // 2026-10-13 (Hugo), mêmes droits.
  'reglages/livraison/vehicules': 'delivery_settings:read',
  'reglages/livraison/bacs': 'delivery_settings:read',
  'reglages/livraison/contenances': 'delivery_settings:read',
  'reglages/livraison/depart': 'delivery_settings:read',
  // Venue des réglages de l'e-commerce (2026-10-10) : ses deux droits, l'un OU l'autre.
  'reglages/livraison/zones': { anyOf: ['delivery_availability:read', 'delivery_fee:read'] },
  // Réglages › Colisage (2026-10-25) : le droit des bacs.
  'reglages/colisage': 'delivery_settings:read',
  // Réglages › Comptoir (2026-11-19) : le droit des réglages de commande.
  'reglages/comptoir/suivi-du-stock': 'lfc_order_settings:read',
  // Réglages › Comptabilité : le droit de la comptabilité, comme la route d'API.
  'reglages/comptabilite/facturation-automatique': 'b2b_accounting:read',
  'reglages/comptabilite/documents': 'b2b_accounting:read',
  // Un QR de sa propre origine et un mode d'emploi : rien à garder.
  'app-mobile': OPEN,
  // 🔴 **L'outillage de développement**, et son absence de garde est le point.
  //
  // Le mur qui compte est côté SERVEUR : la route est murée par `b2b_settings`
  // et refuse toute base qui n'est pas locale. Un `permissionGuard` ici
  // donnerait l'illusion que c'est lui qui protège, et masquerait le vrai —
  // celui qui rend le geste inexprimable en production.
  //
  // Et cet écran n'existe PAS dans un build de production : `dev-tools.ts` n'y
  // déclare aucune route, donc il n'est pas émis. Il n'est ici que parce que la
  // suite tourne, comme `ng serve`, en configuration de développement.
  dev: OPEN,
  // AUCUN garde, et c'est voulu : de la prose sur le fonctionnement du
  // catalogue, pas une donnée. Elle n'a pas de parent dont hériter — d'où
  // `OPEN` plutôt que `null`.
  documentation: OPEN,
  // Ses sections héritent de l'absence de garde, mais `null` est réservé à
  // l'héritage d'un parent GARDÉ : sans garde au-dessus, elles sont ouvertes
  // pour la même raison que leur parent, et le disent chacune.
  'documentation/parametrage-general': OPEN,
  'documentation/parametrage-produit': OPEN,
  'documentation/remplir-une-fiche-produit': OPEN,
  'documentation/vue-d-ensemble': OPEN,
  'documentation/briques': OPEN,
  'documentation/segmentation-web': OPEN,

  commercial: 'b2b_companies:read',
  'commercial/cockpit': 'b2b_growth:read',
  // La synthèse du jour lit les commandes, sous le droit de leur route serveur.
  'commercial/synthese-du-jour': 'b2b_orders:read',
  // Les relances lisent les fiches, et l'appel s'y note sous le même droit.
  'commercial/relances': 'b2b_companies:read',
  'commercial/prospects': 'b2b_growth:read',
  // L'espace Analytics : un droit à l'entrée, dont chaque vue hérite.
  analytics: 'b2b_growth:read',
  'analytics/chiffre-d-affaires': null,
  // Les ventes par produit (les-ventes-par-produit.md).
  'analytics/produits': null,
  'analytics/adoption-marketplace': null,
  // Les heures de commande et la régularité (heures-et-regularite.md).
  'analytics/heures-et-regularite': null,
  'analytics/croissance': null,
  // Les audiences de la clientèle (plan-audiences.md, A1, 2026-10-18).
  'analytics/audiences': null,
  // Les rapports du sur mesure (le-sur-mesure.md, lot R, 2026-10-30).
  'analytics/sur-mesure': null,
  // Les commandes à régler en boutique, à part du CA web, sous le même droit
  // (commande-particulier-reglee-en-boutique.md, § 4.2).
  'analytics/a-regler-en-boutique': null,
  // Les clés de l'export des ventes (plan-export-des-ventes.md, § 6.1).
  'export-des-ventes': 'exports:read',
  'commercial/calendrier': 'b2b_growth:read',
  // LES DEMANDES CLIENTS, venues de `/b2b/demandes` le 2026-10-17 (Hugo) : le
  // droit du contact (demandes-clients.md, §6.8). Le mur `b2b_settings` de
  // l'ancienne coquille E-commerce tombe ; celui du Commercial s'y ajoute.
  'commercial/demandes': 'b2b_contact:read',
  // Les réglages du commercial (2026-10-13) — venus de l'Exploitation, passés
  // par l'espace Commercial, rangés en Réglages › Commercial le même jour.
  'reglages/commercial/disponibilite': 'b2b_commercial_appointment:read',
  'reglages/commercial/marches': 'b2b_growth:read',
  'reglages/commercial/familles-d-activite': 'b2b_growth:read',
  'reglages/commercial/alertes': 'b2b_commercial_alert:read',
  // Les motifs des demandes, venus de l'e-commerce : leur propre droit, sorti
  // de `b2b_contact` (Hugo, 2026-10-13).
  'reglages/commercial/motifs-des-demandes': 'b2b_request_reasons:read',
  // Les deux gabarits héritent du mur de `commercial` (`growth:read`) : ils
  // portent des prix négociés, et la même personne qui voit les prospects
  // négocie leurs tarifs.
  'commercial/tarification/mercuriales-templates': null,
  'commercial/tarification/devis-templates': null,
  'commercial/tarification/mercuriales-templates/:id': null,
  'commercial/tarification/devis-templates/:id': null,

  'rendez-vous/:appointmentId': 'b2b_appointments:read',
};

/**
 * Les sous-arbres chargés à la demande (`loadChildren`), greffés ici pour que
 * leurs écrans passent les mêmes contrôles que les autres. Un test vérifie que
 * la route qui charge un sous-arbre inscrit rend bien ce tableau.
 */
const LAZY_CHILDREN: Readonly<Record<string, readonly Route[]>> = {
  'folie-shop': folieShopRoutes,
  'folie-event': folieEventRoutes,
};

/** Toutes les routes de l'arbre, avec leur chemin complet. */
function flatten(tree: readonly Route[], prefix = ''): { path: string; route: Route }[] {
  return tree.flatMap((route) => {
    const path = [prefix, route.path ?? ''].filter((part) => part !== '').join('/');
    const children = route.children ?? (route.loadChildren ? (LAZY_CHILDREN[path] ?? []) : []);
    return [{ path, route }, ...flatten(children, path)];
  });
}

/** Les routes qui rendent un écran — une redirection n'en rend aucun. */
function screens(): { path: string; route: Route }[] {
  return flatten(routes).filter(
    ({ route }) => route.loadComponent !== undefined || route.component !== undefined,
  );
}

/**
 * Ce garde porte-t-il sa permission ? Prédicat vérifié plutôt que conversion :
 * `canActivate` accepte aussi les gardes historiques (une classe, voire une
 * chaîne), et `in` seul ne compile pas sur cette union.
 */
function carriesPermission(guard: unknown): guard is PermissionGuard {
  return typeof guard === 'function' && 'permission' in guard;
}

function carriesAnyOf(guard: unknown): guard is AnyPermissionGuard {
  return typeof guard === 'function' && 'anyOf' in guard;
}

/**
 * Les permissions déclarées par cette route, TOUTES, ou `null` si elle n'en
 * déclare pas. Toutes et non la première : la commande pro du comptoir porte
 * deux gardes, et n'en lire qu'un laissait le second changer sans rien rougir.
 */
function declaredPermission(route: Route): readonly (StaffPermission | AnyOf)[] | null {
  const permissions = (route.canActivate ?? []).flatMap(
    (g: unknown): (StaffPermission | AnyOf)[] => {
      if (carriesPermission(g)) {
        return [g.permission];
      }
      return carriesAnyOf(g) ? [{ anyOf: g.anyOf }] : [];
    },
  );
  return permissions.length === 0 ? null : permissions;
}

function keyOf(access: StaffPermission | AnyOf): string {
  return typeof access === 'string' ? access : access.anyOf.join(' | ');
}

/** Une forme comparable d'un accès : `null`, ou les permissions dans l'ordre. */
function accessKey(access: ScreenAccess | readonly (StaffPermission | AnyOf)[]): string | null {
  if (access === null || access === OPEN) {
    return null;
  }
  return isList(access) ? access.map(keyOf).join(' + ') : keyOf(access);
}

function isList(
  access: StaffPermission | AnyOf | readonly (StaffPermission | AnyOf)[],
): access is readonly (StaffPermission | AnyOf)[] {
  return Array.isArray(access);
}

describe("l'arbre de routes du back-office", () => {
  it('greffe chaque sous-arbre inscrit à la route qui le charge, et le même tableau', async () => {
    const lazy = new Map(
      flatten(routes)
        .filter(({ route }) => route.loadChildren !== undefined)
        .map(({ path, route }) => [path, route] as const),
    );
    for (const [path, children] of Object.entries(LAZY_CHILDREN)) {
      expect(await lazy.get(path)?.loadChildren?.()).toBe(children);
    }
  });

  it("n'a aucun écran absent de la table", () => {
    const missing = screens()
      .map(({ path }) => path)
      .filter((path) => !(path in SCREENS));

    expect(missing).toEqual([]);
  });

  it('ne garde aucun écran que la table ne connaît plus', () => {
    const live = new Set(screens().map(({ path }) => path));
    const stale = Object.keys(SCREENS).filter((path) => !live.has(path));

    expect(stale).toEqual([]);
  });

  it('ferme chaque écran derrière EXACTEMENT le droit annoncé', () => {
    const wrong = screens()
      .map(({ path, route }) => ({ path, declared: declaredPermission(route) }))
      // Un écran `OPEN` ne déclare rien — c'est exactement ce qu'on attend de lui.
      .filter(({ path, declared }) => accessKey(declared) !== accessKey(SCREENS[path] ?? null));

    expect(wrong).toEqual([]);
  });

  it('garde les anciennes adresses des écrans déménagés', () => {
    // Catalogue et Tarification ont quitté les Réglages pour l'espace B2B, puis
    // « Retraits & livraisons », découpé en trois pages de ses réglages.
    // Leurs URL vivent dans des favoris et des liens collés : un rangement qui
    // rend 404 se paie par celui qui ne l'a pas fait.
    const reglages = routes.find((route) => route.path === 'reglages');
    const moved = (reglages?.children ?? [])
      .filter((child) => typeof child.redirectTo === 'string')
      .map((child) => [child.path, child.redirectTo]);

    expect(moved).toEqual([
      // `''` n'est plus une adresse fixe : elle suit les droits
      // (`firstReglagesView`, éprouvée dans exploitation-entry-access).
      ['catalogue', '/catalogue-publie'],
      ['tarification', '/promotions'],
      ['tarification/frise', '/promotions/frise'],
      ['tarification/simulateur', '/promotions/simulateur'],
      ['retraits-livraisons', '/reglages/sites'],
      ['surtaxe-de-retard', '/reglages/commandes/heure-limite?onglet=rattrapage'],
      ['commandes/surtaxe-de-retard', '/reglages/commandes/heure-limite?onglet=rattrapage'],
      // Les deux derniers écrans, partis le 2026-10-10.
      ['facturation', '/documentation/facturation'],
      // L'entrée de la section Réglages › Commandes : « Qui commande ».
      ['commandes', '/reglages/commandes/qui-commande'],
      // L'ouverture est un onglet de « Qui commande ».
      ['commandes/ouverture', '/reglages/commandes/qui-commande?onglet=ouverture'],
      // Le jour même s'y règle : l'ancienne adresse y mène.
      ['commandes/jour-meme', '/reglages/commandes/qui-commande?onglet=livraison'],
      // Réglages › Production (2026-10-13) : l'entrée de la section.
      ['production', '/reglages/production/fournil'],
      // Les adresses d'avant les onglets du Plan de production.
      ['production/postes', 'production/plan/postes'],
      ['production/simulation', 'production/plan/simulation'],
      // Réglages › Comptoir : l'entrée de la section, le suivi du stock.
      ['comptoir', '/reglages/comptoir/suivi-du-stock'],
      // Revenus en Réglages › Commercial le 2026-10-13 : l'entrée de la section.
      ['commercial', '/reglages/commercial/disponibilite'],
    ]);
  });

  it('renvoie l’ancienne adresse du catalogue vers « Catalogue publié », en Gestion Boutique', () => {
    // Partie le 2026-10-15 (H9) : un favori. Absolue, elle s'applique avant
    // tout mur.
    const b2b = routes.find((route) => route.path === 'b2b');
    const children = b2b?.children ?? [];
    expect(children.find((child) => child.path === 'catalogue')?.redirectTo).toBe(
      '/catalogue-publie',
    );
    expect(children.find((child) => child.path === '')?.redirectTo).toBe('/commercial/demandes');
  });

  it('renvoie l’ancienne page Postes du Prod manager vers les Réglages', () => {
    // Partie aux Réglages le 2026-11-17 (Hugo) ; `?filtre=` suit la redirection.
    const prodManager = routes.find((route) => route.path === 'prod-manager');
    const old = (prodManager?.children ?? []).find((child) => child.path === 'postes');
    expect(old?.redirectTo).toBe('/reglages/production/plan/postes');
    expect(old?.loadComponent).toBeUndefined();
  });

  it('renvoie l’ancienne adresse des règles comptables vers les produits', () => {
    // Page retirée le 2026-10-27 (lot R3 : plus rien à régler) — un favori ne
    // tombe pas en page blanche.
    const pim = routes.find((route) => route.path === 'pim');
    const legacy = (pim?.children ?? []).find((child) => child.path === 'regles-comptables');
    expect(legacy?.redirectTo).toBe('/pim/produits');
    expect(legacy?.loadComponent).toBeUndefined();
  });

  it('renvoie l’ancienne boîte des demandes clients vers le Commercial', () => {
    // Partie le 2026-10-17 (Hugo) : favoris, notifications et courriels déjà
    // partis. Absolue, elle s'applique avant tout mur.
    const children = routes.find((route) => route.path === 'b2b')?.children ?? [];
    expect(children.find((child) => child.path === 'demandes')?.redirectTo).toBe(
      '/commercial/demandes',
    );
    expect(children.find((child) => child.path === 'contact/messages')?.redirectTo).toBe(
      '/commercial/demandes',
    );
  });

  it('ouvre un espace d’e-mails sur son onglet Templates, et garde la charte modifiée', () => {
    // Plan-editeur-par-blocs.md, § 25 (2026-11-07) : trois onglets, trois routes.
    const root = routes.find((route) => route.path === 'emails/espaces/:space');
    expect(root?.redirectTo).toBe('/emails/espaces/:space/templates');
    expect(root?.pathMatch).toBe('full');
    const charter = routes.find((route) => route.path === 'emails/espaces/:space/charte');
    expect(charter?.canDeactivate).toHaveLength(1);
  });

  it('renvoie l’ancienne adresse des textes des e-mails vers l’éditeur', () => {
    // Plan-editeur-par-blocs.md, § 21 (2026-11-07) : l'éditeur fait tout ce
    // que l'écran des textes faisait.
    const old = routes.find((route) => route.path === 'textes-emails');
    expect(old?.redirectTo).toBe('/emails');
    expect(old?.loadComponent).toBeUndefined();
  });

  it('renvoie l’ancienne adresse du pied de page vers la section Communication', () => {
    // Parti le 2026-10-15 (Hugo) : un favori. Absolue, elle s'applique avant le
    // mur de l'espace.
    const b2b = routes.find((route) => route.path === 'b2b');
    const contenu = b2b?.children?.find((child) => child.path === 'contenu');
    const footer = contenu?.children?.find((child) => child.path === 'app-footer');
    expect(footer?.redirectTo).toBe('/pied-de-page');
    expect(footer?.loadComponent).toBeUndefined();
    expect(contenu?.children?.find((child) => child.path === '')?.redirectTo).toBe('/pied-de-page');
  });

  it('renvoie les anciennes adresses du contact vers la section Communication', () => {
    // Parti le 2026-10-15 (Hugo) : absolues, sans quoi elles resteraient sous
    // le mur `b2b_settings` de l'espace, que le contact ne demande plus.
    const b2b = routes.find((route) => route.path === 'b2b');
    const children = b2b?.children ?? [];
    const contact = children.find((child) => child.path === 'contact');
    expect(contact?.redirectTo).toBe('/contact');
    expect(contact?.loadComponent).toBeUndefined();
    expect(children.find((child) => child.path === 'contact/carte')?.redirectTo).toBe('/contact');
  });

  it('renvoie l’ancienne adresse de la vitrine vers son écran hors de l’espace', () => {
    // Elle a quitté `b2b/contenu` pour `/vitrine` (plan vitrine, D7) : l'adresse
    // vit dans des favoris, et un rangement qui rend 404 se paie par celui qui
    // ne l'a pas fait. Absolue, sans quoi elle resterait sous le mur de l'espace.
    const b2b = routes.find((route) => route.path === 'b2b');
    const contenu = b2b?.children?.find((child) => child.path === 'contenu');
    const vitrine = contenu?.children?.find((child) => child.path === 'vitrine');
    expect(vitrine?.redirectTo).toBe('/vitrine');
  });

  it('renvoie l’ancienne adresse des CGV vers Réglages › Légal', () => {
    // Partie le 2026-10-15 (Hugo) : un favori. Absolue, elle s'applique avant
    // le mur de l'espace.
    const b2b = routes.find((route) => route.path === 'b2b');
    const contenu = b2b?.children?.find((child) => child.path === 'contenu');
    const cgv = contenu?.children?.find((child) => child.path === 'cgv');
    expect(cgv?.redirectTo).toBe('/reglages/legal/cgv');
  });

  it('renvoie chaque ancienne mention vers son segment français sous Réglages › Légal', () => {
    // Partie le 2026-10-15 (Hugo). La table est celle du vocabulaire : chaque
    // clé du contrat a une adresse, et l'ancienne y mène.
    const b2b = routes.find((route) => route.path === 'b2b');
    const contenu = b2b?.children?.find((child) => child.path === 'contenu');
    const mentions = contenu?.children?.find((child) => child.path === 'mentions/:mention');
    expect(mentions?.redirectTo).toBe(legacyLegalMentionRedirect);
    expect(mentions?.loadComponent).toBeUndefined();
    const moved = Object.keys(LEGAL_MENTION_SLUGS).map((mention) =>
      legacyLegalMentionRedirect({ params: { mention } }),
    );
    expect(moved).toEqual([
      '/reglages/legal/mentions-legales',
      '/reglages/legal/cgv',
      '/reglages/legal/confidentialite',
      '/reglages/legal/cookies',
      '/reglages/legal/accessibilite',
      '/reglages/legal/cgu',
    ]);
    // Une clé inventée garde son segment : l'écran dira « Mention inconnue ».
    expect(legacyLegalMentionRedirect({ params: { mention: 'inventee' } })).toBe(
      '/reglages/legal/inventee',
    );
  });

  it('renvoie les anciens réglages de livraison vers l’Exploitation', () => {
    // Partis des réglages de l'e-commerce pour Exploitation › Livraison
    // (2026-10-10). Absolue, sans quoi elle resterait sous le mur de l'espace.
    const b2b = routes.find((route) => route.path === 'b2b');
    const reglages = b2b?.children?.find((child) => child.path === 'reglages');
    const livraison = reglages?.children?.find((child) => child.path === 'livraison');
    // Puis en Réglages › Livraison (2026-10-13) : sans détour.
    expect(livraison?.redirectTo).toBe('/reglages/livraison/zones');
  });

  it('renvoie les anciennes adresses des motifs des demandes vers Réglages › Commercial', () => {
    // Déménagés le 2026-10-13 : absolues, sans quoi elles resteraient sous le
    // mur `b2b_settings` de l'espace.
    const b2b = routes.find((route) => route.path === 'b2b');
    const reglages = b2b?.children?.find((child) => child.path === 'reglages');
    const motifs = reglages?.children?.find((child) => child.path === 'motifs-des-demandes');
    const formulaire = b2b?.children?.find((child) => child.path === 'contact/formulaire');
    expect(motifs?.redirectTo).toBe('/reglages/commercial/motifs-des-demandes');
    expect(motifs?.loadComponent).toBeUndefined();
    expect(formulaire?.redirectTo).toBe('/reglages/commercial/motifs-des-demandes');
  });

  it('renvoie les anciens réglages du Commercial vers Réglages › Commercial, sans détour', () => {
    // Partis le 2026-10-13 (Hugo). Absolues : sous `commercial`, elles
    // resteraient derrière le mur `b2b_companies` de l'espace.
    const commercial = routes.find((route) => route.path === 'commercial');
    const moved = (commercial?.children ?? [])
      .filter((child) => child.path?.startsWith('reglages') === true)
      .map((child) => [child.path, child.redirectTo]);
    expect(moved).toEqual([
      ['reglages', '/reglages/commercial/disponibilite'],
      ['reglages/disponibilite', '/reglages/commercial/disponibilite'],
      ['reglages/marches', '/reglages/commercial/marches'],
      ['reglages/alertes', '/reglages/commercial/alertes'],
      ['reglages/motifs-des-demandes', '/reglages/commercial/motifs-des-demandes'],
    ]);
  });

  it('ouvre Réglages › Commercial sans avaler ses propres vues', () => {
    // En préfixe, `commercial` capturerait `commercial/marches` et
    // redirigerait en boucle vers la disponibilité.
    const reglages = routes.find((route) => route.path === 'reglages');
    const entry = reglages?.children?.find((child) => child.path === 'commercial');
    expect(entry?.pathMatch).toBe('full');
  });

  it('renvoie les anciens réglages de l’e-commerce vers Réglages › Commandes', () => {
    // Déménagés le 2026-10-13 (plan-reglages-commandes.md, O1b) : absolues,
    // sans quoi elles resteraient sous le mur `b2b_settings` de l'espace.
    const b2b = routes.find((route) => route.path === 'b2b');
    const reglages = b2b?.children?.find((child) => child.path === 'reglages');
    const moved = Object.fromEntries(
      (reglages?.children ?? [])
        .filter((child) => typeof child.redirectTo === 'string')
        .map((child) => [child.path, child.redirectTo]),
    );
    expect(moved).toMatchObject({
      '': '/reglages/commandes/heure-limite',
      'ouverture-boutique': '/reglages/commandes/qui-commande?onglet=ouverture',
      'heures-limites': '/reglages/commandes/heure-limite',
      commandes: '/reglages/commandes/annulation',
    });
    expect((reglages?.children ?? []).some((child) => child.loadComponent !== undefined)).toBe(
      false,
    );
  });

  it('renvoie les anciens points de retrait vers Réglages › Sites, même identifiant', () => {
    // Le point EST le site (plan des sites, S1, 2026-10-13) : ses adresses
    // vivent dans des favoris et dans le journal. Absolues, sans quoi elles
    // resteraient sous le mur `b2b_settings` de l'espace.
    const b2b = routes.find((route) => route.path === 'b2b');
    const reglages = b2b?.children?.find((child) => child.path === 'reglages');
    const moved = (reglages?.children ?? [])
      .filter((child) => child.path?.startsWith('points-de-retrait') === true)
      .map((child) => [child.path, child.redirectTo]);
    expect(moved).toEqual([
      ['points-de-retrait', '/reglages/sites'],
      ['points-de-retrait/nouveau', '/reglages/sites/nouveau'],
      ['points-de-retrait/:id', '/reglages/sites/:id'],
    ]);
  });

  it('renvoie /production et le prévisionnel vers Prod manager', () => {
    // Le prévisionnel reste : la cloche du plan arrêté l'écrit (2026-11-01).
    const production = routes.find((route) => route.path === 'production');
    const moved = (production?.children ?? [])
      .filter((child) => typeof child.redirectTo === 'string')
      .map((child) => [child.path, child.redirectTo]);
    expect(moved).toEqual([
      ['', '/prod-manager'],
      ['previsionnel', '/prod-manager/previsionnel'],
    ]);
  });

  it('ne renvoie plus vers « Prélèvement du mois », retiré sans renvoi', () => {
    // Retiré le 2026-10-24 avec son ancienne adresse `lots-de-prelevement`
    // (Hugo : « tu dégages son ancienne adresse »). Les pages rangées ailleurs
    // le 2026-12-15, elles, gardent un renvoi.
    const comptabilite = routes.find((route) => route.path === 'comptabilite');
    const moved = (comptabilite?.children ?? [])
      .filter((child) => typeof child.redirectTo === 'string')
      .map((child) => [child.path, child.redirectTo]);
    expect(moved).toEqual([
      ['', 'procedure-de-prelevement'],
      ['tableau-de-bord', '/comptabilite/procedure-de-prelevement'],
      ['surtaxe-de-retard', '/reglages/commandes/heure-limite?onglet=rattrapage'],
      ['planche-des-documents', '/reglages/comptabilite/documents'],
    ]);
    const paths = (comptabilite?.children ?? []).map((child) => child.path);
    expect(paths).not.toContain('prelevement-du-mois');
    expect(paths).not.toContain('lots-de-prelevement');
  });

  it('ne fixe plus l’origine de la saisie dans la route : le point du comptoir la dit', () => {
    const page = routes.find((route) => route.path === 'nouvelle-commande');
    const entry = page?.children?.find((child) => child.path === ':id');
    expect(entry?.data?.['origin']).toBeUndefined();
  });

  it('renvoie l’ancienne adresse de la fiche vers la saisie unique', () => {
    const old = routes.find((route) => route.path === 'comptes-clients/:id/nouvelle-commande');
    expect(old?.redirectTo).toBeTypeOf('function');
    expect(old?.loadComponent).toBeUndefined();
  });

  it('monte la Supervision au premier niveau, sous son seul droit', () => {
    // Pas sous `b2b_orders:read` : c'est le point — elle se donne à qui supervise
    // sans ouvrir les commandes (architecture-supervision-du-jour.md, Front).
    const supervision = routes.find((route) => route.path === 'supervision');

    expect(supervision && declaredPermission(supervision)).toEqual(['b2b_supervision:read']);
  });

  it('ouvre Prod manager sur le premier onglet permis', () => {
    const prodManager = routes.find((route) => route.path === 'prod-manager');
    const root = prodManager?.children?.find((child) => child.path === '');
    expect(root?.redirectTo).toBe(prodManagerLanding);
  });

  it('ouvre Tour manager sur les tournées', () => {
    const tourManager = routes.find((route) => route.path === 'tour-manager');
    const redirectOf = (path: string): unknown =>
      tourManager?.children?.find((child) => child.path === path)?.redirectTo;
    expect(redirectOf('')).toBe(toRoundsTab);
  });

  it('ouvre le comptoir sur le premier onglet permis', () => {
    // Plus une redirection fixe vers le retrait (2026-10-12) : le poste qui ne
    // tient que la commande pro était renvoyé hors du comptoir par le garde.
    const comptoir = routes.find((route) => route.path === 'comptoir');
    const root = comptoir?.children?.find((child) => child.path === '');
    expect(root?.redirectTo).toBe(comptoirLanding);
  });

  it('ne laisse hériter que les écrans dont le parent est gardé', () => {
    const guarded = new Set(
      screens()
        .filter(({ route }) => declaredPermission(route) !== null)
        .map(({ path }) => path),
    );
    const orphans = Object.entries(SCREENS)
      .filter(([, permission]) => permission === null)
      .map(([path]) => path)
      .filter((path) => !ancestorsOf(path).some((ancestor) => guarded.has(ancestor)));

    expect(orphans).toEqual([]);
  });
});

/** Les chemins parents de celui-ci, du plus proche au plus lointain. */
function ancestorsOf(path: string): string[] {
  const segments = path.split('/');
  return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join('/'));
}

describe('l’ancienne adresse de « À pointer »', () => {
  it.each([
    ['/commandes/a-clore', '/commandes/a-pointer'],
    [
      '/commandes/a-clore?volet=restaurants&q=port',
      '/commandes/a-pointer?volet=restaurants&q=port',
    ],
  ])('%s mène à %s, filtres compris', async (from, to) => {
    const legacy = routes.filter((route) => route.path === 'commandes/a-clore');
    TestBed.configureTestingModule({
      providers: [provideRouter([...legacy, { path: '**', children: [] }])],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl(from);
    expect(router.url).toBe(to);
  });
});
