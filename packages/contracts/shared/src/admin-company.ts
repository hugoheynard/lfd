/**
 * La société vue **par le staff**, et le verdict d'activation.
 *
 * Ces dix formes vivaient en DOUBLE : côté backend sous leur nom de vue, et dans
 * `comptes-clients/admin-company.ts` côté admin sous des noms voisins
 * (`AdminCompany`, `CompanyOwner`, `StaffActor`, `Kbis`…). Un fichier de 207
 * lignes qui recopiait un modèle entier — le genre de miroir qui a fait croire
 * pendant des mois qu'un rôle de membre valait `company_admin`.
 *
 * L'app admin garde son vocabulaire par ré-export ; elle ne possède plus la forme.
 */
import type { ContactView, KbisView } from "./account.js";
import type { CompanyAddressesView } from "./address.js";
import type { CompanyContactView } from "./company-member.js";
import type { CompanyWarning } from "./company-warning.js";
import type { DeferredTerm } from "./company.js";
import type { CompanyStatus } from "./customer-sheet.js";
import type { FulfillmentPreferenceView } from "./fulfillment-preference.js";
import type { ActivationPiece } from "./platform-settings.js";
import type { ChorusRoutingView } from "./chorus-routing.js";
import type { ChorusServiceView } from "./chorus-service.js";
import type { CompanyHierarchyView, CompanyRefView } from "./sub-accounts.js";

/**
 * Le **propriétaire de l'espace** : la personne qui administre la société sur la
 * plateforme (membership `owner`).
 *
 * À ne pas confondre avec le **contact principal**, qui vit aplati sur la société
 * et n'est qu'un interlocuteur — il n'a pas forcément de compte, et la personne
 * qui a ouvert l'espace n'est pas forcément celle qu'on appelle pour une
 * livraison. Le commercial cherche parfois l'un, parfois l'autre.
 *
 * `null` tant que personne n'administre l'espace : un dossier créé par le staff
 * (Porte B) n'a pas encore de client rattaché.
 */
export interface CompanyOwnerView {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  /**
   * Le téléphone de SON COMPTE (`users.phone`), vide s'il n'en a pas donné.
   * Facultatif au type : une vue construite ailleurs que par la liste staff
   * n'a pas à le porter.
   */
  readonly phone?: string | undefined;
}

