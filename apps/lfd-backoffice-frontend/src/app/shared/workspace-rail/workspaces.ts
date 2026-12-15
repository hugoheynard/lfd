import { Injectable, computed, inject, type Signal } from '@angular/core';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { legalMentionOrder } from '@lfd/contracts/content-values';
import type { FoldIconName } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { CustomerRequestsInbox } from '../../b2b/demandes/customer-requests-inbox.store';
import { legalMentionLink, legalMentionMenuLabel } from '../../reglages/legal-mention-slugs';
import { BRAND_PINK_TINT } from '../menu-tints';
import { ResupplySwitchStore } from '../resupply-switch/resupply-switch.store';
import type { WorkspaceRail, WorkspaceRailItem } from './workspace-rail.store';

/** Une vue d'espace de travail, et le droit qui l'ouvre s'il lui est propre. */
export interface WorkspaceView extends WorkspaceRailItem {
  /**
   * Le droit — ou les droits, TOUS exigés — qui ouvrent la vue. Une liste pour
   * la commande pro du comptoir, gardée par deux permissions : le rail doit
   * dire exactement ce que la route laissera passer.
   */
  readonly needs?: StaffPermission | readonly StaffPermission[];
  /**
   * Des droits dont UN SEUL suffit — le pendant d'`anyPermissionGuard`, pour
   * une vue que plusieurs métiers lisent chacun par son bloc (« Qui
   * commande »). Exigé en plus de `needs` quand les deux sont posés.
   */
  readonly needsAny?: readonly [StaffPermission, ...StaffPermission[]];
  /**
   * La source du compte affiché sur l'entrée, par son nom. Un nom et non une
   * fonction : la table reste une donnée, et le catalogue, qui a l'injection,
   * relie le nom au store qui compte.
   */
  readonly counter?: WorkspaceCounter;
  /**
   * La vue n'existe que réassort allumé (Réglages › Production › Fournil) :
   * éteint, son onglet et sa tuile disparaissent, et son garde renvoie à
   * l'atterrissage de l'espace.
   */
  readonly requiresResupply?: true;
}

/** Les comptes qu'une entrée de menu peut porter. */
export type WorkspaceCounter = 'requests-pending';

/**
 * Les vues du Commercial portent en plus ce que sa page doit DIRE : son titre
 * et son intro suivent la vue affichée. Une seule table, donc, plutôt qu'une
 * pour la navigation et une pour l'en-tête — c'est ce qui rend impossible qu'un
 * titre et son entrée de rail divergent.
 */
export interface CommercialView extends WorkspaceView {
  /**
   * Le préfixe d'URL qui désigne cette vue, quand il est plus large que le lien.
   * Il pilote l'EN-TÊTE, pas l'état actif : `routerLinkActive` compare au lien
   * et n'offre aucune dérogation, ni dans le rail ni dans le lanceur.
   */
  readonly match?: string;
  readonly description: string;
}

/** Un espace de travail : un contexte borné, et les vues qu'il contient. */
export interface Workspace {
  readonly key: string;
  readonly title: string;
  readonly icon: FoldIconName;
  readonly views: readonly WorkspaceView[];
}

/**
 * Les vues du **Commercial**. Chemins ABSOLUS : ces tables alimentent le rail
 * de la coquille ET le lanceur mobile, tous deux rendus par la racine.
 */
/** Le tableau de bord du Commercial, en dernier dans la liste. `/commercial`
 *  mène aux comptes clients (Hugo, 2026-12-01). */
export const COMMERCIAL_COCKPIT: CommercialView = {
  key: 'cockpit',
  label: 'Tableau de bord',
  link: '/commercial/cockpit',
  icon: 'dashboard',
  description: 'La journée, ceux qui attendent, et les coups à jouer.',
};

export const COMMERCIAL_VIEWS: readonly CommercialView[] = [
  {
    // En tête : c'est la destination la plus ouverte de l'app.
    key: 'comptes-clients',
    label: 'Comptes clients',
    link: '/commercial/comptes-clients',
    icon: 'customer-account',
    description: 'Le parc, ceux qui commandent et ceux qui dorment.',
  },
  {
    // À côté des comptes dont elle est une coupe : la même liste, lue par
    // la seule question de l'accès du détenteur.
    key: 'acces-clients',
    label: 'Accès clients',
    link: '/commercial/acces-clients',
    icon: 'shield',
    needs: 'b2b_companies:read',
    description:
      "Sur tous les comptes, qui a un détenteur et qui s'est déjà connecté. On relance d'ici l'e-mail d'accès d'un invité.",
  },
  {
    // Les comptes pro ouverts au comptoir, à convertir (`plan-comptes-du-comptoir.md`, § 4).
    key: 'comptes-du-comptoir',
    label: 'Comptes du comptoir',
    link: '/commercial/comptes-du-comptoir',
    icon: 'store',
    needs: 'b2b_companies:read',
    description:
      'Les comptes pro ouverts au comptoir : ce qu’ils doivent, ce qui manque, et leur conversion.',
  },
  {
    key: 'synthese-du-jour',
    label: 'Synthèse du jour',
    link: '/commercial/synthese-du-jour',
    icon: 'list',
    needs: 'b2b_orders:read',
    description: 'Les commandes du lendemain par point de retrait, livraison et clientèle.',
  },
  {
    key: 'suivi',
    label: 'Suivi commercial',
    link: '/commercial/suivi',
    icon: 'stats',
    needs: 'b2b_sales_oversight:read',
    description:
      'Chaque fiche ouverte et son niveau de travail : ce qui a été fait, et ce qui manque encore.',
  },
  {
    key: 'prospects',
    label: 'Prospects',
    link: '/commercial/prospects',
    icon: 'team',
    description:
      'Les établissements démarchés qui ne sont pas encore clients, de la première prise de contact à la négociation.',
  },
  {
    key: 'calendrier',
    label: 'Calendrier',
    link: '/commercial/calendrier',
    icon: 'calendar',
    description: 'Les rendez-vous posés — cliquez-en un pour ouvrir son dossier.',
  },
  {
    // Venue de `/b2b/demandes` le 2026-10-17 (Hugo) : répondre aux clients est
    // le travail du commercial. Le droit de la route, et le compte « à
    // traiter » sur l'entrée.
    key: 'demandes',
    label: 'Demandes clients',
    link: '/commercial/demandes',
    icon: 'inbox',
    needs: 'b2b_contact:read',
    counter: 'requests-pending',
    description:
      "Les messages « Nous écrire » et les problèmes de commande signalés depuis la boutique. Chaque demande est aussi partie par e-mail à l'adresse de son motif ; « Marquer traité » dit à l'équipe que quelqu'un a répondu.",
  },
  {
    key: 'tarification',
    label: 'Tarification',
    // Le lien mène à la première des deux listes ; l'en-tête reste sur la vue,
    // parce que `match` couvre les deux.
    link: '/commercial/tarification/mercuriales-templates',
    match: '/commercial/tarification',
    icon: 'tag',
    description:
      "Les grilles de prix qu'on prépare une fois : un prix fixe, ou des paliers. On les repose chez autant de clients qu'on veut.",
  },
  // Le tableau de bord ferme la liste (Hugo, 2026-12-01).
  COMMERCIAL_COCKPIT,
  // RÉGLAGES : partis en Réglages › Commercial le 2026-10-13 (Hugo), dans la
  // table des Réglages (EXPLOITATION_VIEWS).
];

