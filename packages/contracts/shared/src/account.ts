/**
 * Le **compte** tel que `GET /me` le renvoie.
 *
 * Ces formes vivaient en DOUBLE : `AccountView` & co côté backend, `Account`,
 * `UserProfile`, `Company`, `Contact`, `Kbis` côté boutique — champ pour champ,
 * commentaire pour commentaire. Deux modèles qu'aucun compilateur ne rapproche
 * finissent par diverger, et la divergence se découvre à l'écran.
 *
 * Le front garde son VOCABULAIRE (`Account`, `Company`…) : il les ré-exporte
 * sous ses noms. Ce qui change, c'est qu'il n'en possède plus la forme.
 */
import type { CompanyMemberRole } from "./company-member.js";
import type { FeatureLevelsView } from "./feature-access.js";
import type { CompanyStatus } from "./customer-sheet.js";
import type { DeferredTerm } from "./company.js";
import type { FulfillmentPreferenceView } from "./fulfillment-preference.js";

/**
 * Comment le client affiche le catalogue.
 *
 * Elle était écrite TROIS fois : ici, dans le value-object backend, et dans
 * `legacy/catalogue` côté boutique. Trois listes de trois mots à tenir d'accord.
 */
export type CatalogueView = "cards" | "shelves" | "list";

/**
 * Préférences de **navigation/affichage** d'une personne — état purement UI,
 * persisté pour la suivre d'un appareil à l'autre. Un sac extensible :
 * aujourd'hui la vue du catalogue, demain d'autres réglages, sans migration.
 */
export interface NavPreferences {
  /** Vue choisie ; `null` = aucun choix explicite (le front applique son défaut). */
  readonly catalogueView: CatalogueView | null;
  /**
   * L'espace dans lequel la personne travaille : {@link PERSONAL_WORKSPACE}, ou
   * l'identifiant d'une société à laquelle elle est rattachée ; `null` = aucun
   * choix, le front applique son défaut (la seule société, sinon le perso).
   *
   * Une préférence et non une autorité : le serveur revérifie l'en-tête
   * {@link WORKSPACE_HEADER} contre les rattachements à chaque requête.
   * Cf. `documentation/comptes-client/espace-de-travail.md`.
   */
  readonly workspace: string | null;
}

/**
 * L'en-tête d'espace et la valeur du perso vivent dans `workspace.ts`, sans zod,
 * pour qu'un front les charge au démarrage sans embarquer le baril.
 */
export { PERSONAL_WORKSPACE, WORKSPACE_HEADER } from "./workspace.js";

/**
 * Le profil de la personne, tel que l'écran « Mon profil » l'affiche. Il se
 * désigne par `userId` : le `sub` Auth0 (`subject`), qu'aucun écran ne lisait
 * (vérifié le 2026-09-18), n'est plus servi depuis l'étape 5A du
 * `documentation/journalisation/architecture-journalisation.md` §12 (§8).
 */
export interface ProfileView {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phone: string;
}

/** Un interlocuteur d'une entreprise (principal ou additionnel). */
export interface ContactView {
  /** Id d'un contact additionnel ; `null` pour le contact **principal** (aplati). */
  readonly id: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly fonction: string;
  readonly email: string;
  readonly phone: string;
  /**
   * Ce que la personne fait dans la société. `null` pour le contact
   * **principal** — son rôle est `owner` par construction — et sur les contacts
   * d'avant les rôles, où il reste « à préciser » plutôt que deviné.
   */
  readonly role: CompanyMemberRole | null;
}

/** Le KBIS déposé, tel que la section Identité l'affiche. `null` = aucun déposé. */
export interface KbisView {
  readonly fileName: string;
  /** ISO. Quand le fichier a été déposé. */
  readonly uploadedAt: string;
  /**
   * Certifié = **ce fichier** a été validé par le staff (`kbisCertifiedAt`
   * posé). Propre au fichier, découplé de `status` : un KBIS remplacé repasse
   * « à valider » même sur une société active.
   */
  readonly certified: boolean;
}