export interface AdminCompanyView {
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
  readonly status: CompanyStatus;
  /** Condition de règlement **convenue** (écrite par le staff). */
  readonly grantedTerms: readonly DeferredTerm[];
  /** Terme **demandé** par le client, en attente ; `null` = aucune demande. */
  readonly requestedTerm: DeferredTerm | null;
  /**
   * Le prélèvement mensuel est bloqué par la comptabilité — `grantedTerms` est
   * conservé, les commandes se règlent par carte. Ajouté le 2026-09-25.
   */
  readonly directDebitBlocked: boolean;
  /** Contact principal — le futur interlocuteur du commercial. */
  readonly primaryContact: ContactView;
  /** Qui administre l'espace côté client, ou `null` si personne encore. */
  readonly owner: CompanyOwnerView | null;
  /** KBIS déposé, ou `null`. Vue **staff** : elle porte aussi qui a certifié. */
  readonly kbis: AdminKbisView | null;
  /**
   * Une demande de support **ouverte** (`handled_at = null`) est rattachée à la
   * société. Orthogonal au `status` : distingue, parmi les `pending`, celles où
   * le client **demande de l'assistance à la création** (à rappeler) de celles
   * simplement **en attente de vérification des pièces** (dossier auto-rempli).
   */
  readonly hasOpenSupportRequest: boolean;
  /** ISO. Ancienneté du compte (tri par défaut : plus récent d'abord). */
  readonly createdAt: string;
  /**
   * ISO, ou `null` si le compte n'a jamais été activé.
   *
   * **Distinct de `createdAt`, et la distinction porte de l'argent.** Un dossier
   * déposé en juin et activé en septembre est un client de septembre : c'est en
   * septembre qu'il commande, donc en septembre qu'il facture. Compter les
   * nouveaux clients sur `createdAt` daterait le chiffre d'affaires du jour où
   * quelqu'un a rempli un formulaire.
   *
   * La fiche porte déjà `activation` — la date ET qui a activé. Ici, la date
   * seule : une liste n'a pas besoin de l'agent, et la vue de liste se charge
   * pour toutes les sociétés à la fois.
   */
  readonly activatedAt: string | null;
  /**
   * Ce qui, dans ce dossier, appelle un geste — **ordonné par le serveur**, du
   * plus coûteux au moins pressant. La galerie de la liste se parcourt au
   * défilement : il n'y a pas d'en-tête de colonne pour rattraper un mauvais
   * classement, donc l'ordre n'est pas une affaire d'écran.
   */
  readonly warnings: readonly CompanyWarning[];
  /**
   * Le compte principal dont celui-ci est un sous-compte, ou `null` — le badge
   * « Sous-compte de _Principal_ » de la liste (sous-comptes §4).
   */
  readonly parent: CompanyRefView | null;
  /**
   * Vrai quand ce sous-compte suit la facturation d'un principal actif : son
   * identité légale (SIRET, KBIS) est celle du principal, il n'a rien à
   * fournir (sous-comptes §2.1 bis). La liste en fait « non concerné ».
   * Facultatif : un front en ligne lit la vue avant que le serveur la serve.
   */
  readonly legalIdentityCarriedByParent?: boolean;
  /**
   * Par qui la société a été déclarée : `self` = le client par la porte pro,
   * `staff` = le back-office. `null` = inconnu — une société dont le fait de
   * déclaration n'a jamais atteint le journal, que la migration n'a donc pas
   * pu rattraper. Le filtre « Inscrit seul · dossier incomplet » ne retient
   * que `self` ; un `null` n'y entre pas (plan auto-acquisition pro, P1).
   */
  readonly declaredVia: "self" | "staff" | null;
  /**
   * Les pièces du dossier présentes AUJOURD'HUI, dans l'ordre canonique
   * (TVA, KBIS, facturation, livraison) — lues sur la société, pas dans le
   * journal. Une pièce retirée (adresse archivée) n'y est donc plus, là où
   * l'étage Activation de Prospects la comptait encore comme franchie.
   */
  readonly piecesReached: readonly ActivationPiece[];
  /**
   * Quand le compte a été supprimé (« Supprimer le compte », un archivage), en
   * ISO, ou `null` : il est dans les listes. Le statut, lui, n'a pas bougé.
   * La liste par défaut n'en rend aucun de posé ; `?archived=only` ne rend
   * qu'eux (le filtre « Supprimés »).
   */
  readonly archivedAt: string | null;
}

/**
 * Le paramètre de la liste staff des comptes (`GET /admin/companies`) :
 * absent, la liste écarte les comptes supprimés ; `archived=only` ne rend
 * QUE les supprimés. Un compte résilié est listé dans le premier cas.
 */
export interface AdminCompaniesListQuery {
  readonly archived?: "only";
}

/**
 * La **fiche** d'une société côté staff : tout ce que porte la liste, plus ce
 * qu'il faut pour **refléter l'état d'activation** et le compléter à la place du
 * client (Porte B) — l'obligation de TVA (dérivée de la forme juridique) et les
 * **adresses complètes** (facturation + livraisons). Le contact principal est
 * déjà dans {@link AdminCompanyView} ; la synthèse d'activation se calcule
 * entièrement à partir de ces champs.
 */
