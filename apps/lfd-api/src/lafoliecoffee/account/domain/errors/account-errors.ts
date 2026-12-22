import {
  AuthorizationError,
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";
import type { SignInRoute } from "../value-objects/sign-in-route.js";

// ─── Données mal formées : le modèle se protège lui-même (400) ───────────────

export class InvalidPersonNameError extends DomainError {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super("account.person_name.invalid", `${field} : ${reason}`);
  }
}

export class InvalidEmailError extends DomainError {
  constructor(readonly raw: string) {
    super("account.email.invalid", `« ${raw} » n'est pas une adresse e-mail valide.`);
  }
}

export class InvalidPhoneError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("account.phone.invalid", `Téléphone « ${raw} » : ${reason}`);
  }
}

export class InvalidSiretError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("account.siret.invalid", `SIRET « ${raw} » : ${reason}`);
  }
}

export class InvalidVatNumberError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("account.vat_number.invalid", `Numéro de TVA « ${raw} » : ${reason}.`);
  }
}

/**
 * Un numéro de TVA français qui porte un autre SIREN que celui de la société :
 * c'est le numéro d'une autre entreprise, et il partirait sur ses factures.
 */
export class VatSirenMismatchError extends DomainError {
  constructor(
    readonly vatNumber: string,
    readonly siren: string,
  ) {
    super(
      "account.vat_number.siren_mismatch",
      `Le numéro de TVA ${vatNumber} porte un autre SIREN que celui de la société (${siren}). Corrigez l'un ou l'autre.`,
    );
  }
}

/**
 * Le client change le numéro de TVA d'une société déjà activée. Il a été
 * contrôlé à l'activation et part sur les factures : seul le back-office le
 * corrige désormais.
 */
export class VatNumberFrozenError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.vat_number.frozen",
      "Le numéro de TVA ne se modifie plus depuis votre espace une fois le compte ouvert. Contactez-nous pour le corriger.",
    );
  }
}

/** La date de délivrance d'un extrait KBIS, absente, impossible ou dans le futur. */
export class InvalidKbisIssueDateError extends DomainError {
  constructor(readonly raw: string) {
    super(
      "account.kbis.issue_date_invalid",
      raw === ""
        ? "Indiquez la date de délivrance lue en tête de l'extrait KBIS pour le certifier."
        : `Date de délivrance « ${raw} » impossible : elle se lit en tête de l'extrait, et ne peut pas être après aujourd'hui.`,
    );
  }
}

/**
 * Une ouverture de fiche attribuée à un membre de l'équipe sans identifiant :
 * c'est une commande mal formée, pas une saisie à corriger. L'acteur vient du
 * jeton du back-office ; reconnectez-vous puis recommencez l'ouverture.
 */
export class InvalidOpeningAuthorError extends DomainError {
  constructor() {
    super(
      "account.company.opening_author_invalid",
      "L'ouverture de cette fiche n'a pas d'auteur identifié : reconnectez-vous au back-office puis recommencez.",
    );
  }
}

/**
 * Une société déclarée par le client qu'on prétend ouverte par l'équipe :
 * un auteur ne s'attache qu'à une ouverture du back-office.
 */
export class SelfDeclaredWithAuthorError extends DomainError {
  constructor() {
    super(
      "account.company.self_declared_with_author",
      "Une société inscrite par le client n'a pas d'auteur dans l'équipe : ouvrez-la depuis le back-office pour la rattacher à un commercial.",
    );
  }
}

/** Une forme juridique hors de la liste reconnue (SAS, SARL, EI…). */
export class InvalidLegalFormError extends DomainError {
  constructor(readonly raw: string) {
    super(
      "account.legal_form.invalid",
      `Forme juridique « ${raw} » inconnue : choisissez-la dans la liste.`,
    );
  }
}

export class InvalidSirenError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("account.siren.invalid", `SIREN « ${raw} » : ${reason}`);
  }
}