/** Une société de la personne, telle qu'un onglet de « Mes entreprises » l'affiche. */
export interface CompanyView {
  readonly id: string;
  /** Référence humaine courte (`C-XXXXXX`), dictable au téléphone. */
  readonly reference: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly formeJuridique: string;
  readonly siret: string;
  /**
   * SIREN de l'entreprise (9 chiffres), ou vide tant qu'inconnu. Égal au préfixe
   * du SIRET quand ce préfixe est un SIREN valide — l'agrégat le tient.
   */
  readonly siren: string;
  readonly vatNumber: string;
  /** La forme juridique impose-t-elle un n° de TVA ? (dérivé, cf. `vat-liability`). */
  readonly vatNumberRequired: boolean;
  readonly status: CompanyStatus;
  /** Condition de règlement **convenue**, toujours présente (défaut « à la commande »). */
  readonly grantedTerms: readonly DeferredTerm[];
  /** Terme **demandé** par le client, en attente de validation staff ; `null` = aucune demande. */
  readonly requestedTerm: DeferredTerm | null;
  /**
   * Le prélèvement mensuel est **suspendu** par la comptabilité : `grantedTerms`
   * reste tel quel (le client garde de quoi comprendre qu'il a un crédit), mais
   * ses commandes se règlent par carte. Le serveur refuse « au compte » de toute
   * façon ; ce champ sert à ne plus le proposer. Ajouté le 2026-09-25.
   */
  readonly directDebitBlocked: boolean;
  /**
   * Le PAYEUR (le principal suivi en facturation, sinon la société) est un
   * organisme public : il ne paie jamais par carte. Toujours envoyé par le
   * serveur ; facultatif pour que les écrans construits sans lui restent
   * valides.
   */
  readonly payerIsPublic?: boolean;
  /**
   * Le PAYEUR est un de nos restaurants (marqué « maison ») : ses commandes
   * sont internes, sans facturation ni règlement — la boutique ne propose ni
   * carte ni compte. Toujours envoyé par le serveur ; facultatif pour la même
   * raison que `payerIsPublic`.
   */
  readonly payerIsInHouse?: boolean;
  /**
   * La société est un site facturé chez son principal : `grantedTerms` et
   * `directDebitBlocked` sont alors ceux du principal, et un crédit ne se
   * demande pas au nom du site (le serveur le refuse). Toujours envoyé par le
   * serveur ; facultatif pour la même raison que `payerIsPublic`.
   */
  readonly billedByParent?: boolean;
  /**
   * Le nom du principal qui facture ce site (son enseigne, sinon sa raison
   * sociale) quand `billedByParent` ; `null` sinon. Mon compte le nomme là où
   * l'identité, l'extrait KBIS et l'adresse de facturation sont les siens.
   */
  readonly payerName?: string | null;
  /**
   * Le règlement au compte, jugé par le serveur avec la règle même de la
   * passation : le statut de la société, puis celui du payeur, puis le crédit
   * et le prélèvement du payeur. `granted` : « Ajouter au compte » passera ;
   * `blocked` : crédit accordé, prélèvement bloqué ; `none` : la carte seule
   * (compte en attente, suspendu, ou sans crédit). Un site en attente sous un
   * principal qui a du crédit est donc `none`. Absent d'un serveur plus
   * ancien : la boutique retombe alors sur `grantedTerms`.
   */
  readonly accountSettlement?: "granted" | "blocked" | "none";
  /**
   * Rôle EFFECTIF de la personne dans CETTE société : dans un site, jamais
   * inférieur à celui qu'elle a au principal, plafonné à `admin`.
   */
  readonly role: CompanyMemberRole;
  /**
   * Lit-elle factures, impayés et compte bancaire ? Jugé par le serveur avec la
   * règle même de ses murs : le rôle seul ne le dit pas toujours. Toujours
   * envoyé par le serveur ; facultatif pour la même raison que `payerIsPublic`.
   */
  readonly canReadBilling?: boolean;
  /**
   * Gère-t-elle le compte bancaire et le mandat ? Son rattachement DIRECT en
   * décide, jamais le rôle hérité que porte `role`. Facultatif de même.
   */
  readonly canManageBank?: boolean;
  /** Contact **principal** (carte « Admin du compte entreprise »), toujours présent. */
  readonly primaryContact: ContactView;
  /** Contacts additionnels, dans l'ordre d'ajout. Possiblement vide. */
  readonly contacts: readonly ContactView[];
  /** KBIS déposé, ou `null` si l'entreprise n'en a pas encore fourni. */
  readonly kbis: KbisView | null;
  /**
   * Comment cette société est servie **d'habitude** — le point de départ de ses
   * commandes, jamais une contrainte. `method: null` = rien n'a été posé, ce qui
   * n'est pas « retrait » : le panier rechoisira comme aujourd'hui.
   */
  readonly fulfillmentPreference: FulfillmentPreferenceView;
}

/**
 * Un site que la personne atteint **par héritage seul** : détentrice ou
 * administratrice ACCEPTÉE de son principal, principal actif, site non
 * suspendu (`documentation/comptes-client/entrer-dans-ses-sites.md`).
 * Le sélecteur l'affiche « via » son principal ; y entrer DÉCLARE la
 * société (en-tête d'espace de travail) — il ne sert jamais d'office.
 */
export interface ReachableSiteView {
  /**
   * La fiche COMPLÈTE du site, de même forme qu'une société de
   * {@link AccountView.companies} : la boutique y entre comme dans une
   * société propre. Son `role` est le rôle EFFECTIF de la personne —
   * `admin` pour un détenteur du principal, plafonné (R2).
   */
  readonly company: CompanyView;
  /** Le principal par lequel on l'atteint ; `name` = enseigne, raison sociale à défaut. */
  readonly via: { readonly companyId: string; readonly name: string };
  /**
   * Lit-elle les factures, les impayés et le compte bancaire du site ? Vrai
   * pour le détenteur du principal, faux pour un `admin` hérité (Q1, Hugo,
   * 2026-10-23). Le `role` de {@link company} ne suffit pas à le dire : il
   * vaut `admin` dans les deux cas. Les gestes sur la facturation restent
   * ceux de `role`.
   */
  readonly canReadBilling: boolean;
}

/** Ce que `GET /me` renvoie : qui je suis, et quelles entreprises sont les miennes. */
export interface AccountView {
  readonly profile: ProfileView;
  /** Possiblement vide — c'est l'état qui déclenche l'empty state côté front. */
  readonly companies: readonly CompanyView[];
  /**
   * Les sites atteints par héritage seul — jamais une société de
   * {@link companies} (S6, 2026-10-23). Possiblement vide : c'est le cas de
   * qui ne détient ni n'administre aucun principal.
   */
  readonly reachableSites: readonly ReachableSiteView[];
  /** Préférences d'affichage persistées (vue catalogue…), toujours présentes. */
  readonly navPrefs: NavPreferences;
  /**
   * Les niveaux des fonctionnalités pour CETTE personne, exemption comprise —
   * même forme que `GET /feature-access` (le visiteur), et la même résolution
   * que les gardes. Servis ici depuis le 2026-11-05 : `GET /feature-access/mine`
   * coûtait une requête entière de plus à chaque ouverture de la boutique.
   */
  readonly featureLevels: FeatureLevelsView;
}