export interface AdminCompanyDetailView extends AdminCompanyView {
  /**
   * La révision de la fiche lue : l'écran la renvoie en `If-Match` avec chaque
   * modification, et l'API refuse (409) une fiche réécrite entre-temps
   * (`comptes-client/la-revision-de-la-fiche.md`).
   */
  readonly revision: number;
  /**
   * Quand le compte a été ouvert, et par qui. `null` tant qu'il ne l'a jamais
   * été ; `by` à `null` pour les activations antérieures à la trace — on affiche
   * alors la date seule plutôt qu'un auteur inventé.
   */
  readonly activation: ActivationTraceView | null;
  /**
   * Ce qui a coupé l'accès, `null` hors suspension. L'écran en a besoin pour ne
   * pas proposer « Réactiver » là où la reprise est automatique (re-vérifier
   * l'extrait suffit) — et pour dire, dans l'autre cas, ce qu'il faut lever.
   */
  readonly suspensionCause: "staff" | "kbis_revoked" | null;
  /**
   * La forme juridique impose-t-elle un n° de TVA intracommunautaire ? Dérivé
   * côté serveur (comme pour le client), pour que la fiche signale la TVA
   * manquante sans redémontrer la règle côté front.
   */
  readonly vatNumberRequired: boolean;
  /**
   * Un RIB est-il enregistré ? Une existence, pas le RIB : la fiche n'en a
   * besoin que pour réclamer l'étape « RIB du client » avant le mandat, sans
   * un second appel. Le RIB lui-même se lit par sa route dédiée.
   */
  readonly hasBankAccount: boolean;
  /** Facturation (ou `null`) + livraisons non archivées, la défaut en tête. */
  readonly addresses: CompanyAddressesView;
  /**
   * **Tous** les interlocuteurs de la société — le détenteur d'abord
   * (`contactId: null`, il vit aplati sur l'agrégat), puis le carnet d'adresses.
   *
   * Une seule liste, et non « les contacts » d'un côté et « les accès » de
   * l'autre : une personne rattachée est une chose, et savoir si elle peut se
   * connecter est un **état** de cette personne. Deux listes dupliqueraient les
   * mêmes gens, et on finirait par se demander laquelle fait foi.
   *
   * Sur la fiche seulement, pas dans la liste : une liste reste scannable.
   */
  readonly contacts: readonly CompanyContactView[];

  /**
   * Comment ce client est servi **d'habitude** — le point de départ de ses
   * commandes, pas une contrainte. `method: null` = rien n'a été posé, ce qui
   * n'est pas « retrait » : c'est l'état de tout le portefeuille existant.
   */
  readonly fulfillmentPreference: FulfillmentPreferenceView;

  /**
   * Sa place dans la hiérarchie des comptes : principal, sous-comptes, aspects
   * suivis en ce moment et depuis quand (sous-comptes §4). Le verdict
   * d'activation la lit : un sous-compte qui suit `billing` d'un principal
   * actif n'a pas d'identité légale propre à fournir (§2.1 bis).
   */
  readonly hierarchy: CompanyHierarchyView;

  /**
   * La fiche Chorus Pro relevée, ou `null` : jamais relevée. Ne se pose que sur
   * une forme juridique publique ; la pièce d'activation `chorus` la lit.
   */
  readonly chorusRouting: ChorusRoutingView | null;

  /**
   * La fiche du service Chorus de la société qui commande (code service et
   * engagement en cours), ou `null` : jamais posée.
   */
  readonly chorusService: ChorusServiceView | null;

  /**
   * Le payeur d'aujourd'hui — le principal dont la société suit la facturation,
   * sinon elle-même — est un organisme public : la fiche du service Chorus
   * peut se poser. La même règle que le serveur applique au geste.
   */
  readonly chorusServicePayerIsPublic: boolean;

  /**
   * Le payeur d'aujourd'hui (même règle) a un crédit accordé et un prélèvement
   * non suspendu : une commande de la société peut se régler au compte. Un
   * site facturé chez son principal règle selon le crédit du principal — la
   * règle que la passation applique (`accountStanding`).
   */
  readonly payerSettlesOnAccount: boolean;

  /**
   * Le payeur d'aujourd'hui (même règle) est un de nos restaurants, marqué
   * « maison » : ses commandes sont internes, sans facturation — la saisie ne
   * demande ni crédit ni lien. Facultatif : un écran construit sans lui
   * reste valide.
   */
  readonly payerIsInHouse?: boolean;

  /** Qui l'a supprimé, nom figé ce jour-là ; `null` si inconnu de l'annuaire ou non supprimé. */
  readonly archivedByName: string | null;
  /** Le motif de la suppression ; `null` si le compte n'est pas supprimé. */
  readonly archiveReason: string | null;
}

/**
 * Le KBIS vu du back-office : la vue client, plus la **trace** de certification.
 *
 * Elle ne remonte qu'ici. Le client a besoin de savoir que sa pièce est validée ;
 * savoir quel agent l'a validée, et à quel titre, regarde l'équipe — c'est de
 * l'audit interne, pas de l'information client.
 */