/**
 * Un SIREN saisi qui contredit le SIRET de la société.
 *
 * Le SIREN est l'entreprise, le SIRET l'un de ses établissements : ses neuf
 * premiers chiffres SONT le SIREN. Accepter deux valeurs qui se contredisent
 * ferait imprimer sur un mandat une entreprise que le compte bancaire ne
 * connaît pas. Le message nomme les deux valeurs et le geste : corriger l'une ou
 * l'autre, ou laisser le SIREN vide pour qu'il soit repris du SIRET.
 */
export class SirenSiretMismatchError extends DomainError {
  constructor(
    readonly siren: string,
    readonly siret: string,
  ) {
    super(
      "account.company.siren_siret_mismatch",
      `Le SIREN ${siren} ne correspond pas au SIRET ${siret}, qui commence par ${siret.slice(0, 9)}. ` +
        "Corrigez l'un des deux, ou laissez le SIREN vide : il sera repris du SIRET.",
    );
  }
}

export class InvalidCompanyIdentityError extends DomainError {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super("account.company.invalid", `${field} : ${reason}`);
  }
}

// ─── Refus métier : la demande est bien formée mais impossible ici (409) ─────

/**
 * Deux sociétés du même SIRET ne peuvent pas coexister : le SIRET **est**
 * l'identité légale d'un établissement, un doublon signifie soit une faute de
 * saisie, soit deux personnes déclarant le même établissement (à arbitrer côté
 * commercial, cf. la déduplication SIRET du doc d'onboarding).
 */
export class SiretAlreadyRegisteredError extends BusinessError {
  constructor(readonly siret: string) {
    super(
      "account.company.siret_already_registered",
      "Une entreprise portant ce SIRET est déjà enregistrée.",
    );
  }
}

/**
 * Une demande de support est déjà **ouverte** (non traitée) pour cette
 * entreprise. Une seule à la fois : inutile d'empiler des rappels, et ça borne
 * naturellement l'écriture (un membre ne peut pas inonder la table).
 */
export class OpenSupportRequestExistsError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.support.request_already_open",
      "Une demande de support est déjà en cours pour cette entreprise ; notre équipe va vous recontacter.",
    );
  }
}

/**
 * La personne a déjà un rattachement, et la porte pro n'en ouvre qu'un.
 *
 * La phrase ne dit pas « vous avez déjà déclaré » : elle vaut aussi pour un
 * employé invité, qui n'a rien déclaré lui-même. Double clic, second onglet et
 * rejeu finissent tous ici, dans le même état.
 */
export class PersonAlreadyAttachedError extends BusinessError {
  constructor(readonly userId: string) {
    super("account.person.already_attached", "Votre compte est déjà rattaché à un établissement.");
  }
}

/** L'adresse e-mail visée appartient déjà à un autre compte. */
export class EmailAlreadyUsedError extends BusinessError {
  constructor(readonly email: string) {
    super("account.email.already_used", "Cette adresse e-mail est déjà utilisée par un compte.");
  }
}

/**
 * L'espace de travail qu'on veut ranger dans ses préférences n'est ni « perso »
 * ni une société de la personne.
 *
 * Le cas réel le plus probable n'est pas une attaque : c'est un rattachement
 * retiré entre l'affichage du menu et le clic, ou un onglet ouvert depuis la
 * veille. Le message dit donc de recharger avant de choisir à nouveau.
 */
export class WorkspaceOutOfReachError extends BusinessError {
  constructor(readonly workspace: string) {
    super(
      "account.nav_preferences.workspace_out_of_reach",
      `L'espace « ${workspace} » ne peut pas être choisi : vous n'êtes pas rattaché à cette société. ` +
        "Rechargez la page pour relire vos sociétés, puis choisissez « Perso » ou l'une d'elles.",
    );
  }
}

// ─── Introuvable (404) ───────────────────────────────────────────────────────