/**
 * Les vues de la **Production**.
 *
 * Deux vues, et ce sont deux QUESTIONS, pas deux niveaux de détail : le
 * prévisionnel dit **quand ça tombe**, la fournée du jour dit ce qu'on sort du
 * four maintenant. Aucune ne se déduit de l'autre lue autrement : la fournée
 * arbitre entre un plan arrêté et une demande qui bouge.
 *
 * ⚠️ **Ce commentaire disait « trois vues » jusqu'au 2026-10-04.** Le colisage
 * en est sorti : c'est un poste à part, avec son entrée de premier niveau
 * (`/colisage`, `documentation/colisage/colisage.md`, P0). Ses
 * données restent au fournil ; son geste n'est pas une vue de la production.
 *
 * ⚠️ **Ce commentaire disait « deux vues » jusqu'au 2026-09-13**, et il était
 * juste quand il a été écrit. La fournée et le colisage ont pour clés le RAYON
 * et la COMMANDE : les ranger l'une sous l'autre aurait enseigné qu'elles sont
 * deux distances d'un même écran, ce qu'elles ne sont pas.
 *
 * ⚠️ **Le prévisionnel est passé DEVANT le 2026-09-13**, et ce commentaire
 * disait l'inverse — « en premier : c'est la vue qu'on ouvre à la clôture, et
 * celle dont on imprime le dossier ». L'ordre suit désormais le rythme : on
 * regarde la semaine avant de lancer la journée, et la fournée du jour se
 * prend dans le fournil, sur un téléphone, pas depuis le rail.
 *
 * ⚠️ **La fournée du jour en est sortie le 2026-10-06** : c'est le poste
 * **Fournil** (`/fournil`), entrée de premier niveau comme le Colisage.
 * `/production` ouvre Prod manager.
 * Les paragraphes ci-dessus parlent d'elle au passé de ce jour.
 *
 * Chaque vue porte son `needs` depuis le 2026-10-01 (`documentation/livraisons/droits/plan-droits-par-geste.md`,
 * DG-D1) : le prévisionnel est le plan du soir, la fournée la fiche d'atelier. La coquille n'est plus gardée — comme la Livraison —,
 * parce qu'un garde commun fermerait une vue à qui ne tient que l'autre.
 */
export const PRODUCTION_VIEWS: readonly WorkspaceView[] = [
  // Le prévisionnel en est sorti le 2026-10-10 (Hugo) : c'est « Prod manager »,
  // entrée de premier niveau au-dessus du Fournil (`/prod-manager`).
  {
    // Lot A1 du plan d'arrêt (2026-10-06) : l'arrêt du plan et les jours fermés.
    // Sous `/reglages/` depuis le 2026-10-13 (Hugo). Une seule vue : la page n'a pas d'onglets, ses deux cartes
    // partagent une lecture.
    key: 'reglages',
    label: 'Fournil',
    link: '/reglages/production/fournil',
    icon: 'sliders',
    needs: 'production_settings:read',
  },
  {
    // Les raccourcis du fournil (plan `fournil/la-fiche-d-atelier.md`,
    // S1, 2026-10-28) : compter en plaques sur la fiche d'atelier.
    key: 'reglages-raccourcis',
    label: 'Raccourcis du fournil',
    link: '/reglages/production/raccourcis',
    icon: 'grid',
    needs: 'production_settings:read',
  },
  {
    // Les postes du fournil (`documentation/fournil/les-postes-du-fournil.md`,
    // § 3.8) : un réglage du fournil (Hugo, 2026-11-17), sous leur droit à part.
    key: 'reglages-postes',
    label: 'Postes du fournil',
    link: '/reglages/production/postes',
    icon: 'sliders',
    needs: 'production_workstations:read',
  },
  {
    // Simuler le dossier de prod (`documentation/fournil/les-postes-du-fournil.md`,
    // § 3.11) : une page à part plutôt qu'une simulation par option (Hugo,
    // 2026-11-17), sous le droit des postes comme sa route.
    key: 'reglages-simulation',
    label: 'Simuler le dossier de prod',
    link: '/reglages/production/simulation',
    icon: 'play',
    needs: 'production_workstations:read',
  },
  {
    // Le niveau de suivi du fournil et de ses postes
    // (`documentation/fournil/les-niveaux-de-suivi.md`).
    key: 'reglages-tracking-levels',
    label: 'Niveau de suivi',
    link: '/reglages/niveau-de-suivi',
    icon: 'sliders',
    needs: 'production_settings:read',
  },
  {
    // Aperçu de démonstration des trois niveaux de suivi, sur une fausse
    // journée (`documentation/fournil/les-niveaux-de-suivi.md` ; décidé par
    // Hugo le 2026-11-17) : rien n'est enregistré.
    key: 'reglages-tracking-levels-preview',
    label: 'Niveaux de suivi (aperçu)',
    link: '/reglages/niveau-de-suivi/apercu',
    icon: 'eye',
    needs: 'production_settings:read',
  },
];

/**
 * Les vues de la **Livraison** — l'exploitation : ce qui part, avec quoi, et
 * d'où (`documentation/livraisons/tournees/plan-preparation-de-tournee.md`, lot 2).
 *
 * Chaque vue porte son droit, et c'est ici obligatoire, pas une précaution :
 * la coquille n'est pas gardée, parce que la feuille de route, les tournées, le
 * chargement et les réglages relèvent de quatre murs (`delivery_run_sheet`,
 * `delivery_rounds`, `delivery_loading`, `delivery_settings`) — le support lit
 * la première sans voir les autres.
 */