export interface AdminKbisView extends KbisView {
  /** ISO, ou `null` si le KBIS n'a pas (ou plus) été certifié. */
  readonly certifiedAt: string | null;
  /** Qui a certifié, tel que figé ce jour-là. `null` si non certifié. */
  readonly certifiedBy: StaffActorView | null;
  /**
   * Date de délivrance de l'extrait (`AAAA-MM-JJ`), saisie à la certification.
   * `null` si non certifié, ou certifié avant que la date se saisisse — son
   * âge se lit alors `undated` ({@link kbisAgeOf}).
   */
  readonly issuedOn: string | null;
}

/**
 * L'agent qui a engagé sa parole — sur un extrait vérifié comme sur un compte
 * ouvert. `name` et `role` peuvent être **vides** quand l'auteur n'était
 * rattaché à aucune fiche de l'annuaire : on n'invente pas de nom. Le champ
 * `sub` qu'elle portait n'était lu par aucun écran (vérifié le 2026-09-18) ;
 * retiré à l'étape 5A du `documentation/journalisation/architecture-journalisation.md` §12.
 */
export interface StaffActorView {
  readonly name: string;
  readonly role: string;
}

/**
 * La fiche **servie au staff** : le détail, plus le **verdict** d'activation.
 *
 * Le verdict ne vit pas dans le reader (il dépend des réglages plateforme, une
 * autre source) : il est composé par le handler de requête. C'est ce qui permet
 * à l'écran de ne plus rejouer la règle — il l'affiche.
 */
export interface AdminCompanyFicheView extends AdminCompanyDetailView {
  readonly gate: ActivationGate;
  /**
   * Le compte a-t-il des commandes, dans aucun sens (passées par lui, par un de
   * ses sites, ou réglées par lui) ? Lu chez les commandes : l'écran désarme
   * « Supprimer le compte » et propose la résiliation. Le serveur refuse de
   * toute façon (409) — ce champ ne fait qu'éviter le clic.
   */
  readonly hasOrders: boolean;
}

/**
 * Une société au crédit mensuel, telle que la page « Blocages du prélèvement »
 * la liste — bloquée ou non. Plan :
 * `documentation/comptabilite/prelevement/blocage-du-prelevement.md`
 */
export interface DirectDebitBlockView {
  readonly companyId: string;
  /** Référence humaine courte (`C-XXXXXX`). */
  readonly reference: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  /** `null` = au prélèvement ; sinon le blocage en cours. */
  readonly block: DirectDebitBlockDetailView | null;
}

/** Le blocage en cours : depuis quand, par qui, pourquoi. */
export interface DirectDebitBlockDetailView {
  /** ISO. */
  readonly blockedAt: string;
  /** L'agent, nommé par l'annuaire — `null` s'il n'y est pas rattaché. */
  readonly blockedBy: StaffActorView | null;
  readonly reason: string;
}

/** L'ouverture du compte, datée et signée. */
export interface ActivationTraceView {
  /** ISO. */
  readonly at: string;
  readonly by: StaffActorView | null;
  /**
   * La forme de l'activation : le clic « Activer » (`manual`), ou un site porté
   * par son principal actif (`carried`), activé au geste de `by`. Absente d'un
   * serveur plus ancien, et `manual` pour une activation antérieure à la forme.
   */
  readonly mode?: "manual" | "carried";
}

/**
 * Ce qui **empêche** d'activer un compte. Des codes, pas des phrases : le
 * serveur tranche, l'écran formule. Mélanger les deux ferait de chaque
 * reformulation un déploiement backend, et d'une traduction une migration.
 */
export type ActivationBlocker =
  "identite_legale" | "detenteur" | "telephone" | "vat" | "facturation" | "chorus";

/** Une pièce du dossier, telle que la fiche la montre. */
export interface ActivationCheck {
  readonly piece: ActivationPiece;
  /**
   * Cette pièce **empêche-t-elle** l'activation ? Faux = on la réclame quand
   * même, elle ne gate rien (le KBIS, aujourd'hui).
   */
  readonly blocking: boolean;
  readonly done: boolean;
}

/**
 * Le **verdict** d'activation d'un compte : la seule autorité.
 *
 * Il existait en deux exemplaires — la porte serveur, et sa transcription dans
 * l'écran staff — et les deux ont dérivé : la porte lisait « KBIS vérifié » là
 * où l'écran lisait « KBIS déposé », donc « Activer le compte » s'allumait sur
 * un dossier que le serveur refusait par un 409. Une règle écrite deux fois est
 * une règle qui finira par se contredire ; celle-ci n'est plus écrite qu'ici, et
 * l'écran ne fait que la rendre.
 *
 * Pur : fiche → verdict. Ni Nest, ni Prisma, ni horloge, **ni configuration**.
 */