export class UserProfileNotFoundError extends ResourceNotFoundError {
  constructor(readonly userId: string) {
    super("account.profile.not_found", "Profil introuvable.");
  }
}

/**
 * L'entreprise visée n'est pas accessible au demandeur.
 *
 * Volontairement un **404** et non un 403 : quand le demandeur n'est rattaché à
 * aucune membership de cette entreprise, on ne divulgue même pas qu'elle existe.
 * Un client normal ne vise que ses propres entreprises (celles de son `/me`) ;
 * ce cas n'arrive que sur un id forgé.
 */
export class CompanyNotFoundError extends ResourceNotFoundError {
  constructor(readonly companyId: string) {
    super("account.company.not_found", "Entreprise introuvable.");
  }
}

/**
 * Personne à qui remettre un lien : elle n'existe pas, ou — le cas fréquent —
 * elle vient de poser son mot de passe entre l'affichage de la file et le clic.
 *
 * Un 404 plutôt qu'un 409 : de là où le staff se tient, la ligne a simplement
 * disparu de la file, ce qui est exactement ce qu'on voulait qu'il arrive.
 */
export class PendingAccessNotFoundError extends ResourceNotFoundError {
  constructor(readonly userId: string) {
    super(
      "account.pending_access.not_found",
      "Cette personne n'attend plus d'accès — elle l'a peut-être créé entre-temps.",
    );
  }
}

/**
 * L'activation est refusée : des **pièces requises** manquent, ou la société n'est
 * pas dans l'état `pending`. Refus **métier** (409) — la demande est bien formée,
 * mais l'état courant l'interdit. `missing` liste les pièces à compléter (vide si
 * le refus tient au statut).
 */
/**
 * Transition d'état refusée : suspendre un compte jamais activé, réactiver un
 * compte qui ne l'est pas, résilier deux fois. On dit **d'où** on venait — sans
 * ça, le message ne permet pas de comprendre ce qu'il fallait faire.
 */
export class CompanyStatusTransitionError extends BusinessError {
  constructor(
    readonly companyId: string,
    readonly from: string,
    message: string,
  ) {
    super("account.company.status_transition", message);
  }
}

export class CompanyActivationBlockedError extends BusinessError {
  constructor(
    readonly companyId: string,
    readonly missing: readonly string[],
    message: string,
  ) {
    super("account.company.activation_blocked", message);
  }
}

/** Le contact visé n'appartient pas à cette entreprise (ou n'existe plus). */
export class CompanyContactNotFoundError extends ResourceNotFoundError {
  constructor(readonly contactId: string) {
    super("account.contact.not_found", "Contact introuvable.");
  }
}

/** Aucun KBIS n'a encore été déposé pour cette entreprise. */
export class KbisNotFoundError extends ResourceNotFoundError {
  constructor(readonly companyId: string) {
    super("account.kbis.not_found", "Aucun KBIS n'a été déposé pour cette entreprise.");
  }
}

/** Le fichier déposé n'est pas un KBIS acceptable (format, taille). */
export class InvalidKbisFileError extends DomainError {
  constructor(reason: string) {
    super("account.kbis.invalid_file", `KBIS refusé : ${reason}`);
  }
}

/** L'adresse visée n'appartient pas à cette entreprise (ou est archivée). */
export class CompanyAddressNotFoundError extends ResourceNotFoundError {
  constructor(readonly addressId: string) {
    super("account.address.not_found", "Adresse introuvable.");
  }
}

// ─── Rôle insuffisant : authentifié, mais pas le droit (403) ─────────────────

/**
 * Le demandeur est bien membre de l'entreprise, mais n'en est pas le
 * gestionnaire. Gérer les contacts est réservé au détenteur et aux `admin` —
 * révéler que
 * l'entreprise existe est ici acceptable (il en est membre), d'où le 403 plutôt
 * qu'un 404.
 */
export class CompanyAdminRequiredError extends AuthorizationError {
  constructor(readonly companyId: string) {
    super(
      "account.company.admin_required",
      "Seul le gestionnaire de l'entreprise peut effectuer cette action.",
    );
  }
}