export const LIVRAISON_VIEWS: readonly WorkspaceView[] = [
  // Les RÉGLAGES de la livraison (véhicules, bacs, contenances, point de
  // départ, zones) vivent sous `/reglages/livraison/` depuis le 2026-10-13
  // (Hugo) ; les écrans du jour gardent `/livraison/`. Les anciennes adresses
  // redirigent.
  // « Organisation de tournées » en est sortie le 2026-10-10 (Hugo) : c'est
  // « Tour manager », au premier niveau sous Prod manager (`/tour-manager`).
  // La « Feuille de route » a été retirée le 2026-10-26 (Hugo) : le dossier du
  // jour de Tour manager la remplace.
  {
    // Les arrêts restés ouverts des tournées (AP-D7).
    key: 'non-remis',
    label: 'Non remis',
    link: '/livraison/non-remis',
    icon: 'package-return',
    needs: 'delivery_rounds:read',
  },
  {
    // Qui DÉCIDE à la porte y répond (a-la-porte.md, B3) : son droit
    // (`delivery_decisions`, sorti de `b2b_companies` le 2026-10-02), pas
    // celui des tournées.
    key: 'a-decider',
    label: 'À décider',
    link: '/livraison/a-decider',
    icon: 'help',
    // La lecture suit, l'écriture répond (2026-10-07, audit Q5).
    needs: 'delivery_decisions:read',
  },
  {
    // Tiré des positions des livreurs (gps-y-aller-et-position.md, §6) :
    // l'écriture des tournées, comme la route — `delivery_rounds:read` ne le voit pas.
    key: 'carnet-a-corriger',
    label: 'Carnet à corriger',
    link: '/livraison/carnet-a-corriger',
    icon: 'map-pin',
    needs: 'delivery_rounds:write',
  },
  {
    key: 'simulateur',
    label: 'Simulateur',
    link: '/livraison/simulateur',
    icon: 'play',
    needs: 'delivery_rounds:read',
  },
  {
    key: 'assistant-achat',
    label: 'Assistant d’achat',
    link: '/livraison/assistant-achat',
    icon: 'shopping-cart',
    needs: 'delivery_rounds:read',
  },
  // « Chargement » (`/livraison/chargement`) n'est plus au menu (Hugo,
  // 2026-10-06) : la route et l'écran restent servis — liens profonds, QR
  // d'un bac, et le livreur charge depuis « Ma tournée » (Coursier).
  {
    key: 'vehicules',
    label: 'Véhicules',
    link: '/reglages/livraison/vehicules',
    icon: 'truck',
    needs: 'delivery_settings:read',
  },
  {
    key: 'bacs',
    label: 'Bacs',
    link: '/reglages/livraison/bacs',
    icon: 'archive',
    needs: 'delivery_settings:read',
  },
  {
    key: 'contenances',
    label: 'Contenances',
    link: '/reglages/livraison/contenances',
    icon: 'grid',
    needs: 'delivery_settings:read',
  },
  {
    key: 'depart',
    label: 'Point de départ',
    link: '/reglages/livraison/depart',
    icon: 'map-pin',
    needs: 'delivery_settings:read',
  },
  {
    // Venue des réglages de l'e-commerce (Hugo, 2026-10-10) : à qui on livre,
    // avec quelles marges, à quel prix. `needs` exige TOUS ses droits, et la
    // route en veut un seul : le rail la montre à qui tient la disponibilité,
    // le droit qui ouvre la page entière (les zones se lisent en public).
    key: 'zones',
    label: 'Zones de livraison',
    link: '/reglages/livraison/zones',
    icon: 'truck',
    needs: 'delivery_availability:read',
  },
];

/** Range une table de vues sous un titre de section du rail. */
function underSection(section: string, views: readonly WorkspaceView[]): WorkspaceView[] {
  return views.map((view) => ({ ...view, section }));
}

/**
 * Les vues de l'**Exploitation** (décision Hugo, 2026-10-06) : la Production
 * et la Livraison n'ont plus chacune leur entrée au menu principal — elles sont
 * deux SECTIONS d'un même espace. Les adresses ne bougent pas
 * (`/production/…`, `/livraison/…`) : seul le menu change. La Supervision en
 * est ressortie le même jour : elle a retrouvé son entrée au premier niveau.
 *
 * Les deux tables restent séparées et gardent chacune leurs droits : une
 * section dont aucune vue n'est ouverte disparaît d'elle-même, puisque
 * `groupRailItems` ne fabrique un groupe qu'à partir d'une vue présente.
 */