export interface ActivationGate {
  /** Le serveur accepterait-il d'activer maintenant ? */
  readonly canActivate: boolean;
  /** Ce qui s'y oppose, dans l'ordre où on le corrigerait. */
  readonly blocking: readonly ActivationBlocker[];
  /** L'état pièce par pièce — de quoi dresser la liste, sans la redéduire. */
  readonly checklist: readonly ActivationCheck[];
  /**
   * Le site suit la facturation de son principal, et ce principal est actif :
   * il n'a rien d'autre à fournir qu'un numéro, et s'activera de lui-même au
   * geste de l'équipe qui le saisit. Absent d'un serveur plus ancien.
   */
  readonly carried?: boolean;
}

/**
 * Le sort du **détenteur** lors d'une ouverture de compte par le staff.
 *
 * Trois issues et non deux : « remis à plus tard » (le commercial n'a pas
 * l'adresse) et « échoué » (l'invitation n'est pas partie) laissent tous deux le
 * compte sans accès, mais l'un est un choix et l'autre une panne. Les confondre
 * ferait annoncer un incident là où il n'y a qu'un rendez-vous reporté.
 */
export type HolderOutcome = "attached" | "deferred" | "failed";

/**
 * Ce qu'une **ouverture de compte** rapporte (`POST /admin/companies`).
 *
 * Deux faits que l'écran ne peut pas déduire seul : le sort du détenteur, et si
 * l'e-mail est parti. Sans eux, le message affiché serait une supposition.
 */
export interface CompanyOpened {
  readonly id: string;
  readonly holder: HolderOutcome;
  readonly mailSent: boolean;
}

/** Ce que le **rattachement** d'un détenteur rapporte (`POST …/holder`). */
export interface HolderAttached {
  readonly mailSent: boolean;
}

/**
 * Pourquoi une société est suspendue. `kbis_revoked` est **automatique** — la
 * pièce a été retirée —, `staff` est une décision prise par quelqu'un.
 */
export type SuspensionCause = "staff" | "kbis_revoked";

/**
 * La fenêtre de « nouveaux clients », en jours **glissants**.
 *
 * Glissante et non calendaire, et ce n'est pas de la paresse : « ce mois-ci »
 * suppose de savoir où commence un mois à Paris, donc de convertir un jour en
 * instant — exactement le geste que `lint:business-day` interdit, parce qu'il se
 * trompe d'un jour deux fois par an. Trente jours glissants n'ont pas de
 * frontière à placer, et répondent à la même question : « qui est arrivé
 * récemment ».
 *
 * L'écran doit donc écrire « sur 30 jours », jamais « ce mois-ci ».
 */
export const NEW_CUSTOMER_WINDOW_DAYS = 30;

/**
 * Ce que le tableau de bord doit savoir du portefeuille client, en une lecture.
 *
 * `newlyActive` est le seul chiffre de cette carte qui bouge d'une semaine à
 * l'autre, et c'est celui que la comptabilité attend : un compte activé est un
 * compte qui va facturer. Il compte les activations **récentes**, pas les
 * créations — un dossier déposé en juin et activé en septembre est un client de
 * septembre.
 *
 * `pending` et `suspended` ne sont pas de la décoration : un `pending` est un
 * dossier qui attend un geste du staff, un `suspended` est du chiffre d'affaires
 * arrêté. Les taire ferait lire « 84 clients » comme si tout allait bien.
 */
export interface CustomerPortfolioView {
  readonly active: number;
  readonly pending: number;
  readonly suspended: number;
  /** Comptes activés dans les {@link NEW_CUSTOMER_WINDOW_DAYS} derniers jours. */
  readonly newlyActive: number;
}

/**
 * Le compteur du menu « Comptes clients » (`GET /admin/companies/warnings-count`) :
 * la somme des avertissements du portefeuille — une société qui cumule deux
 * manques compte pour deux, comme dans la galerie.
 */
export interface CompanyWarningsCountView {
  readonly count: number;
}