/**
 * On a demandé un accès pour une personne **désactivée**.
 *
 * `disabled` est une décision prise sur quelqu'un ; ouvrir un accès ne doit pas
 * la renverser au passage, discrètement, parce qu'un commercial a cliqué sur un
 * bouton d'invitation. Réactiver quelqu'un est un geste à part, qui n'existe pas
 * encore — le refus le dit plutôt que de faire semblant.
 */
export class AccountDisabledError extends BusinessError {
  constructor(readonly email: string) {
    super(
      "account.access.account_disabled",
      "Ce compte est désactivé : son accès ne peut pas être rouvert ici.",
    );
  }
}

/**
 * La société a déjà un **détenteur**, et ce n'est pas la personne visée.
 *
 * Le rôle `owner` se constate — c'est celui dont l'adresse a ouvert le compte —
 * donc il ne s'ajoute pas. Un second détenteur ferait deux personnes également
 * légitimes à parler au nom de la société, sans qu'aucune règle ne dise laquelle
 * prime. Transférer la détention est un autre geste, qui n'existe pas encore.
 */
export class CompanyAlreadyHasOwnerError extends BusinessError {
  /**
   * @param explanation ce que l'appelant essayait de faire, dit dans SES termes.
   *   Le refus est le même partout ; ce qui change, c'est ce que la personne
   *   devant l'écran croyait faire. Un message qui parle d'« ajouter un second
   *   détenteur » à quelqu'un qui corrigeait une faute de frappe est exact et
   *   inutile — constaté le 2026-08-16.
   */
  constructor(
    readonly companyId: string,
    explanation = "Cette société a déjà un détenteur : un second ne peut pas être ajouté.",
  ) {
    super("account.company.already_has_owner", explanation);
  }
}

/**
 * On a voulu **modifier** un détenteur qui n'existe pas encore.
 *
 * Corriger les coordonnées de quelqu'un et **désigner** la personne du compte ne
 * sont pas le même acte : le second ouvre un accès. Laisser « modifier » créer le
 * détenteur donnait deux chemins vers un même état — dont un qui posait un nom en
 * fiche sans donner la clé de l'espace, et laissait un compte affichant un
 * détenteur incapable de se connecter.
 */
export class CompanyHasNoHolderError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.no_holder",
      "Cette société n'a pas encore de détenteur : rattachez-le plutôt que de le modifier.",
    );
  }
}

/**
 * Cette adresse est **déjà** interlocutrice de la société.
 *
 * Une personne, une adresse, un rôle : deux lignes pour la même boîte e-mail
 * donneraient deux rôles à la même personne, et l'accès ouvert depuis l'une
 * contredirait celui affiché sur l'autre.
 */
export class ContactAlreadyExistsError extends BusinessError {
  constructor(readonly email: string) {
    super(
      "account.company.contact_already_exists",
      "Cette adresse est déjà celle d'un interlocuteur de cette société.",
    );
  }
}

/**
 * Le compte visé est le **détenteur** de la société, et le geste lui donnerait
 * un autre rôle.
 *
 * Rétrograder le détenteur n'est pas une correction de rôle : c'est lui retirer
 * la société. Par le carnet, un admin client pouvait le faire en notant
 * l'adresse de connexion du détenteur quand elle diffère de celle de la fiche
 * (corrigé le 2026-09-14). La base refuse désormais d'écrire la rétrogradation ;
 * ce refus-ci existe pour la NOMMER, au lieu de laisser croire à un rôle posé.
 */
export class HolderRoleLockedError extends BusinessError {
  /** @param explanation le refus dit dans les termes du geste qui l'a provoqué. */
  constructor(
    readonly companyId: string,
    explanation = "Ce compte détient la société : son rôle ne se change pas ici. " +
      "Pour confier la détention à une autre personne, utiliser « Changer l'adresse " +
      "du détenteur » sur la carte du détenteur.",
  ) {
    super("account.company.holder_role_locked", explanation);
  }
}