export const EXPLOITATION_VIEWS: readonly WorkspaceView[] = [
  // L'ORDRE DES SECTIONS (Hugo, 2026-10-13) : Commandes, Production,
  // Livraison, Colisage (2026-10-25), Comptoir (2026-11-19), Commercial,
  // Sites, Comptabilité (2026-12-07, à confirmer par Hugo) — puis Légal
  // (2026-10-15). `/reglages` mène à la première vue ouverte dans cet ordre
  // (`firstReglagesView`).
  // RÉGLAGES › COMMANDES (plan-reglages-commandes.md, lot O1b, 2026-10-13) —
  // venues de la section « Réglages » de l'E-commerce, chacune sous son droit.
  // Dans l'ordre de la vie d'une commande : peut-on commander, jusqu'à quand,
  // peut-on revenir dessus (Q7).
  {
    // « Qui commande, et comment » (`qui-commande.md`, § 2) :
    // la première vue de la section, lisible avec l'un des droits des blocs
    // qu'elle montre — comme sa route.
    key: 'commandes-qui-commande',
    label: 'Qui commande',
    link: '/reglages/commandes/qui-commande',
    icon: 'team',
    section: 'Commandes',
    needsAny: [
      'lfc_order_opening:read',
      'lfc_order_settings:read',
      'delivery_availability:read',
      'lfc_site_settings:read',
    ],
  },
  {
    key: 'commandes-ouverture',
    label: 'Ouverture du e-commerce',
    link: '/reglages/commandes/ouverture',
    icon: 'store',
    section: 'Commandes',
    needs: 'lfc_order_opening:read',
  },
  {
    key: 'commandes-heure-limite',
    label: 'Heure limite de commande',
    link: '/reglages/commandes/heure-limite',
    icon: 'clock',
    section: 'Commandes',
    needs: 'lfc_order_settings:read',
  },
  {
    // Où le contrôle qualité se rend (Hugo, 2026-10-26, `le-controle-qualite.md` D10).
    key: 'commandes-controle-qualite',
    label: 'Contrôle qualité',
    link: '/reglages/commandes/controle-qualite',
    icon: 'shield',
    section: 'Commandes',
    needs: 'lfc_order_settings:read',
  },
  {
    key: 'commandes-annulation',
    label: 'Annulation de commande',
    link: '/reglages/commandes/annulation',
    icon: 'shopping-cart',
    section: 'Commandes',
    needs: 'lfc_order_settings:read',
  },
  ...underSection('Production', PRODUCTION_VIEWS),
  ...underSection('Livraison', LIVRAISON_VIEWS),
  // RÉGLAGES › COLISAGE (Hugo, 2026-10-25) — ce que le poste permet. Sous
  // `delivery_settings:read`, le droit des bacs : après la Livraison, dont il
  // règle l'usage des bacs. Une table pour le rail ET le lanceur mobile.
  {
    key: 'reglages-colisage',
    label: 'Colisage',
    link: '/reglages/colisage',
    icon: 'package',
    section: 'Colisage',
    needs: 'delivery_settings:read',
  },
  // RÉGLAGES › COMPTOIR (Hugo, 2026-11-19) — une section après le Colisage ;
  // sa vue « Suivi du stock » règle l'état du stock par point. Une table pour
  // le rail ET le lanceur mobile.
  {
    key: 'reglages-comptoir-suivi-du-stock',
    label: 'Suivi du stock',
    link: '/reglages/comptoir/suivi-du-stock',
    icon: 'package-check',
    section: 'Comptoir',
    needs: 'lfc_order_settings:read',
  },
  // « Réglages commerciaux » est partie dans l'espace Commercial le
  // 2026-10-13 (Hugo), puis revenue le même jour en section « Commercial »
  // (plus bas).
  // RÉGLAGES › COMMERCIAL (Hugo, 2026-10-13) — venus de la section « Réglages »
  // de l'espace Commercial, mêmes droits. Avant les Sites. Leurs
  // descriptions sont passées dans leurs pages : la coquille des Réglages ne
  // dessine pas d'en-tête.
  {
    key: 'reglages-disponibilite',
    label: 'Disponibilité',
    link: '/reglages/commercial/disponibilite',
    icon: 'clock',
    section: 'Commercial',
    needs: 'b2b_commercial_appointment:read',
  },
  {
    key: 'reglages-marches',
    label: 'Marchés',
    link: '/reglages/commercial/marches',
    icon: 'map-pin',
    section: 'Commercial',
    needs: 'b2b_growth:read',
  },
  {
    key: 'reglages-familles-d-activite',
    label: 'Familles d’activité',
    link: '/reglages/commercial/familles-d-activite',
    icon: 'briefcase',
    section: 'Commercial',
    needs: 'b2b_growth:read',
  },
  {
    key: 'reglages-alertes',
    label: 'Alertes',
    link: '/reglages/commercial/alertes',
    icon: 'bell',
    section: 'Commercial',
    needs: 'b2b_commercial_alert:read',
  },
  // Venus des réglages de l'e-commerce (Hugo, 2026-10-13) ; leur propre droit,
  // `b2b_request_reasons`, sorti de `b2b_contact` le même jour.
  {
    key: 'reglages-motifs-des-demandes',
    label: 'Motifs des demandes',
    link: '/reglages/commercial/motifs-des-demandes',
    icon: 'list',
    section: 'Commercial',
    needs: 'b2b_request_reasons:read',
  },
  // RÉGLAGES › SITES (plan des sites, lot S1, 2026-10-13) — l'ancien « Points
  // de retrait » de l'E-commerce, sous son propre droit. Une table pour le
  // rail ET le lanceur mobile : les deux arbres le reçoivent ensemble.
  {
    key: 'sites',
    label: 'Sites',
    link: '/reglages/sites',
    icon: 'map-pin',
    section: 'Sites',
    needs: 'lfc_site_settings:read',
  },
  // RÉGLAGES › COMPTABILITÉ — l'émission automatique des factures, entité
  // par entité, sous `b2b_accounting:read` comme sa route d'API
  // (`documentation/comptabilite/facturation/facture-emise.md`). Une table
  // pour le rail ET le lanceur mobile.
  {
    key: 'reglages-facturation-automatique',
    label: 'Facturation automatique',
    link: '/reglages/comptabilite/facturation-automatique',
    icon: 'receipt',
    section: 'Comptabilité',
    needs: 'b2b_accounting:read',
  },
  // RÉGLAGES › LÉGAL (Hugo, 2026-10-15) — les cinq mentions légales, venues de
  // E-commerce › Contenu, sous LEUR droit, `lfc_legal:read` (plan
  // `legal/plan-cgv-par-audience.md`, C0). Une entrée chacune et non une page d'index : on
  // vient corriger une mention précise. DÉRIVÉES du vocabulaire — ordre et
  // mots viennent du contrat (sauf « CGV », libellé court du menu), l'adresse
  // de `LEGAL_MENTION_SLUGS`.
  ...legalMentionOrder.map((mention): WorkspaceView => ({
    key: `mention-${mention}`,
    label: legalMentionMenuLabel(mention),
    link: legalMentionLink(mention),
    icon: 'contracts',
    section: 'Légal',
    // La MÊME teinte que la Communication du menu principal (Hugo, 2026-10-15).
    sectionColor: BRAND_PINK_TINT,
    needs: 'lfc_legal:read',
  })),
];

/**
 * Les premiers segments d'adresse qui appartiennent à l'Exploitation — dérivés
 * de ses vues, pas recopiés : une section ajoutée allume l'entrée principale
 * sans qu'on y pense.
 */
const EXPLOITATION_ROOTS: ReadonlySet<string> = new Set(
  EXPLOITATION_VIEWS.map((view) => rootSegmentOf(view.link)),
);