/**
 * Le compte existe, il est actif, mais son adresse n'a **jamais été prouvée**.
 *
 * N'importe qui peut ouvrir un compte à n'importe quelle adresse par
 * l'inscription libre : sans preuve, l'adresse ne dit pas qui est derrière.
 * Rattacher ce compte à une société donnait l'espace — rôle d'administration
 * compris — à la personne qui avait tapé l'adresse, pas à celle qui la lit
 * (corrigé le 2026-09-14).
 */
export class AccountEmailUnverifiedError extends BusinessError {
  constructor(readonly email: string) {
    super(
      "account.access.email_unverified",
      "Un compte existe déjà à cette adresse, mais elle n'a jamais été vérifiée : " +
        "il ne peut pas être rattaché à une société. La personne doit d'abord confirmer " +
        "son adresse (lien de vérification reçu à l'inscription) puis l'accès pourra être " +
        "rouvert ; si elle ne le retrouve pas, faire régulariser le compte par le support.",
    );
  }
}

/**
 * **Plusieurs** comptes portent cette adresse, et rien ne dit lequel est le bon.
 *
 * La colonne n'est pas unique : l'inscription libre crée un compte par sujet
 * d'identité, pas par adresse. Prendre « le premier » rattachait une société à
 * un compte choisi par l'ordre physique des lignes.
 */
export class AccountEmailAmbiguousError extends BusinessError {
  constructor(readonly email: string) {
    super(
      "account.access.email_ambiguous",
      "Plusieurs comptes portent cette adresse : impossible de savoir lequel est le bon, " +
        "et rien n'a été modifié. Faire regrouper ces comptes par le support avant de réessayer.",
    );
  }
}

/**
 * Comment dire à la personne le chemin par lequel son compte se connecte —
 * dans un refus, pour qu'elle reprenne le bon (2026-10-09).
 */
const SIGN_IN_ROUTE_WORDS: Readonly<Record<SignInRoute, string>> = {
  password: "avec votre mot de passe",
  email_code: "par code reçu par e-mail",
  google: "avec Google",
  facebook: "avec Facebook",
  other: "par votre moyen habituel",
};

/**
 * **Une connexion arrive sous l'adresse d'un compte qui existe déjà, par un
 * autre moyen.**
 *
 * 🔴 Refusée plutôt que doublée (Hugo, 2026-09-17 — le panneau d'entrée à la
 * Sushi Shop, première version sans rattachement). Sans ce refus, cliquer
 * « Continuer avec Google » avec l'adresse de son compte ouvrait un SECOND
 * compte, vide : ni sociétés, ni commandes, et rien ne disait pourquoi.
 *
 * S'appelait `SocialSignInAccountExistsError` et nommait Google en dur jusqu'au
 * 2026-10-09 : depuis la connexion par code e-mail, n'importe quel moyen peut
 * arriver sous l'adresse d'un compte ouvert par un autre — y compris le mot de
 * passe sous l'adresse d'un compte ouvert par code. Le message nomme donc le
 * moyen du compte EXISTANT ({@link SignInRoute}), qui est le geste de sortie.
 *
 * Aucun rattachement n'est tenté : rattacher par adresse ouvre la prise de
 * compte que le plan décrit (`documentation/auth-inscription/plan-connexion-sociale.md`,
 * §10 et §11). Seule exception, étroite : la première entrée d'un invité
 * (`customer-principal.resolver.ts`).
 *
 * ⚠️ Le refus confirme qu'un compte existe sous cette adresse, et par quel
 * moyen il se connecte. C'est déjà ce que dit l'inscription d'Auth0 à qui la
 * retape — l'information n'est pas nouvelle, et la taire coûtait un compte
 * fantôme à chaque client.
 */
export class AccountExistsUnderAnotherSignInError extends BusinessError {
  constructor(readonly existingRoute: SignInRoute) {
    super(
      "account.identity.link_required",
      "Un compte existe déjà avec cette adresse, et il se connecte " +
        `${SIGN_IN_ROUTE_WORDS[existingRoute]}. Reprenez ce chemin : ce moyen de ` +
        "connexion-ci n'est pas relié à votre compte.",
    );
  }
}

/**
 * **Le compte tiers présenté ouvre déjà un AUTRE compte chez nous.**
 *
 * 🔴 Le refus qui compte (`le-profil-et-l-ouverture-de-compte-pro.md`, « Les méthodes de connexion »).
 * Sans lui, rattacher absorberait l'identité secondaire dans ce compte-ci : le
 * `sub` de l'autre compte ne produirait plus jamais de jeton, sa ligne
 * deviendrait inatteignable — avec ses commandes et son historique — et
 * personne ne le saurait.
 *
 * Il se pose deux fois, avant et après le rattachement : la lecture est chez
 * nous, l'écriture chez un tiers, et rien ne tient la fenêtre entre les deux.
 * Le second contrôle défait le rattachement avant de lever (§9.4).
 *
 * Le message ne cite aucun identifiant — ni le nôtre, ni celui du fournisseur :
 * il nomme le cas et le geste de sortie, qui est de se connecter avec.
 */
/**
 * **Notre identifiant de connexion ne dit plus rien au fournisseur.**
 *
 * Nos deux bases ont divergé : l'identité enregistrée pour ce compte n'existe
 * plus chez Auth0 — supprimée là-bas, ouverte contre un autre tenant, ou semée
 * en développement.
 *
 * 🔴 **Pourquoi elle existe, alors qu'une erreur le disait déjà.**
 * `IdentitySubjectUnknownError` est un `TechnicalError`, donc un **500**, et
 * c'est juste pour le chemin qui l'a fait naître : un geste staff qui peut
 * RÉPARER en repartant de l'adresse e-mail. Sur les méthodes de connexion, il
 * n'y a personne pour réparer et rien à réessayer — la personne regardait
 * simplement son écran. Un 500 y affiche « une panne est survenue » et
 * remplit le journal de production d'alarmes pour un fait qui n'en est pas une.
 *
 * Le message nomme le cas et le geste de sortie. Il ne cite aucun identifiant :
 * celui du fournisseur n'a rien à faire dans un message (`lint:auth0-id-readers`).
 */
export class LoginMethodsUnknownAccountError extends BusinessError {
  constructor() {
    super(
      "identity.account_unknown_at_provider",
      "Votre compte n'est plus reconnu par notre service de connexion : nous ne " +
        "pouvons ni lire ni modifier vos méthodes de connexion. Écrivez-nous, cela se répare.",
    );
  }
}

export class LoginMethodClaimedElsewhereError extends BusinessError {
  constructor() {
    super(
      "identity.already_linked_here",
      "Ce compte de connexion ouvre déjà un autre compte chez nous. " +
        "Connectez-vous avec lui pour retrouver ce second compte, ou utilisez-en un autre.",
    );
  }
}

/**
 * **Cette méthode de connexion ouvre déjà CE compte** — il n'y a rien à faire.
 *
 * L'écran ne propose normalement pas le geste : une méthode déjà rattachée y
 * est affichée, pas offerte. Ce refus est le filet de la vue périmée (deux
 * onglets, un double clic), et il couvre aussi la preuve qui désigne le compte
 * courant lui-même — on ne se relie pas à soi-même.
 */