function rootSegmentOf(url: string): string {
  return url.split(/[/?#]/).find((segment) => segment !== '') ?? '';
}

/**
 * L'adresse est-elle dans l'Exploitation ? C'est ce qui allume l'entrée du
 * menu principal : `routerLinkActive` ne compare qu'à UN lien, et l'espace en
 * couvre deux racines.
 */
export function isExploitationUrl(url: string): boolean {
  return EXPLOITATION_ROOTS.has(rootSegmentOf(url));
}

/**
 * Les vues du **Comptoir** — ce qui se passe quand un client est DEVANT nous.
 *
 * Ce sont des ONGLETS dans la page depuis le 2026-10-12 (Hugo), plus un rail
 * secondaire : le comptoir est une tablette, et le rail mangeait sa largeur.
 *
 * Deux vues : rendre une commande déjà faite, et regarnir la boutique. Prendre
 * une commande n'est pas une vue mais un geste (Hugo, 2026-11-21) : le bouton
 * « Nouvelle commande » de la bande ouvre la page à part `/nouvelle-commande`,
 * la même que depuis la liste des commandes.
 *
 * Chaque vue porte son `needs` (`documentation/livraisons/droits/plan-droits-par-geste.md`) :
 * le retrait et le réassort demandent `handover_counter:read`. Sans lui, un
 * poste verrait l'entrée, pour un refus du garde.
 */
export const COMPTOIR_VIEWS: readonly WorkspaceView[] = [
  // Le retrait, puis le réassort. L'ordre pilote les ONGLETS du comptoir (dans
  // sa bande de tête), les tuiles du lanceur mobile, et l'onglet qu'ouvre
  // l'entrée « Comptoir » (le premier permis).
  {
    key: 'retrait',
    label: 'Retrait commande',
    link: '/comptoir/retrait',
    icon: 'package-check',
    needs: 'handover_counter:read',
  },
  // Le droit du retrait, parce que c'est le même poste.
  {
    key: 'reassort',
    label: 'Réassort',
    link: '/comptoir/reassort',
    icon: 'croissant',
    needs: 'handover_counter:read',
    requiresResupply: true,
  },
  // La bibliothèque des modèles de réassort n'est plus un onglet (Hugo,
  // 2026-11-20) : elle s'ouvre depuis la page Réassort, sous son droit.
];

/**
 * Les vues du **PIM**, en trois sections.
 *
 * Elles ne sont pas décoratives : elles disent trois natures de travail qui
 * n'ont pas le même rythme. On édite des fiches tous les jours, on diffuse
 * quand on a décidé, on règle un taux trois fois par an — et la liste à plat de
 * dix entrées mettait « Taux de TVA » entre « Catégories » et « Révisions ».
 *
 * Le groupement suit l'ORDRE de déclaration : le rail ouvre un groupe à chaque
 * changement de section, et une section qui reviendrait plus bas rouvrirait un
 * second groupe au lieu de fusionner. Les entrées d'une même section doivent
 * donc rester contiguës ici.
 *
 * `needs` n'y figure que là où la vue ne se contente PAS de `catalog:read`, le
 * droit qui ouvre déjà l'espace : le référentiel fiscal et les règles
 * comptables, qui partagent sa ressource, et le journal fiscal, qui en exige
 * l'écriture. Répéter `catalog:read` sur
 * les huit autres serait une condition toujours vraie, donc jamais relue.
 */
export const PIM_VIEWS: readonly WorkspaceView[] = [
  // CATALOGUE — ce qu'on vend, et ce qu'on en a figé. Les révisions y sont
  // parce qu'une ancre photographie ce catalogue-là. La section « Diffusion »
  // et sa page « Intégrations » sont retirées le 2026-10-28 (Hugo) : la
  // réémission vit dans la vue d'ensemble.
  //
  // La synthèse ouvre la section : elle répond à « où on en est », les autres à
  // « lequel ».
  {
    key: 'overview',
    label: "Vue d'ensemble",
    link: '/pim/catalogue',
    icon: 'grid',
    section: 'Catalogue',
  },
  {
    key: 'produits',
    label: 'Produits',
    link: '/pim/produits',
    icon: 'product',
    section: 'Catalogue',
  },
  {
    key: 'categories',
    label: 'Catégories',
    link: '/pim/categories',
    icon: 'category',
    section: 'Catalogue',
  },
  // « Opérations » est partie en Gestion Boutique le 2026-10-13 (Hugo :
  // « une section Gestion Boutique dans laquelle on met opérations datées ») :
  // elle est au rail principal et au lanceur mobile, dans `app.html`, sous
  // « Opérations ». La route est `/operations` depuis le 2026-10-13 ; l'écran du
  // commerce l'a prise le 2026-10-16, sous `lfc_operations:read`.
  {
    key: 'revisions',
    label: 'Révisions',
    link: '/pim/revisions',
    icon: 'timeline',
    section: 'Catalogue',
  },

  // PARAMÉTRAGE PRODUIT — le vocabulaire dans lequel une FICHE se remplit :
  // ce qu'elle contient, ce qui la conditionne, ce qu'elle déclare. On y
  // revient en saisissant, ce qui le sépare du paramétrage général plus bas —
  // celui-là se règle trois fois par an.
  //
  // Le rail range par NATURE de ce qu'on y fait, pas par ordre d'arrivée.
  {
    key: 'ingredients',
    label: 'Ingrédients',
    link: '/pim/ingredients',
    icon: 'library',
    section: 'Paramétrage produit',
  },
  {
    key: 'appellations',
    label: 'Appellations',
    link: '/pim/appellations',
    icon: 'award',
    section: 'Paramétrage produit',
  },
  {
    key: 'allergenes',
    label: 'Allergènes',
    link: '/pim/allergenes',
    icon: 'alert',
    section: 'Paramétrage produit',
  },
  {
    key: 'conditionnements',
    label: 'Conditionnements',
    link: '/pim/conditionnements',
    icon: 'package',
    section: 'Paramétrage produit',
  },
  {
    key: 'options-de-commande',
    label: 'Options de commande',
    link: '/pim/options-de-commande',
    icon: 'sliders',
    section: 'Paramétrage produit',
  },

  // GÉNÉRAL — ce qu'on règle une fois et qui vaut pour tout le reste. En
  // DERNIER, à l'inverse de l'ordre où on y touche : on ouvre le référentiel
  // pour éditer des fiches tous les jours, et ceci trois fois par an.
  // « Jusqu'à quand on prend commande » est un sujet en soi, pas un sous-titre
  // sous les zones de livraison : un point de retrait n'est ni un lieu de
  // production ni un lieu de livraison, et le ranger là a enseigné le mauvais
  // modèle pendant des mois.
  {
    key: 'order-time-limits',
    label: 'Limites de commande',
    link: '/pim/limites-de-commande',
    icon: 'clock',
    section: 'Général',
  },
  {
    key: 'vat',
    label: 'Taux de TVA',
    link: '/pim/tva',
    icon: 'tax',
    needs: 'pim_tax:read',
    section: 'Général',
  },
  // Juste après ce dont il raconte l'histoire. `tax:write`, comme la route
  // serveur : un `tax:read` montrerait l'entrée au commercial, pour un 403.
  {
    key: 'tax-journal',
    label: 'Journal fiscal',
    link: '/pim/journal-fiscal',
    icon: 'timeline',
    needs: 'pim_tax:write',
    section: 'Général',
  },
  {
    key: 'contexts',
    label: 'Contextes de vente',
    link: '/pim/contextes',
    icon: 'places',
    section: 'Général',
  },
];

/**
 * Les vues de l'**Admin**. Chacune porte le droit qui l'ouvre : ranger deux
 * écrans sous un même titre ne leur donne pas le même mur. Montrée sans le
 * droit, l'entrée offrait une porte fermée à clé — on cliquait, la page
 * s'ouvrait, et chaque appel rendait 403.
 */
export const ADMIN_VIEWS: readonly WorkspaceView[] = [
  {
    key: 'acces-en-attente',
    label: 'Accès à remettre',
    link: '/admin/acces-en-attente',
    icon: 'shield',
    needs: 'b2b_companies:read',
  },
  {
    key: 'utilisateurs',
    label: 'Utilisateurs',
    link: '/admin/utilisateurs',
    icon: 'user',
    needs: 'staff_access:read',
  },
  {
    // Juste après « Utilisateurs », et sous le même droit : on vient de voir
    // qu'une personne porte un rôle, la question suivante est ce que ce rôle
    // ouvre. Les séparer ferait chercher.
    key: 'roles',
    label: 'Rôles',
    link: '/admin/roles',
    icon: 'shield',
    needs: 'staff_access:read',
  },
  {
    key: 'feature-access',
    label: 'Accès aux fonctionnalités',
    link: '/admin/feature-access',
    icon: 'sliders',
    needs: 'b2b_feature_access:read',
  },
  {
    key: 'journal',
    label: 'Journal',
    link: '/admin/journal',
    icon: 'timeline',
    needs: 'activity:read',
  },
  {
    // À qui part un avis de l'équipe : une question sur ses propres gens,
    // avant l'abonné externe.
    key: 'destinataires-des-avis',
    label: 'Destinataires des avis',
    link: '/admin/destinataires-des-avis',
    icon: 'mail',
    needs: 'staff_notice_audiences:read',
  },
  {
    // Venu de Gestion Boutique le 2026-10-19 (Hugo) : l'agence du site
    // vitrine est un tiers à qui l'on ouvre une porte — qui entre, et dans
    // quoi. En dernier : on règle ses propres gens avant un abonné externe.
    key: 'webhook-vitrine',
    label: 'Webhook vitrine',
    link: '/admin/webhook-vitrine',
    icon: 'globe',
    needs: 'lfd_webhooks:read',
  },
];

/**
 * Les droits qui ouvrent l'**Admin** : l'un quelconque de ceux de ses vues
 * (Hugo, 2026-10-19). Dérivés de `ADMIN_VIEWS`, jamais recopiés — l'entrée du
 * menu et le garde de `/admin` lisent cette liste, et une vue ajoutée à la
 * table ouvre l'espace à qui ne tient qu'elle.
 *
 * Une vue gardée par PLUSIEURS droits cumulés ne s'exprime pas en « l'un ou
 * l'autre » : la refuser ici plutôt que l'ouvrir à qui n'en tient qu'un.
 */
export function adminEntryPermissions(): readonly [StaffPermission, ...StaffPermission[]] {
  const rights = ADMIN_VIEWS.map((view) => view.needs);
  const single = rights.filter((needs): needs is StaffPermission => typeof needs === 'string');
  // Utilisateurs et Rôles partagent `staff_access` : le droit n'est dit qu'une fois.
  const [first, ...others] = [...new Set(single)];
  if (first === undefined || single.length !== rights.length) {
    throw new Error(
      "Chaque vue de l'Admin doit porter UN droit : l'entrée de l'espace s'ouvre sur l'un d'eux.",
    );
  }
  return [first, ...others];
}

/**
 * Les vues de la **Comptabilité**.
 *
 * Chaque vue porte son droit, même quand toutes partagent le même aujourd'hui :
 * le jour où les factures et les lots de prélèvement arrivent, ils ne relèveront
 * pas forcément du même mur — émettre une facture et déposer un lot à la banque ne sont pas
 * le même geste. Le déclarer maintenant coûte une ligne ; le rattraper après
 * coup demande de rouvrir chaque entrée.
 */
export const COMPTABILITE_VIEWS: readonly WorkspaceView[] = [
  {
    // En TÊTE : c'est la vue qu'on ouvre tous les jours, quand les entités
    // juridiques se règlent trois fois dans une vie.
    key: 'tableau-de-bord',
    label: 'Tableau de bord',
    link: '/comptabilite/tableau-de-bord',
    icon: 'dashboard',
    needs: 'b2b_accounting:read',
  },
  {
    key: 'blocages-prelevement',
    label: 'Blocages du prélèvement',
    link: '/comptabilite/blocages-prelevement',
    icon: 'lock',
    needs: 'b2b_accounting:read',
  },
  {
    // Les factures au virement échues sans virement reçu (V8) : on signale.
    key: 'virements-en-retard',
    label: 'Virements en retard',
    link: '/comptabilite/virements-en-retard',
    icon: 'receipt',
    needs: 'b2b_accounting:read',
  },
  {
    // Les bons vérifiés avant que la facture parte — son propre droit
    // (`le-pointage-et-les-rattrapages.md`). Les rattrapages, eux, vivent
    // dans Commandes (plan `plan-rattrapages-dans-commandes.md`).
    key: 'rattrapages',
    label: 'Pointage',
    link: '/comptabilite/pointage',
    icon: 'wrench',
    needs: 'b2b_accounting_adjustments:read',
  },
  {
    // Le fil d'une clôture, de ses factures à ses retours ; il a repris
    // « Prélèvement du mois », retiré le 2026-10-24 (plan
    // `plan-page-procedure-de-prelevement.md`, § 12).
    key: 'procedure-de-prelevement',
    label: 'Procédure de prélèvement',
    link: '/comptabilite/procedure-de-prelevement',
    icon: 'timeline',
    needs: 'b2b_accounting:read',
  },
  {
    // Son propre droit : `collection_test`, la ressource la plus dangereuse du
    // bloc (plan `plan-prelevement-d-essai.md`). Après le prélèvement réel.
    key: 'prelevement-d-essai',
    label: "Prélèvement d'essai",
    link: '/comptabilite/prelevement-d-essai',
    icon: 'receipt',
    needs: 'collection_test:read',
  },
  {
    // Les sociétés à nous, seules visées par l'essai — même droit (Q1).
    key: 'nos-etablissements',
    label: 'Nos établissements',
    link: '/comptabilite/nos-etablissements',
    icon: 'company',
    needs: 'collection_test:read',
  },
  // « Fidélité » est partie en Gestion Boutique le 2026-10-16 (Hugo), sous
  // son droit `lfc_loyalty` : elle est au rail principal et au lanceur mobile,
  // dans `app.html`.
  // « Limites de prix » est partie en Gestion Boutique le 2026-10-26 (décision
  // de Hugo), sous `lfc_price_limits` : rail principal et lanceur mobile, dans
  // `app.html`.

  {
    // Son propre droit aussi : la surtaxe de retard relève de `b2b_late_fee`,
    // sortie des Réglages le 2026-09-29 (Hugo).
    key: 'surtaxe-de-retard',
    label: 'Surtaxe de retard',
    link: '/comptabilite/surtaxe-de-retard',
    icon: 'clock',
    needs: 'b2b_late_fee:read',
  },
  {
    // Le simulateur : la facture d'un payeur, ses bons et leurs écarts (plan
    // `simulateur-dossier-de-facturation.md`).
    key: 'dossier-de-facturation',
    label: 'Dossier de facturation',
    link: '/comptabilite/dossier-de-facturation',
    icon: 'receipt',
    needs: 'b2b_accounting:read',
  },
  {
    // Les papiers rendus sur des données d'exemple, pour les regarder (plan
    // `planche-des-documents.md`) — rail ET lanceur mobile, qui lisent tous
    // deux cette table.
    key: 'planche-des-documents',
    label: 'Planche des documents',
    link: '/comptabilite/planche-des-documents',
    icon: 'eye',
    needs: 'b2b_accounting:read',
  },
];

/**
 * Les vues de l'**espace Finance** — la société : qui émet, ce qui est émis,
 * et comment on se fait régler. Mêmes droits que leurs routes
 * (`finance/finance.routes.ts`), donc que les routes d'API qu'elles lisent :
 * `company_finance` sur les routes que seule Finance lit, `b2b_accounting`
 * sur celles qu'elle partage avec La Folie Coffee.
 */
export const FINANCE_VIEWS: readonly WorkspaceView[] = [
  {
    // L'atterrissage de `/finance` : ce qui attend un geste, entité par entité.
    key: 'tableau-de-bord',
    label: 'Tableau de bord',
    link: '/finance/tableau-de-bord',
    icon: 'dashboard',
    needs: 'company_finance:read',
  },
  {
    key: 'entites-juridiques',
    label: 'Entités juridiques',
    link: '/finance/entites-juridiques',
    icon: 'company',
    needs: 'company_finance:read',
  },
  {
    // Les pièces émises d'un mois, toutes sociétés, et leur PDF. Ses routes
    // sont partagées avec La Folie Coffee : `b2b_accounting` seul.
    key: 'recap-des-factures',
    label: 'Récap des factures',
    link: '/finance/recap-des-factures',
    icon: 'receipt',
    needs: 'b2b_accounting:read',
  },
  {
    // Les factures saisies à la main, et leurs avoirs (plan `plan-facture-libre.md`).
    key: 'factures-libres',
    label: 'Factures libres',
    link: '/finance/factures-libres',
    icon: 'file-add',
    needs: 'manual_invoices:read',
  },
  {
    // Les devis libres : saisis comme une facture libre, facturés à leurs montants.
    key: 'devis',
    label: 'Devis',
    link: '/finance/devis',
    icon: 'file-add',
    needs: 'manual_invoices:read',
  },
  {
    // Ce qu'une ligne de facture libre pré-remplit ; nomme son activité.
    key: 'articles',
    label: 'Articles',
    link: '/finance/articles',
    icon: 'list',
    needs: ['manual_invoices:read', 'company_finance:read'],
  },
  {
    // Les comptes de produit par taux, en versions datées.
    key: 'activites',
    label: 'Activités',
    link: '/finance/activites',
    icon: 'folder',
    needs: 'company_finance:read',
  },
  {
    // Le code de chaque client facturé, pour le cabinet : validé une fois, figé.
    key: 'codes-comptables',
    label: 'Codes comptables',
    link: '/finance/codes-comptables',
    icon: 'receipt',
    needs: 'company_finance:read',
  },
  {
    // Les factures d'organismes publics à déposer sur Chorus Pro, à la main.
    key: 'chorus-pro',
    label: 'Chorus Pro',
    link: '/finance/chorus-pro',
    icon: 'receipt',
    needs: 'company_finance:read',
  },
  {
    key: 'liens-de-paiement',
    label: 'Liens de paiement',
    link: '/finance/liens-de-paiement',
    icon: 'credit-card',
    needs: 'company_finance:read',
  },
  {
    // Son propre droit : `pay_link_test` (doc `payment/les-liens-de-paiement.md`, § 4 bis).
    key: 'lien-de-paiement-d-essai',
    label: "Lien de paiement d'essai",
    link: '/finance/lien-de-paiement-d-essai',
    icon: 'credit-card',
    needs: 'pay_link_test:read',
  },
];

/**
 * Les vues de l'**analytics de La Folie Coffee**, au rail secondaire de
 * l'espace Analytics. Le droit est celui de la coquille `/analytics`
 * (`analytics/analytics.routes.ts`), dont chaque vue hérite.
 */
export const ANALYTICS_VIEWS: readonly WorkspaceView[] = [
  {
    key: 'chiffre-d-affaires',
    label: 'Chiffre d’affaires',
    link: '/analytics/chiffre-d-affaires',
    icon: 'receipt',
    needs: 'b2b_growth:read',
  },
  {
    key: 'adoption-marketplace',
    label: 'Adoption marketplace',
    link: '/analytics/adoption-marketplace',
    icon: 'store',
    needs: 'b2b_growth:read',
  },
  {
    key: 'croissance',
    label: 'Croissance',
    link: '/analytics/croissance',
    icon: 'stats',
    needs: 'b2b_growth:read',
  },
  {
    key: 'audiences',
    label: 'Audiences',
    link: '/analytics/audiences',
    icon: 'team',
    needs: 'b2b_growth:read',
  },
  {
    key: 'sur-mesure',
    label: 'Sur mesure',
    link: '/analytics/sur-mesure',
    icon: 'star',
    needs: 'b2b_growth:read',
  },
  {
    key: 'a-regler-en-boutique',
    label: 'À régler en boutique',
    link: '/analytics/a-regler-en-boutique',
    icon: 'store',
    needs: 'b2b_growth:read',
  },
];

/**
 * Les vues de la **documentation**, en sections.
 *
 * C'est le seul espace dont les vues ne portent AUCUN droit, et ce n'est pas un
 * oubli : ce sont des explications du fonctionnement, pas des données. Le mur
 * est sur les écrans qu'elles commentent, pas sur la prose qui les commente.
 *
 * Une seule section pour l'instant — « PIM ». La déclarer quand même, plutôt
 * que de laisser les vues sans titre, est ce qui rend la suivante gratuite : le
 * jour où l'on documente le commerce ou la production, on ajoute des lignes,
 * pas un regroupement rétroactif où chaque lecteur devra retrouver ses repères.
 *
 * L'ordre est celui de la lecture, pas celui de l'écriture : le paramétrage
 * général ouvre, parce que rien du reste ne se comprend sans le contexte de
 * vente et le point de vente — et qu'ils viennent, eux, de la loi.
 */
export const DOCUMENTATION_VIEWS: readonly WorkspaceView[] = [
  {
    key: 'general',
    label: 'Paramétrage général',
    link: '/documentation/parametrage-general',
    icon: 'sliders',
    section: 'Catalogue',
  },
  {
    key: 'product-settings',
    label: 'Paramétrage produit',
    link: '/documentation/parametrage-produit',
    icon: 'library',
    section: 'Catalogue',
  },
  {
    key: 'product-sheet',
    label: 'Remplir une fiche produit',
    link: '/documentation/remplir-une-fiche-produit',
    icon: 'product',
    section: 'Catalogue',
  },
  {
    key: 'overview',
    label: "Vue d'ensemble",
    link: '/documentation/vue-d-ensemble',
    icon: 'info',
    section: 'Catalogue',
  },
  {
    key: 'bricks',
    label: 'Les briques',
    link: '/documentation/briques',
    icon: 'grid',
    section: 'Catalogue',
  },
  {
    key: 'web',
    label: 'Segmentation web',
    link: '/documentation/segmentation-web',
    icon: 'globe',
    section: 'Catalogue',
  },
  // Venue des Réglages le 2026-10-10 (Hugo) : comment un prix se fabrique.
  {
    key: 'facturation',
    label: 'Facturation',
    link: '/documentation/facturation',
    icon: 'tag',
    section: 'Commerce',
  },
  // Le fonds d'images, expliqué au personnel (Hugo, 2026-10-11).
  {
    key: 'mediatheque',
    label: 'Médiathèque',
    link: '/documentation/mediatheque',
    icon: 'image',
    section: 'Médiathèque',
  },
  // Le guide de l'agence qui consomme le webhook de la vitrine (Hugo, 2026-10-18).
  {
    key: 'webhook-vitrine',
    label: 'Webhook vitrine — guide de l’agence',
    link: '/documentation/webhook-vitrine',
    icon: 'globe',
    section: 'Commerce',
  },
];

/** Le catalogue, par clé. */
export const WORKSPACES = {
  commercial: { key: 'commercial', title: 'Commercial', icon: 'calendar', views: COMMERCIAL_VIEWS },
  exploitation: {
    key: 'exploitation',
    // « Réglages » à l'écran depuis le 2026-10-10 (Hugo) ; la clé reste.
    title: 'Réglages',
    icon: 'production',
    views: EXPLOITATION_VIEWS,
  },
  comptoir: {
    key: 'comptoir',
    title: 'Comptoir',
    icon: 'package-check',
    views: COMPTOIR_VIEWS,
  },
  // « Catalogue » : le libellé seul (Hugo, 2026-10-10). La clé et les adresses
  // `/pim/…` restent, comme pour l'E-commerce LFC.
  pim: { key: 'pim', title: 'Catalogue', icon: 'catalog', views: PIM_VIEWS },
  // L'espace « E-commerce LFC » (`b2b`) a été supprimé le 2026-10-17 (Hugo) :
  // il n'avait plus aucune vue. Ses anciennes adresses `/b2b/…` redirigent
  // (`b2b/b2b.routes.ts`).
  comptabilite: {
    key: 'comptabilite',
    title: 'Comptabilité',
    icon: 'receipt',
    views: COMPTABILITE_VIEWS,
  },
  // Le même titre que son entrée au menu de l'espace Finance.
  finance: { key: 'finance', title: 'Comptabilité', icon: 'receipt', views: FINANCE_VIEWS },
  // Le même titre que son entrée au menu de l'espace Analytics.
  analytics: { key: 'analytics', title: 'La Folie Coffee', icon: 'stats', views: ANALYTICS_VIEWS },
  admin: { key: 'admin', title: 'Admin', icon: 'shield', views: ADMIN_VIEWS },
  documentation: {
    key: 'documentation',
    title: 'Documentation',
    icon: 'library',
    views: DOCUMENTATION_VIEWS,
  },
} as const satisfies Record<string, Workspace>;

/** Une clé d'espace de travail — fermée, donc une faute de frappe ne compile pas. */
export type WorkspaceKey = keyof typeof WORKSPACES;

/**
 * Le catalogue des espaces, résolu contre les droits.
 *
 * Deux consommateurs, une table : le **rail secondaire** de la coquille, qui ne
 * montre que l'espace ouvert, et le **lanceur mobile**, qui les montre tous.
 * Le lanceur avait besoin des vues d'un espace où l'on n'est pas — ce que le
 * store, qui publie à l'entrée et efface à la sortie, ne peut pas donner. Les
 * recopier dans la racine en aurait fait une seconde source de vérité, et la
 * première vue ajoutée d'un seul côté aurait fait diverger les deux.
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceCatalogue {
  private readonly permissions = inject(PermissionsStore);
  private readonly requestsInbox = inject(CustomerRequestsInbox);
  private readonly resupply = inject(ResupplySwitchStore);

  constructor() {
    // Éteint tant que non lu : le lire tôt évite qu'un onglet n'apparaisse tard.
    void this.resupply.ensureLoaded();
  }

  /** Les vues d'un espace que la route laissera ouvrir. */
  views(key: WorkspaceKey): Signal<WorkspaceRailItem[]> {
    return computed(() =>
      WORKSPACES[key].views
        .filter((view) => this.grants(view.needs) && this.grantsAny(view.needsAny))
        .filter((view) => view.requiresResupply !== true || this.resupply.enabled())
        .map(({ needs, needsAny, counter, requiresResupply, ...view }) => {
          const count = counter === undefined ? null : this.count(counter);
          return count === null || count <= 0 ? view : { ...view, badge: count };
        }),
    );
  }

  /** Le compte derrière un nom de compteur ; `null` tant qu'il n'est pas lu. */
  private count(counter: WorkspaceCounter): number | null {
    switch (counter) {
      case 'requests-pending':
        return this.requestsInbox.pendingCount();
    }
  }

  /** Tous les droits exigés par une vue sont-ils accordés ? */
  private grants(needs: WorkspaceView['needs']): boolean {
    if (needs === undefined) {
      return true;
    }
    const all: readonly StaffPermission[] = typeof needs === 'string' ? [needs] : needs;
    return all.every((permission) => this.permissions.can(permission));
  }

  /** L'un au moins des droits listés est-il accordé ? Rien de listé : oui. */
  private grantsAny(needsAny: WorkspaceView['needsAny']): boolean {
    return (
      needsAny === undefined || needsAny.some((permission) => this.permissions.can(permission))
    );
  }

  /** Le même espace, sous la forme que publie `provideWorkspaceRail`. */
  rail(key: WorkspaceKey): Signal<WorkspaceRail> {
    const views = this.views(key);
    const { title, icon } = WORKSPACES[key];
    return computed(() => ({ title, icon, items: views() }));
  }
}