/**
 * **Ce compte n'a pas de connexion par mot de passe** — il s'ouvre par un
 * service tiers, et il n'y a donc rien à réinitialiser.
 *
 * 🔴 Le refus est posé **avant** d'appeler le fournisseur, et c'est là tout son
 * intérêt. `issuePasswordLink` ne filtre pas la connexion : il ne vérifie que
 * la forme du sujet. Sur un compte entré par Google, Auth0 refuse d'émettre et
 * la chaîne rendait un **500 « une panne est survenue »** à quelqu'un dont le
 * compte va parfaitement bien — un incident dans le journal de production pour
 * un fait qui n'en est pas un, et aucune indication de ce qu'il fallait faire.
 *
 * Le message ne cite aucun identifiant : ni le nôtre, ni celui du fournisseur
 * (`lint:auth0-id-readers`). Il ne promet pas non plus d'ouvrir une connexion
 * par mot de passe depuis le profil — ce geste n'existe pas, et un refus qui
 * envoie vers une porte fermée ne vaut pas mieux que pas de refus.
 */
export class NoPasswordLoginMethodError extends BusinessError {
  /**
   * `route` : le moyen par lequel le compte se connecte, pour le nommer. Avant
   * le 2026-10-09, le message disait « un service tiers (Google, par
   * exemple) » — faux pour un compte ouvert par code e-mail.
   */
  constructor(readonly route: SignInRoute) {
    super(
      "identity.no_password_login",
      `Votre compte n'utilise pas de mot de passe : vous vous connectez ${SIGN_IN_ROUTE_WORDS[route]}. ` +
        "Il n'y a donc aucun mot de passe à réinitialiser — continuez à vous connecter de " +
        "cette façon, ou écrivez-nous si vous souhaitez ouvrir une connexion par mot de passe.",
    );
  }
}

/**
 * Le compte prouvé n'est pas d'un fournisseur qu'on rattache depuis le profil
 * (`LINKABLE_PROVIDERS`). Ce n'est pas le fournisseur qui refuse : c'est nous,
 * avant de lui demander quoi que ce soit (2026-10-09).
 */
export class LoginMethodNotLinkableError extends DomainError {
  constructor() {
    super(
      "identity.not_linkable",
      "Seuls un compte Google ou Facebook peuvent être ajoutés à votre compte depuis le profil.",
    );
  }
}

export class LoginMethodAlreadyLinkedError extends BusinessError {
  constructor() {
    super(
      "identity.already_linked",
      "Cette méthode de connexion ouvre déjà votre compte. " +
        "Rechargez la page pour voir la liste à jour.",
    );
  }
}

// ─── Panne technique (500) ───────────────────────────────────────────────────

/** Le temps de livraison sur place d'une adresse, hors de ses bornes (plan de tournée, L7b-C4). */
export class InvalidDeliveryStopMinutesError extends DomainError {
  constructor(
    readonly raw: number,
    readonly min: number,
    readonly max: number,
  ) {
    super(
      "account.delivery_stop_minutes.invalid",
      `Le temps de livraison sur place tient entre ${String(min)} et ${String(max)} minutes, en minutes entières (saisi : ${String(raw)}). Corrigez-le, ou laissez-le vide pour reprendre le réglage de la livraison.`,
    );
  }
}

/**
 * **Le carnet d'adresses a changé pendant le geste** (audit livraisons,
 * § 3.3, 2026-10-07). Chaque geste relit le carnet entier puis le réécrit :
 * sans ce refus, le second de deux gestes simultanés effaçait ce que le
 * premier venait d'écrire, ou heurtait l'index « un seul défaut » (409 sans
 * explication).
 */
export class DeliveryAddressBookStaleError extends BusinessError {
  constructor() {
    super(
      "account.delivery_address_book.stale",
      "Les adresses de livraison de ce client ont changé pendant votre geste : rien n'a été enregistré. Rechargez la page, puis recommencez.",
    );
  }
}

/**
 * La fiche invité visée par une ouverture d'accès est devenue un compte
 * **entre-temps** : la personne est entrée elle-même, par code ou par Google,
 * pendant que le commercial ouvrait son accès (
 * `comptabilite/fidelite/points-de-fidelite.md`, 2026-10-11).
 *
 * Écraser son `sub` par l'identité à mot de passe la mettrait dehors du compte
 * qu'elle vient d'ouvrir. On refuse, et le même geste, refait, la trouve
 * connectable et rattache la société à son compte.
 */
/**
 * Le statut de la société a changé entre le moment où la fiche a été lue et
 * celui où le geste l'écrit — un collègue l'a suspendue, réactivée ou résiliée
 * entre-temps. Rien n'est écrit : on relit la fiche, et l'on décide sur l'état réel.
 */
export class CompanyChangedMeanwhileError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.changed_meanwhile",
      "Le statut de cette société vient d'être changé par quelqu'un d'autre. Rechargez la fiche, puis recommencez si le geste a encore lieu d'être.",
    );
  }
}

/**
 * Un geste du back-office décidé sur une fiche lue à une révision dépassée :
 * quelqu'un l'a modifiée entre la lecture et l'enregistrement. Écraser ferait
 * passer une décision prise sur une fiche qui n'existe plus.
 */
export class CompanyChangedSinceReadError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.changed_since_read",
      "Cette fiche a changé depuis que vous l'avez ouverte : relisez-la avant d'enregistrer.",
    );
  }
}

export class GuestBecameAccountMeanwhileError extends BusinessError {
  constructor(readonly userId: string) {
    super(
      "account.access.guest_became_account",
      "Cette personne vient d'ouvrir son compte elle-même. Rouvrez l'accès : la société sera rattachée à son compte.",
    );
  }
}

/**
 * « Mes préférences » sur un compte qui n'a pas encore d'adresse (un compte né
 * d'un jeton sans e-mail, plan de désinscription, C3) : il n'y a rien à
 * inscrire ni à désinscrire.
 */
export class MarketingWithoutAddressError extends BusinessError {
  constructor() {
    super(
      "ACCOUNT_MARKETING_WITHOUT_ADDRESS",
      "Ce compte n'a pas encore d'adresse e-mail : il n'y a rien à inscrire ni à désinscrire. " +
        "Renseigner l'adresse dans « Mon profil », puis revenir à « Mes préférences ».",
    );
  }
}

/**
 * Un compte qui n'est plus en attente change de nature (entreprise ↔ organisme
 * public). La nature décide de la facturation (Chorus Pro, virement sur mandat
 * administratif) : la changer sous un compte ouvert réécrirait les règles de
 * ce qu'il a déjà engagé. Une correction de forme dans la même nature reste
 * libre.
 */
export class CompanyPublicNatureFrozenError extends BusinessError {
  constructor(
    readonly companyId: string,
    readonly toPublic: boolean,
  ) {
    super(
      "account.company.public_nature_frozen",
      toPublic
        ? "Ce compte a déjà été ouvert : il ne peut plus passer d'entreprise à organisme public. Ouvrez un autre compte."
        : "Ce compte a déjà été ouvert : il ne peut plus passer d'organisme public à entreprise. Ouvrez un autre compte.",
    );
  }
}

/** Le routage Chorus Pro est posé sur une société dont la forme n'est pas publique. */
export class ChorusRoutingNotPublicError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.chorus_routing_not_public",
      "Ce compte n'est pas un organisme public : il n'a pas de fiche Chorus Pro. Choisissez d'abord une forme juridique publique dans l'identité légale.",
    );
  }
}

/** Une fiche Chorus Pro mal formée : code service trop long, date du relevé impossible. */
export class InvalidChorusRoutingError extends DomainError {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super("account.chorus_routing.invalid", `Fiche Chorus Pro — ${field} : ${reason}`);
  }
}

/**
 * Un site facturé chez son principal ne demande pas de crédit à son nom : il
 * règle selon le crédit du principal, qui reçoit la facture et le prélèvement.
 * Une demande posée sur le site ne serait lue par personne.
 */
export class SiteTermRequestError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.site_term_request",
      "Ce site est facturé par sa maison mère : le règlement au compte se demande au nom de la maison mère, qui en fixe les conditions.",
    );
  }
}
