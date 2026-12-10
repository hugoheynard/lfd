import {
  ChorusRoutingNotPublicError,
  CompanyChangedSinceReadError,
  CompanyActivationBlockedError,
  CompanyAlreadyHasOwnerError,
  CompanyHasNoHolderError,
  CompanyStatusTransitionError,
  InvalidCompanyIdentityError,
  KbisNotFoundError,
  InvalidLegalFormError,
  InvalidOpeningAuthorError,
  SelfDeclaredWithAuthorError,
  VatNumberFrozenError,
} from "../errors/account-errors.js";
import { NO_FULFILLMENT_PREFERENCE, toLegalForm } from "@lfd/contracts";
import type { DeferredTerm, FulfillmentPreferenceView } from "@lfd/contracts";
import type { CompanyDeclarationChannel } from "../value-objects/company-declaration-channel.js";
import { InvalidFollowerError, SiteHasNoFollowerError } from "../errors/follower-errors.js";
import {
  CounterAccountConversionBlockedError,
  CounterAccountHasNoMembersError,
  CounterAccountUnreachableError,
} from "../errors/counter-account-errors.js";
import { CompanyOpening } from "../value-objects/company-opening.js";
import type { CompanyStatus } from "../value-objects/company-status.js";
import type { StaffTrace } from "../value-objects/staff-trace.js";
import type { ActivationMode } from "../value-objects/activation-mode.js";
import type { SuspensionCause } from "../value-objects/suspension-cause.js";
import { EmailAddress } from "../value-objects/email-address.js";
import { PersonName } from "../value-objects/person-name.js";
import { PhoneNumber } from "../value-objects/phone-number.js";
import { contactSnapshotOf, sameContact } from "../value-objects/contact-details.js";
import {
  HolderEmailChangedByMemberError,
  HolderEmailChangeRequiresTransferError,
} from "../errors/holder-transfer-errors.js";
import { LegalRegistration } from "../value-objects/legal-registration.js";
import { ensurePublicNatureKept, isPublicFormeJuridique } from "../value-objects/public-nature.js";
import { ChorusRouting, type ChorusRoutingInput } from "../value-objects/chorus-routing.js";
import { ensureVatMatchesSiren, normalizedVatNumber } from "../value-objects/vat-number.js";
import type { Siren } from "../value-objects/siren.js";
import type { Siret } from "../value-objects/siret.js";
import {
  KbisDeposit,
  type KbisCertification,
  type KbisFile,
} from "../value-objects/kbis-deposit.js";
import { DirectDebitBlock } from "../value-objects/direct-debit-block.js";
import { HierarchyPlace } from "../value-objects/hierarchy-place.js";
import { CompanyDeletion } from "../value-objects/company-deletion.js";
import {
  CompanyAlreadyDeletedError,
  CompanyHasOrdersError,
  DeletedCompanyCannotBeAttachedError,
  DeletedPrincipalCannotReceiveSitesError,
  CompanyNotDeletedError,
  PrincipalWithSitesCannotBeDeletedError,
  SiteCannotBeDeletedError,
} from "../errors/deletion-errors.js";
import { UnsavedParentCompanyError } from "../errors/hierarchy-errors.js";
import {
  DirectDebitAlreadyBlockedError,
  DirectDebitNotBlockedError,
  NoDirectDebitToBlockError,
} from "../errors/direct-debit-errors.js";
import {
  PublicPayerDirectDebitBlockRefusedError,
  PublicPayerTermsRequiredError,
} from "../errors/public-payer-errors.js";

const TEXT_MAX_LENGTH = 160;

/** D'où une résiliation peut partir : un compte qui a servi, ou ouvert au comptoir. */
const TERMINABLE: ReadonlySet<CompanyStatus> = new Set<CompanyStatus>([
  "active",
  "suspended",
  "counter_opened",
]);

/** Le crédit d'un compte ouvert au comptoir : il commande au compte, réglé au mois. */
const COUNTER_ACCOUNT_TERM: DeferredTerm = "monthly";

/** Le crédit qu'un organisme public reçoit à l'activation : il règle au mois, par virement. */
const PUBLIC_PAYER_TERM: DeferredTerm = "monthly";

/** Identité légale déclarée au formulaire « Créer une entreprise ». */
export interface CompanyIdentityInput {
  readonly raisonSociale: string;
  /** Le nom d'usage — c'est LUI qu'on exige, pas la raison sociale. */
  readonly enseigne: string;
  /** SAS, SARL, EI… */
  readonly formeJuridique: string;
  readonly siret: string;
  /**
   * SIREN de l'entreprise — vide si inconnu. Pris du SIRET quand son préfixe est
   * un SIREN valide ; refusé s'il le contredit (cf. `LegalRegistration`).
   */
  readonly siren: string;
  /** N° de TVA intracommunautaire — vide si non assujetti / inconnu. */
  readonly vatNumber: string;
}

/**
 * Le contact principal de la société — le **détenteur**, celui qu'on rappelle et
 * qui se connecte.
 *
 * `null` partout où il apparaît est un état légitime, pas une donnée manquante :
 * une société ouverte au téléphone n'a d'abord qu'une enseigne, et l'adresse du
 * détenteur arrive plus tard (cf. `attachHolder`). Le représenter par un contact
 * aux champs vides ferait passer « on ne sait pas encore » pour « quelqu'un sans
 * nom ni adresse » — et l'activation, qui exige un interlocuteur joignable, ne
 * saurait plus distinguer les deux.
 */
export interface CompanyContact {
  readonly firstName: PersonName;
  readonly lastName: PersonName;
  /** Rôle/fonction dans l'entreprise — vide si non renseigné (le client le laisse vide). */
  readonly fonction: string;
  readonly email: EmailAddress;
  readonly phone: PhoneNumber;
}

/** Ce qu'il faut pour **reconstituer** une société persistée (elle porte son id). */
export interface ReconstituteCompanyInput {
  readonly id: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly formeJuridique: string;
  readonly siret: string;
  /**
   * SIREN stocké, **facultatif** comme la préférence et le KBIS : absent ou
   * vide, il est repris d'un préfixe de SIRET valide. La relecture ne refuse
   * jamais la paire (cf. `LegalRegistration.reconstitute`).
   */
  readonly siren?: string;
  readonly vatNumber: string;
  /** `null` tant qu'aucun détenteur n'a été rattaché. */
  readonly contact: CompanyContact | null;
  /** Terme **convenu** (celui qui s'applique). */
  readonly grantedTerms: readonly DeferredTerm[];
  /** Terme **demandé** par le client, ou `null` (aucune demande en cours). */
  readonly requestedTerm: DeferredTerm | null;
  readonly status: CompanyStatus;
  /** Horodatage d'activation commerciale, ou `null` (jamais activée). */
  readonly activatedAt: Date | null;
  /** Qui a activé, à quel titre — `null` pour les activations antérieures à la trace. */
  readonly activatedBy: StaffTrace | null;
  /** La forme de l'activation, **facultative** : absente = antérieure à la colonne. */
  readonly activationMode?: ActivationMode | null;
  /** Ce qui a coupé l'accès — `null` hors suspension (cf. {@link SuspensionCause}). */
  readonly suspensionCause: SuspensionCause | null;
  /** Code NAF résolu depuis le SIRET, ou vide si pas encore connu. */
  readonly nafCode: string;
  /**
   * Préférence d'acheminement, **facultative** : une société lue sans elle n'en
   * a simplement pas — ce qui est l'état de tout le portefeuille existant.
   */
  readonly fulfillmentPreference?: FulfillmentPreferenceView;
  /**
   * L'extrait KBIS déposé, **facultatif** de la même façon : une société sans
   * papiers déposés n'en a pas, et c'est l'état de départ de toutes.
   */
  readonly kbis?: KbisDeposit | null;
  /** Le blocage du prélèvement, **facultatif** : absent = non bloqué. */
  readonly directDebitBlock?: DirectDebitBlock | null;
  /** Sa place dans la hiérarchie des comptes, **facultative** : absente = société seule. */
  readonly hierarchy?: HierarchyPlace;
  /**
   * Par qui elle a été déclarée, ou `null` : une société dont le fait
   * `company.declared` n'a jamais atteint le journal n'a pas pu être rattrapée
   * par la migration, et on n'invente pas son canal.
   */
  readonly declaredVia?: CompanyDeclarationChannel | null;
  /** Qui l'a ouverte et qui la suit, **facultatif** : absent = ni auteur ni suiveur connus. */
  readonly opening?: CompanyOpening;
  /** La suppression douce, **facultative** : absente = compte non supprimé. */
  readonly deletion?: CompanyDeletion | null;
  /**
   * La révision lue, **facultative** : absente = 0, celle d'une fiche jamais
   * réécrite depuis la colonne.
   */
  readonly revision?: number;
}

/**
 * État sérialisé pour l'adaptateur : identité souple + contact + termes de
 * règlement + statut/activation + **KBIS**.
 *
 * Le KBIS avait une écriture propre, « couplée au stockage objet R2 ». La
 * justification ne tenait pas : le couplage est dans le HANDLER, qui range le
 * fichier avant d'écrire quoi que ce soit, et il le reste. L'agrégat ne connaît
 * que la clé de stockage — une chaîne — et cette écriture séparée laissait la
 * seule vraie règle du KBIS (un nouveau fichier n'est jamais certifié) dans
 * l'adaptateur Prisma.
 */
export interface CompanySoftState {
  readonly enseigne: string;
  /**
   * L'identité légale figure ici **parce qu'elle peut désormais être complétée**
   * après coup : un compte s'ouvre sans papiers, et ils arrivent ensuite. Elle
   * n'est pour autant pas « souple » — l'agrégat refuse de la réécrire une fois
   * posée (cf. `completeLegalIdentity`).
   */
  readonly raisonSociale: string;
  readonly formeJuridique: string;
  readonly siret: string;
  readonly siren: string;
  readonly vatNumber: string;
  /** `null` tant qu'aucun détenteur n'est rattaché — pas un contact vide. */
  readonly contact: {
    readonly firstName: string;
    readonly lastName: string;
    readonly fonction: string;
    readonly email: string;
    readonly phone: string;
  } | null;
  readonly grantedTerms: readonly DeferredTerm[];
  readonly requestedTerm: DeferredTerm | null;
  readonly status: CompanyStatus;
  readonly activatedAt: Date | null;
  readonly activatedBy: StaffTrace | null;
  /** `null` tant que jamais activée, ou activée avant que la forme s'écrive. */
  readonly activationMode: ActivationMode | null;
  readonly suspensionCause: SuspensionCause | null;
  /** Code NAF résolu depuis le SIRET, ou vide si pas encore connu. */
  readonly nafCode: string;
  /** Comment ce client est servi d'habitude — un défaut, jamais une contrainte. */
  readonly fulfillmentPreference: FulfillmentPreferenceView;
  /** L'extrait déposé et sa certification, ou `null` — écrit avec le reste. */
  readonly kbis: KbisDeposit | null;
  /** Le blocage du prélèvement, ou `null` — les trois colonnes ensemble. */
  readonly directDebitBlock: DirectDebitBlock | null;
  /**
   * La place dans la hiérarchie **si elle a changé** depuis le chargement,
   * sinon `null` — et l'adaptateur n'écrit alors pas ces colonnes.
   *
   * Pas un détail : `save()` réécrit toute la ligne. Une correction d'identité
   * chargée AVANT un rattachement concurrent, puis enregistrée APRÈS, remettrait
   * `parent_company_id` à `null` sans que personne l'ait décidé. Les gestes de
   * la hiérarchie, eux, chargent sous le verrou (sous-comptes §5).
   */
  readonly hierarchyChange: {
    readonly parentCompanyId: string | null;
    readonly groupWithoutDelivery: boolean;
  } | null;
  /**
   * Le statut **s'il a changé** depuis le chargement, sinon `null` — et
   * l'adaptateur n'écrit alors pas la colonne. `status` ci-dessus reste la
   * valeur courante, en lecture.
   *
   * Pas un détail : le déclencheur de l'estampille du principal monte dès que
   * `status` figure dans le `SET`, même à valeur égale
   * (`qui-est-le-client.md`, « La société ne réécrit plus son statut »). Réécrit à chaque
   * sauvegarde, il vidait le principal gardé de tout le monde à chaque
   * correction d'identité.
   */
  readonly statusChange: { readonly status: CompanyStatus } | null;
  /** Le commercial qui suit la fiche, ou `null` — l'auteur, lui, ne s'écrit qu'à la naissance. */
  readonly followedByStaffId: string | null;
  /** La suppression douce, ou `null` — les quatre colonnes ensemble. */
  readonly deletion: CompanyDeletion | null;
}

/**
 * Société cliente, telle qu'un client la **déclare** depuis « Mes entreprises ».
 *
 * `declare()` porte le sens : la société sort de là **non validée**
 * (`pending` en base) et le devient par une activation commerciale explicite.
 * Il n'existe pas de fabrique qui produise directement une société active — le
 * modèle refuse ainsi le raccourci « saisie donc cliente ».
 *
 * L'identité **légale** (raison sociale, forme, SIRET) est **figée** : on ne la
 * mute pas après déclaration. Ce qui évolue le fait par des **méthodes métier**,
 * jamais par écriture de colonne : identité souple (`editSoftIdentity`), contact
 * (`changePrimaryContact`), crédits de règlement (`requestTerm` / `grantTerms`),
 * activation (`activate`), papiers (`depositKbis` / `certifyKbis`).
 * `toPersistence()` sérialise l'ensemble.
 *
 * Le KBIS « gardait son écriture propre, couplée au stockage » — c'était écrit
 * ici. Le couplage est dans le HANDLER, qui range le fichier dans R2 avant
 * d'écrire quoi que ce soit, et il y reste : cet agrégat ne connaît qu'une clé.
 * Ce que l'écriture séparée emportait vraiment, c'était la seule règle du KBIS.
 */
export class Company {
  private constructor(
    private readonly identityId: string | null,
    private raisonSocialeValue: string,
    private enseigneValue: string,
    private formeJuridiqueValue: string,
    /** SIRET et SIREN, et la règle qui les lie. */
    private registrationValue: LegalRegistration,
    private vatNumberValue: string,
    private contactValue: CompanyContact | null,
    private grantedTermsValue: readonly DeferredTerm[],
    private requestedTermValue: DeferredTerm | null,
    private preferenceValue: FulfillmentPreferenceView,
    private statusValue: CompanyStatus,
    private activatedAtValue: Date | null,
    private activatedByValue: StaffTrace | null,
    private suspensionCauseValue: SuspensionCause | null,
    /** Code NAF résolu depuis le SIRET (via l'API entreprises) — vide tant qu'inconnu. */
    private nafCodeValue: string,
    /** L'extrait déposé, ou `null` : aucun papier n'est encore arrivé. */
    private kbisValue: KbisDeposit | null,
    /** Le prélèvement bloqué (crédit conservé), ou `null`. */
    private directDebitBlockValue: DirectDebitBlock | null,
    /** Principal, sous-comptes, compte de groupe (sous-comptes §2). */
    private hierarchyValue: HierarchyPlace,
    /** Fait de naissance, jamais muté — cf. {@link CompanyDeclarationChannel}. */
    private readonly declaredViaValue: CompanyDeclarationChannel | null,
    /** Qui l'a ouverte (fait de naissance) et qui la suit. */
    private openingValue: CompanyOpening,
    /** La suppression douce, ou `null` : le compte est dans les listes. */
    private deletionValue: CompanyDeletion | null,
    /** La révision chargée : celle contre laquelle une fiche lue se compare. */
    private readonly revisionValue = 0,
  ) {
    this.loadedHierarchy = hierarchyValue;
    this.loadedStatus = statusValue;
  }

  /** La forme de la dernière activation — posée par `activate` ou `activateAsCarried`. */
  private activationModeValue: ActivationMode | null = null;

  /** Le statut tel que chargé : `toPersistence` ne l'écrit que s'il a bougé. */
  private readonly loadedStatus: CompanyStatus;

  /** La place telle que chargée : `toPersistence` n'écrit la hiérarchie que si elle a bougé. */
  private readonly loadedHierarchy: HierarchyPlace;

  private hierarchyChanged(): boolean {
    return (
      this.identityId === null ||
      this.hierarchyValue.parentCompanyId !== this.loadedHierarchy.parentCompanyId ||
      this.hierarchyValue.groupWithoutDelivery !== this.loadedHierarchy.groupWithoutDelivery
    );
  }

  /**
   * `via` est décidé par l'appelant, qui SAIT par quelle porte il entre : le
   * client qui se déclare dit `self`, le staff dit `staff`. Il entre à la
   * naissance et n'en ressort plus.
   *
   * Une ouverture par l'équipe porte son **auteur** (`opening`) ; une
   * inscription du client n'en a pas. Les deux règles sont tenues ici, et la
   * signature empêche déjà d'oublier l'auteur côté équipe.
   *
   * @throws {InvalidOpeningAuthorError} une ouverture `staff` sans auteur.
   * @throws {SelfDeclaredWithAuthorError} une inscription `self` avec un auteur.
   */
  static declare(
    identity: CompanyIdentityInput,
    contact: CompanyContact | null,
    via: "self",
  ): Company;
  static declare(
    identity: CompanyIdentityInput,
    contact: CompanyContact | null,
    via: "staff",
    opening: CompanyOpening,
  ): Company;
  static declare(
    identity: CompanyIdentityInput,
    contact: CompanyContact | null,
    via: CompanyDeclarationChannel,
    opening: CompanyOpening = CompanyOpening.none(),
  ): Company {
    if (via === "staff" && opening.author === null) {
      throw new InvalidOpeningAuthorError();
    }
    if (via === "self" && opening.author !== null) {
      throw new SelfDeclaredWithAuthorError();
    }
    return new Company(
      null,
      // L'ENSEIGNE est ce qu'on exige : c'est le nom que le commercial a en
      // tête et que le client donne au téléphone. La raison sociale est une
      // donnée de greffe — elle arrive avec le SIRET, pas avant.
      optional(identity.raisonSociale, "Raison sociale"),
      required(identity.enseigne, "Enseigne"),
      // Forme juridique et SIRET sont FACULTATIFS à l'ouverture : le compte se
      // crée souvent chez le client, qui n'a pas ses papiers sous la main. Ils
      // se complètent ensuite, et l'activation les exige (cf. `activate`).
      legalForm(identity.formeJuridique),
      LegalRegistration.declare(identity.siret, identity.siren),
      declaredVatNumber(identity.vatNumber, identity.siret, identity.siren),
      contact,
      // Déclarée : aucun crédit accordé (elle paie à la commande), aucune demande,
      // aucune préférence d'acheminement, et **non validée** (pending) —
      // l'activation est commerciale, jamais implicite.
      [],
      null,
      NO_FULFILLMENT_PREFERENCE,
      "pending",
      null,
      null,
      null,
      // NAF inconnu à la déclaration : résolu peu après depuis le SIRET (best-effort).
      "",
      // Aucun papier : un compte s'ouvre sans, ils arrivent ensuite.
      null,
      // Aucun crédit, donc rien à bloquer.
      null,
      // Seule : un sous-compte naît par `attachTo`, sous le verrou de la hiérarchie.
      HierarchyPlace.standalone(),
      via,
      opening,
      // Une société qui naît n'est pas supprimée.
      null,
    );
  }

  /**
   * **Ouvre un compte au comptoir** (`plan-comptes-du-comptoir.md`, § 3.1) :
   * un agent ouvre un compte pro incomplet pour y commander au compte tout de
   * suite, et il naît au mensuel. Il n'exige qu'un nom d'usage et un contact joignable — ni SIRET,
   * ni adresse, ni KBIS, ni mandat : le commerce le convertit ensuite
   * ({@link convertFromCounter}, {@link activate}).
   *
   * Le statut `counter_opened` n'est admis que là où il a été décidé : la
   * boutique ne le dit pas au compte, la facture du mois ne le prend pas, et
   * aucun membre n'y entre avant conversion.
   *
   * @throws {InvalidOpeningAuthorError} l'ouverture n'a pas d'auteur.
   * @throws {CounterAccountUnreachableError} le contact n'a pas de téléphone.
   */
  static openAtCounter(
    enseigne: string,
    contact: CompanyContact,
    opening: CompanyOpening,
  ): Company {
    if (opening.author === null) {
      throw new InvalidOpeningAuthorError();
    }
    if (contact.phone.isEmpty) {
      throw new CounterAccountUnreachableError();
    }
    const company = Company.declare(
      { raisonSociale: "", enseigne, formeJuridique: "", siret: "", siren: "", vatNumber: "" },
      contact,
      "staff",
      opening,
    );
    company.statusValue = "counter_opened";
    // Il naît au compte, au mois (§ 3.2) : c'est la raison de l'ouvrir.
    company.grantedTermsValue = [COUNTER_ACCOUNT_TERM];
    return company;
  }

  /** Reconstitue une société depuis la base (déjà valide — ses VOs revalident). */
  static reconstitute(input: ReconstituteCompanyInput): Company {
    const company = new Company(
      input.id,
      input.raisonSociale,
      input.enseigne,
      input.formeJuridique,
      LegalRegistration.reconstitute(input.siret, input.siren ?? ""),
      input.vatNumber,
      input.contact,
      input.grantedTerms,
      input.requestedTerm,
      input.fulfillmentPreference ?? NO_FULFILLMENT_PREFERENCE,
      input.status,
      input.activatedAt,
      input.activatedBy,
      input.suspensionCause,
      input.nafCode,
      input.kbis ?? null,
      input.directDebitBlock ?? null,
      input.hierarchy ?? HierarchyPlace.standalone(),
      input.declaredVia ?? null,
      input.opening ?? CompanyOpening.none(),
      input.deletion ?? null,
      input.revision ?? 0,
    );
    company.activationModeValue = input.activationMode ?? null;
    return company;
  }

  /** La révision chargée — celle que l'écran lit avec la fiche. */
  get revision(): number {
    return this.revisionValue;
  }

  /**
   * Refuse un geste décidé sur une fiche lue à une autre révision.
   *
   * `null` : l'appelant n'a pas lu de fiche (un geste du client, un appelant qui
   * n'envoie pas `If-Match`), il n'y a rien à comparer. Appelée APRÈS la méthode
   * métier, et seulement si elle a changé quelque chose : un rejeu à l'identique
   * ne devient pas un refus.
   *
   * @throws {CompanyChangedSinceReadError} la fiche a changé depuis sa lecture.
   */
  ensureReadAt(expectedRevision: number | null): void {
    if (expectedRevision === null) {
      return;
    }
    if (expectedRevision !== this.revisionValue) {
      throw new CompanyChangedSinceReadError(this.identityId ?? "");
    }
    this.readAtValue = expectedRevision;
  }

  /**
   * La révision sur laquelle le geste a été décidé, ou `null` : le dépôt
   * n'écrit alors qu'à cette révision. Seul un geste décidé sur une fiche lue
   * la porte — les autres gardent l'écriture par écart de colonnes, qui laisse
   * passer deux gestes concurrents sur des colonnes différentes.
   */
  get readAt(): number | null {
    return this.readAtValue;
  }

  /** Posée par {@link ensureReadAt}, une fois la révision lue vérifiée. */
  private readAtValue: number | null = null;

  get id(): string | null {
    return this.identityId;
  }

  /** Par qui elle a été déclarée, ou `null` si on ne l'a jamais su. */
  get declaredVia(): CompanyDeclarationChannel | null {
    return this.declaredViaValue;
  }

  /** Qui l'a ouverte et qui la suit (`plan-suivi-commercial.md`, § 3.1). */
  get opening(): CompanyOpening {
    return this.openingValue;
  }

  get raisonSociale(): string {
    return this.raisonSocialeValue;
  }

  get enseigne(): string {
    return this.enseigneValue;
  }

  get formeJuridique(): string {
    return this.formeJuridiqueValue;
  }

  /** Le SIRET, ou `null` tant qu'on ne l'a pas. */
  get siret(): Siret | null {
    return this.registrationValue.siret;
  }

  /** Les 14 chiffres, ou la chaîne vide — la forme que la persistance attend. */
  get siretDigits(): string {
    return this.registrationValue.siretDigits;
  }

  /** Le SIREN, ou `null` tant qu'on ne l'a pas. */
  get siren(): Siren | null {
    return this.registrationValue.siren;
  }

  /** Les 9 chiffres, ou la chaîne vide. */
  get sirenDigits(): string {
    return this.registrationValue.sirenDigits;
  }

  /** Vrai quand forme juridique **et** SIRET sont là : de quoi facturer. */
  get hasLegalIdentity(): boolean {
    return this.raisonSocialeValue !== "" && this.formeJuridiqueValue !== "" && this.siret !== null;
  }

  /**
   * **Complète** l'identité légale laissée en suspens à l'ouverture.
   *
   * On comble un trou, on ne réécrit pas : un champ déjà renseigné est ignoré,
   * silencieusement. Le SIRET identifie un établissement — le changer ferait
   * d'une société une autre, sous la même référence client, avec son historique
   * de commandes. Corriger une faute de frappe est une opération à part, qui
   * devra s'assumer comme telle.
   */
  completeLegalIdentity(input: {
    raisonSociale: string;
    formeJuridique: string;
    siret: string;
    siren: string;
  }): void {
    // La paire d'abord : si elle refuse, rien d'autre n'a bougé.
    this.registrationValue = this.registrationValue.complete(input.siret, input.siren);
    if (this.raisonSocialeValue === "") {
      this.raisonSocialeValue = optional(input.raisonSociale, "Raison sociale");
    }
    if (this.formeJuridiqueValue === "") {
      this.reviseLegalForm(input.formeJuridique);
    }
  }

  /**
   * **Corrige** l'identité légale — l'opération que `completeLegalIdentity`
   * annonçait sans la fournir.
   *
   * Elle réécrit, y compris le SIRET, et c'est assumé : une faute de frappe
   * saisie au comptoir restait gravée, et le compte portait une identité fausse
   * pour toujours. Ce que le commentaire d'à côté protège — « changer le SIRET
   * fait d'une société une autre » — reste vrai ; c'est pourquoi ceci n'est PAS
   * offert au client sur sa propre société, seulement au back-office, où
   * l'on sait ce qu'on répare et où le geste laisse une trace.
   *
   * Un champ **vide** ne réécrit rien : corriger la forme juridique ne doit pas
   * effacer un SIRET qu'on n'a pas retapé.
   */
  correctLegalIdentity(input: {
    raisonSociale: string;
    formeJuridique: string;
    siret: string;
    siren: string;
  }): void {
    // Un SIRET envoyé sans SIREN recalcule le SIREN (cf. `LegalRegistration.correct`).
    this.registrationValue = this.registrationValue.correct(input.siret, input.siren);
    if (input.raisonSociale.trim() !== "") {
      this.raisonSocialeValue = optional(input.raisonSociale, "Raison sociale");
    }
    if (input.formeJuridique.trim() !== "") {
      this.reviseLegalForm(input.formeJuridique);
    }
  }

  /**
   * Le seul passage qui réécrit la forme d'une société existante : la nature
   * (entreprise ou organisme public) se fige dès que le compte n'est plus en
   * attente.
   *
   * @throws {CompanyPublicNatureFrozenError}
   */
  private reviseLegalForm(raw: string): void {
    const next = legalForm(raw);
    ensurePublicNatureKept({
      companyId: this.identityId ?? "",
      status: this.statusValue,
      before: this.formeJuridiqueValue,
      after: next,
    });
    this.formeJuridiqueValue = next;
  }

  /** La forme juridique est-elle celle d'un organisme public (facturé par Chorus Pro) ? */
  get isPublic(): boolean {
    return isPublicFormeJuridique(this.formeJuridiqueValue);
  }

  /**
   * La fiche Chorus Pro relevée pour cette société. Seul un organisme public
   * en a une : sur une autre forme, elle ne routerait aucune facture et
   * laisserait croire qu'elle le fait.
   *
   * @throws {ChorusRoutingNotPublicError} la forme juridique n'est pas publique.
   * @throws {InvalidChorusRoutingError} la fiche est mal formée.
   */
  recordChorusRouting(input: ChorusRoutingInput, checkedBy: StaffTrace): ChorusRouting {
    if (!this.isPublic) {
      throw new ChorusRoutingNotPublicError(this.identityId ?? "");
    }
    return ChorusRouting.record(input, checkedBy);
  }

  /**
   * La correction d'identité du back-office : légale d'abord, puis souple —
   * la TVA se compare au SIREN que la première vient de poser.
   *
   * @returns `false` quand l'identité relue est celle d'avant : rien n'a changé.
   */
  correctIdentity(input: {
    raisonSociale: string;
    formeJuridique: string;
    siret: string;
    siren: string;
    enseigne: string;
    vatNumber: string;
  }): boolean {
    const before = this.identityFingerprint();
    this.correctLegalIdentity(input);
    this.editSoftIdentity(input);
    return this.identityFingerprint() !== before;
  }

  private identityFingerprint(): string {
    return JSON.stringify([
      this.raisonSocialeValue,
      this.formeJuridiqueValue,
      this.siretDigits,
      this.sirenDigits,
      this.enseigneValue,
      this.vatNumberValue,
    ]);
  }

  get vatNumber(): string {
    return this.vatNumberValue;
  }

  get contact(): CompanyContact | null {
    return this.contactValue;
  }

  /**
   * Rattache le **détenteur** d'un compte qui n'en avait pas encore.
   *
   * Distinct de `changePrimaryContact` (qui remplace) parce que ce n'est pas le
   * même acte : ici on comble un vide laissé ouvert à dessein, et l'agrégat
   * refuse d'écraser un détenteur en place — un second détenteur ne se crée pas
   * par inadvertance, il se décide.
   *
   * @throws {CompanyAlreadyHasOwnerError} un détenteur est déjà rattaché.
   */
  attachHolder(contact: CompanyContact): void {
    this.ensureAdmitsMembers();
    if (this.contactValue !== null) {
      throw new CompanyAlreadyHasOwnerError(this.identityId ?? "");
    }
    this.contactValue = contact;
  }

  /**
   * Confie la détention à une **autre personne** : le contact principal devient
   * celui du nouveau détenteur, adresse comprise.
   *
   * Distinct de `changePrimaryContact`, qui corrige les coordonnées de la même
   * personne : l'adresse du détenteur est son adresse de connexion, et en
   * changer, c'est donner l'espace au compte de cette adresse. Ce geste-ci
   * accompagne donc toujours le transfert du rattachement `owner` ; il ne
   * compare pas l'ancienne adresse de la fiche, qui peut déjà être celle de la
   * cible quand la fiche a divergé du compte.
   *
   * @throws {CounterAccountHasNoMembersError} un compte comptoir n'a pas de membres.
   * @throws {CompanyHasNoHolderError} aucun détenteur à remplacer : le rattacher.
   */
  transferHolder(contact: CompanyContact): void {
    this.ensureAdmitsMembers();
    if (this.contactValue === null) {
      throw new CompanyHasNoHolderError(this.identityId ?? "");
    }
    this.contactValue = contact;
  }

  /**
   * Édite l'identité **souple** (enseigne + TVA). L'identité légale reste figée.
   *
   * Le numéro de TVA est contrôlé ({@link normalizedVatNumber}) et comparé au
   * SIREN de la société : à appeler APRÈS l'identité légale d'un même geste,
   * pour comparer au SIREN qu'il vient de poser.
   *
   * @throws {InvalidVatNumberError}
   * @throws {VatSirenMismatchError}
   */
  editSoftIdentity(input: { enseigne: string; vatNumber: string }): void {
    // Renvoyé tel quel (le formulaire renvoie tout), le numéro n'est pas
    // revérifié : un numéro d'avant le contrôle ne bloque pas une correction
    // d'enseigne. Il est en revanche toujours comparé au SIREN, qu'un SIRET
    // posé dans le même geste vient peut-être de fixer.
    const vatNumber = this.vatNumberChangedBy(input.vatNumber)
      ? normalizedVatNumber(input.vatNumber)
      : this.vatNumberValue;
    ensureVatMatchesSiren(compactVat(vatNumber), this.sirenDigits);
    this.enseigneValue = optional(input.enseigne, "Enseigne");
    this.vatNumberValue = vatNumber;
  }

  /**
   * La même édition, **par un membre** depuis son espace : une fois la société
   * sortie de l'attente, son numéro de TVA est figé — il a été contrôlé à
   * l'activation et part sur les factures. Seul le back-office le corrige
   * ({@link editSoftIdentity}).
   *
   * @throws {VatNumberFrozenError} le numéro change sur une société activée.
   */
  editSoftIdentityAsMember(input: { enseigne: string; vatNumber: string }): void {
    if (this.vatNumberChangedBy(input.vatNumber) && this.statusValue !== "pending") {
      throw new VatNumberFrozenError(this.identityId ?? "");
    }
    this.editSoftIdentity(input);
  }

  /** Le numéro saisi diffère-t-il du numéro gardé, espaces, points et casse mis à part ? */
  private vatNumberChangedBy(raw: string): boolean {
    return compactVat(raw) !== compactVat(this.vatNumberValue);
  }

  get nafCode(): string {
    return this.nafCodeValue;
  }

  /**
   * Attribue le code NAF **résolu depuis le SIRET** (via l'API entreprises).
   * Attribution technique, pas une saisie utilisateur : vide = « on ne sait pas »
   * (on n'écrase pas une valeur connue par un échec de résolution — géré en amont).
   */
  assignNaf(naf: string): void {
    this.nafCodeValue = optional(naf, "Code NAF");
  }

  /**
   * Remplace le contact **principal** (toujours présent — jamais supprimé).
   *
   * L'adresse du détenteur est son adresse de connexion : ce geste corrige la
   * personne, il ne déplace pas son accès. Il refuse donc une adresse autre
   * que celle du **compte** détenteur (`holderAccountEmail`, `users.email` du
   * membre `owner`), comparée sur la forme normalisée — une casse ou un blanc
   * ne sont pas un changement. On compare au compte et non à la fiche : une
   * fiche divergente, pré-remplie depuis le compte, ne doit pas prendre un
   * refus sans que rien n'ait changé. Sans compte détenteur (`null` : compte
   * comptoir, détenteur pas encore rattaché), l'adresse reste éditable.
   *
   * @returns `false` quand les coordonnées sont déjà celles-là : rien n'a changé.
   * @throws {CompanyHasNoHolderError} aucun détenteur sur la fiche.
   * @throws {HolderEmailChangeRequiresTransferError} l'adresse diffère du compte.
   */
  changePrimaryContact(contact: CompanyContact, holderAccountEmail: string | null): boolean {
    if (movesHolderEmail(contact, holderAccountEmail)) {
      throw new HolderEmailChangeRequiresTransferError(this.identityId ?? "");
    }
    return this.replacePrimaryContact(contact);
  }

  /**
   * La même correction, **par un membre** depuis son espace : la sortie n'est
   * pas le transfert (un geste du staff), c'est le détenteur qui change sa
   * propre adresse dans « Mes informations ».
   *
   * @throws {CompanyHasNoHolderError}
   * @throws {HolderEmailChangedByMemberError} l'adresse diffère du compte.
   */
  changePrimaryContactAsMember(
    contact: CompanyContact,
    holderAccountEmail: string | null,
  ): boolean {
    if (movesHolderEmail(contact, holderAccountEmail)) {
      throw new HolderEmailChangedByMemberError(this.identityId ?? "");
    }
    return this.replacePrimaryContact(contact);
  }

  private replacePrimaryContact(contact: CompanyContact): boolean {
    // On **corrige** un détenteur, on ne le crée pas : le désigner ouvre un
    // accès, et ce geste-là ne le fait pas. Sans ce refus, « modifier le
    // détenteur » sur une société qui n'en a pas posait un nom en fiche sans
    // donner la clé de l'espace — un détenteur affiché, incapable d'entrer.
    if (this.contactValue === null) {
      throw new CompanyHasNoHolderError(this.identityId ?? "");
    }
    if (sameContact(contactSnapshotOf(this.contactValue), contactSnapshotOf(contact))) {
      return false;
    }
    this.contactValue = contact;
    return true;
  }

  /** Les crédits accordés — vide veut dire « paie à la commande », comme tout le monde. */
  get grantedTerms(): readonly DeferredTerm[] {
    return this.grantedTermsValue;
  }

  get requestedTerm(): DeferredTerm | null {
    return this.requestedTermValue;
  }

  /**
   * Cette société règle-t-elle **au compte** ?
   *
   * Dès qu'un crédit est accordé, c'est le régime négocié, donc le défaut. Le
   * client garde la possibilité de payer une commande ponctuelle par carte —
   * mais c'est lui qui le demande, commande par commande.
   *
   * Un prélèvement **bloqué** suspend le régime sans retirer le crédit.
   */
  settlesOnAccount(): boolean {
    return this.grantedTermsValue.length > 0 && this.directDebitBlockValue === null;
  }

  /** Le blocage du prélèvement en cours, ou `null`. */
  get directDebitBlock(): DirectDebitBlock | null {
    return this.directDebitBlockValue;
  }

  /**
   * **Bloque le prélèvement** : les commandes à venir se règlent par carte. Le
   * crédit accordé n'est pas touché — débloquer le rend tel quel.
   *
   * @throws {DirectDebitAlreadyBlockedError} déjà bloqué : on n'écrase pas la
   * raison et l'auteur du premier blocage.
   * @throws {NoDirectDebitToBlockError} aucun crédit accordé : ce client paie
   * déjà par carte.
   * @throws {PublicPayerDirectDebitBlockRefusedError} un organisme public n'est
   * jamais prélevé, et le blocage le renverrait à la carte.
   */
  blockDirectDebit(reason: string, at: Date, by: string): void {
    if (this.isPublic) {
      throw new PublicPayerDirectDebitBlockRefusedError(this.identityId ?? "");
    }
    if (this.directDebitBlockValue !== null) {
      throw new DirectDebitAlreadyBlockedError(this.identityId ?? "");
    }
    if (this.grantedTermsValue.length === 0) {
      throw new NoDirectDebitToBlockError(this.identityId ?? "");
    }
    this.directDebitBlockValue = DirectDebitBlock.impose(reason, at, by);
  }

  /**
   * **Débloque le prélèvement** : le crédit accordé redevient le régime.
   *
   * @throws {DirectDebitNotBlockedError} rien n'était bloqué.
   */
  unblockDirectDebit(): void {
    if (this.directDebitBlockValue === null) {
      throw new DirectDebitNotBlockedError(this.identityId ?? "");
    }
    this.directDebitBlockValue = null;
  }

  /**
   * Le client **demande** un crédit (il ne se l'accorde jamais lui-même).
   * Demander un terme **déjà accordé** revient à retirer la demande : il n'y a
   * alors rien « en attente » à afficher.
   */
  requestTerm(term: DeferredTerm | null): boolean {
    const alreadyGranted = term !== null && this.grantedTermsValue.includes(term);
    const requested = alreadyGranted ? null : term;
    if (requested === this.requestedTermValue) {
      return false;
    }
    this.requestedTermValue = requested;
    return true;
  }

  /**
   * Le **staff** accorde l'ensemble des crédits (Porte B) et **solde** la
   * demande en cours — il a tranché, il n'y a plus rien en attente.
   *
   * On reçoit l'ensemble complet plutôt qu'un ajout : l'écran montre des
   * interrupteurs, et deux clics rapides ne doivent pas laisser la fiche et la
   * base en désaccord. Les doublons sont écartés — accorder deux fois le même
   * crédit n'a pas de sens.
   *
   * @returns `false` quand ces crédits sont déjà accordés et qu'aucune demande
   * n'attend : rien n'a changé.
   * @throws {PublicPayerTermsRequiredError} retirer le compte d'un organisme
   * public qui l'a : il ne règle qu'au compte.
   */
  grantTerms(terms: readonly DeferredTerm[]): boolean {
    const granted = [...new Set(terms)];
    if (this.isPublic && granted.length === 0 && this.grantedTermsValue.length > 0) {
      throw new PublicPayerTermsRequiredError(this.identityId ?? "");
    }
    const sameTerms =
      granted.length === this.grantedTermsValue.length &&
      granted.every((term) => this.grantedTermsValue.includes(term));
    if (sameTerms && this.requestedTermValue === null) {
      return false;
    }
    this.grantedTermsValue = granted;
    this.requestedTermValue = null;
    // Plus aucun crédit, plus rien à bloquer : garder le blocage laisserait un
    // blocage fantôme, qui ressurgirait au prochain octroi sans que personne
    // ne l'ait redécidé.
    if (this.grantedTermsValue.length === 0) {
      this.directDebitBlockValue = null;
    }
    return true;
  }

  /** Comment ce client est servi d'habitude. */
  get fulfillmentPreference(): FulfillmentPreferenceView {
    return this.preferenceValue;
  }

  /**
   * Pose la **préférence d'acheminement** — un point de départ pour la commande,
   * pas une contrainte : le client peut toujours en changer au panier.
   *
   * L'invariant tenu ici : le pointeur qui ne concerne pas la méthode choisie est
   * **effacé**. Garder l'adresse de livraison d'un client passé au retrait la
   * ferait ressurgir des mois plus tard, au moment où quelqu'un rebasculerait la
   * méthode — avec une adresse que plus personne n'a validée entre-temps.
   *
   * Les deux pointeurs restent facultatifs : `null` veut dire « le défaut du
   * moment », et c'est plus juste que de figer l'adresse par défaut actuelle.
   *
   * @returns `false` quand la préférence est déjà celle-là : rien n'a changé.
   */
  preferFulfillment(preference: FulfillmentPreferenceView): boolean {
    const next: FulfillmentPreferenceView = {
      method: preference.method,
      pickupAddressId: preference.method === "pickup" ? preference.pickupAddressId : null,
      deliveryAddressId: preference.method === "delivery" ? preference.deliveryAddressId : null,
      // Le socle de signature ne dépend PAS de la méthode : il tient même quand
      // le client bascule au retrait, parce qu'il redeviendra vrai au retour.
      signatureRequired: preference.signatureRequired,
    };
    const current = this.preferenceValue;
    if (
      next.method === current.method &&
      next.pickupAddressId === current.pickupAddressId &&
      next.deliveryAddressId === current.deliveryAddressId &&
      next.signatureRequired === current.signatureRequired
    ) {
      return false;
    }
    this.preferenceValue = next;
    return true;
  }

  /** L'extrait déposé et son éventuelle certification, ou `null`. */
  get kbis(): KbisDeposit | null {
    return this.kbisValue;
  }

  /**
   * Enregistre l'extrait déposé.
   *
   * **Un remplacement décertifie**, et ce n'est pas une ligne de code ici : le
   * dépôt neuf n'a simplement pas de certification. La règle a cessé d'être un
   * geste (« remettre quatre colonnes à null ») pour devenir une propriété.
   *
   * L'appelant a déjà rangé le fichier dans le stockage objet — cet agrégat ne
   * connaît qu'une clé.
   */
  depositKbis(file: KbisFile): void {
    this.kbisValue = KbisDeposit.deposit(file);
  }

  /**
   * Pose la certification : un agent a ouvert l'extrait, l'a comparé à ce qui
   * est enregistré, et engage sa parole.
   *
   * @throws {KbisNotFoundError} aucun extrait déposé. Certifier « à blanc »
   * produirait un compte dont personne n'a jamais vu les papiers — exactement ce
   * que la certification est censée empêcher. La garde était dans le handler,
   * qui lisait la présence du fichier par un port de LECTURE avant d'écrire en
   * aveugle ; une vue ne garantit rien, l'agrégat si.
   */
  certifyKbis(certification: KbisCertification): void {
    if (this.kbisValue === null) {
      throw new KbisNotFoundError(this.identityId ?? "");
    }
    this.kbisValue = this.kbisValue.certify(certification);
  }

  /**
   * Retire la certification sans toucher au fichier, **et sans toucher au
   * compte** : plus aucun retrait ne suspend (décision commerciale assumée).
   *
   * Idempotent, y compris sans extrait : décertifier ce qui ne l'est pas ne fait
   * rien, et ne se refuse pas — un refus obligerait l'appelant à distinguer deux
   * situations qui mènent au même état.
   *
   * @returns `false` quand rien n'était certifié : rien n'a changé.
   */
  revokeKbisCertification(): boolean {
    if (this.kbisValue === null || !this.kbisValue.certified) {
      return false;
    }
    this.kbisValue = this.kbisValue.revoke();
    return true;
  }

  get status(): CompanyStatus {
    return this.statusValue;
  }

  /** Ce qui a coupé l'accès — `null` hors suspension. */
  get suspensionCause(): SuspensionCause | null {
    return this.suspensionCauseValue;
  }

  /**
   * **Active** la société (activation commerciale explicite) : `pending → active`
   * + pose l'horodatage. Ne porte QUE la transition d'état ; la **complétude des
   * pièces** (TVA/KBIS/adresses, selon les settings) est une policy vérifiée en
   * amont par le cas d'usage — elle croise plusieurs tables, hors de cet agrégat.
   * Refuse toute société qui n'est pas `pending` (déjà active, suspendue, close).
   *
   * Un organisme public (forme juridique publique) sort de l'activation au
   * compte, sans blocage : il ne règle jamais autrement.
   */
  activate(
    activatedAt: Date,
    reachable: boolean,
    by: StaffTrace,
    billingCarrier: Company | null = null,
  ): void {
    // **Un numéro pour la livraison.** Le livreur qui cherche une porte a besoin
    // d'appeler quelqu'un ; un compte actif sans aucun numéro joignable, c'est
    // une commande qui repart au dépôt. « Au moins un interlocuteur », et pas
    // « le détenteur » : c'est souvent le responsable réception qui a le numéro
    // utile, et exiger celui du gérant bloquerait un dossier complet par
    // ailleurs.
    if (!reachable) {
      throw new CompanyActivationBlockedError(
        this.identityId ?? "",
        ["telephone"],
        "Aucun numéro de téléphone : un livreur doit pouvoir joindre quelqu'un.",
      );
    }
    // Sans détenteur, l'espace n'a personne à qui s'ouvrir : le compte serait
    // actif et sa porte murée. S'ouvrir sans est légitime (l'adresse arrive
    // ensuite) ; le rester au moment de devenir client ne l'est pas.
    // Un sous-compte qui suit `billing` d'un principal ACTIF n'a ni identité
    // légale ni détenteur propres à fournir : il est facturé au nom du
    // principal (sous-comptes §2.1 bis). Le principal est lu par le
    // handler sous le verrou de la hiérarchie.
    const carried = this.isLegallyCarriedBy(billingCarrier);
    if (this.contactValue === null && !carried) {
      throw new CompanyActivationBlockedError(
        this.identityId ?? "",
        ["detenteur"],
        "Aucun détenteur rattaché : personne ne pourrait se connecter à cet espace.",
      );
    }
    // L'identité légale, elle, EST de cet agrégat — et sans elle on ne peut pas
    // facturer. Un compte s'ouvre sans papiers ; il ne devient pas client sans.
    if (!this.hasLegalIdentity && !carried) {
      throw new CompanyActivationBlockedError(
        this.identityId ?? "",
        ["identite_legale"],
        billingCarrier === null
          ? "Raison sociale, forme juridique et SIRET sont nécessaires pour activer un compte."
          : "Ce sous-compte est facturé au nom de son compte principal, qui n'est pas actif : activez d'abord le compte principal, ou renseignez son propre SIRET.",
      );
    }
    // Un compte ouvert au comptoir s'active directement quand le verdict
    // d'activation est vert (`plan-comptes-du-comptoir.md`, § 3.1).
    if (this.statusValue !== "pending" && this.statusValue !== "counter_opened") {
      throw new CompanyActivationBlockedError(
        this.identityId ?? "",
        [],
        "Seul un compte en attente ou ouvert au comptoir peut être activé.",
      );
    }
    this.statusValue = "active";
    this.activatedAtValue = activatedAt;
    this.activatedByValue = by;
    this.activationModeValue = "manual";
    // Un site porté règle avec son principal : il n'ouvre jamais son propre
    // crédit, même de forme publique — sans quoi la boutique lui proposerait
    // un compte que personne ne lui a accordé.
    if (this.isPublic && !carried) {
      this.openPublicAccount();
    }
  }

  /**
   * **Active un site porté** par son principal : il suit sa facturation, le
   * principal est actif, et le site est joignable. Il n'a alors rien d'autre à
   * fournir — son identité légale, son détenteur et son règlement sont ceux du
   * principal (`sous-comptes.md` § 2.1 bis) — et le clic « Activer » ne
   * contrôlerait rien de plus. Le geste de l'équipe qui rend ces conditions
   * vraies l'active donc, et `by` est son auteur.
   *
   * Ne lève jamais : hors des conditions, rien ne change et la réponse est
   * `false`, car le geste qui l'appelle (créer un site, saisir un numéro…) ne
   * doit pas échouer pour autant. Seul un compte `pending` s'y prête : un
   * compte du comptoir suit sa propre conversion, à la différence de
   * {@link activate}. Il n'ouvre jamais de crédit propre.
   *
   * @returns `true` si le site vient de passer actif.
   */
  activateAsCarried(
    activatedAt: Date,
    reachable: boolean,
    carrier: Company | null,
    by: StaffTrace,
  ): boolean {
    // Un site supprimé (archivé) sort des listes : rien ne le rouvre en douce.
    if (
      this.statusValue !== "pending" ||
      this.deletionValue !== null ||
      !reachable ||
      !this.isLegallyCarriedBy(carrier)
    ) {
      return false;
    }
    this.statusValue = "active";
    this.activatedAtValue = activatedAt;
    this.activatedByValue = by;
    this.activationModeValue = "carried";
    return true;
  }

  /** La forme de la dernière activation, ou `null` (jamais, ou avant la colonne). */
  get activationMode(): ActivationMode | null {
    return this.activationModeValue;
  }

  /**
   * Un organisme public règle au compte, par virement, dès l'activation : le
   * système lui pose ce qu'un pro reçoit du staff. Un blocage posé pendant
   * l'attente tombe — il n'a pas de sens pour qui n'est jamais prélevé.
   */
  private openPublicAccount(): void {
    this.grantedTermsValue = [PUBLIC_PAYER_TERM];
    this.requestedTermValue = null;
    this.directDebitBlockValue = null;
  }

  /**
   * Le principal porte-t-il l'identité légale de ce compte ? Oui seulement si
   * c'est SON principal, et qu'il est actif.
   */
  private isLegallyCarriedBy(carrier: Company | null): boolean {
    return (
      carrier !== null &&
      carrier.identityId !== null &&
      carrier.identityId === this.parentCompanyId &&
      carrier.statusValue === "active"
    );
  }

  /** Le compte principal dont celui-ci est un sous-compte, ou `null`. */
  get parentCompanyId(): string | null {
    return this.hierarchyValue.parentCompanyId;
  }

  /** Principal, sous-comptes, compte de groupe. */
  get hierarchy(): HierarchyPlace {
    return this.hierarchyValue;
  }

  /**
   * Fait de ce compte un sous-compte de `parent`. Les deux sont lus sous le
   * verrou consultatif de la hiérarchie ; les règles de profondeur sont
   * celles de {@link HierarchyPlace.attachTo}.
   */
  attachTo(parent: Company): void {
    if (parent.identityId === null) {
      throw new UnsavedParentCompanyError();
    }
    // Un compte supprimé n'entre dans aucune hiérarchie : ni comme site, ni
    // comme principal (un principal supprimé n'a pas de sites).
    if (this.deletionValue !== null) {
      throw new DeletedCompanyCannotBeAttachedError(this.identityId ?? "");
    }
    if (parent.deletionValue !== null) {
      throw new DeletedPrincipalCannotReceiveSitesError(parent.identityId);
    }
    this.hierarchyValue = this.hierarchyValue.attachTo(
      this.identityId,
      parent.identityId,
      parent.hierarchyValue,
    );
  }

  /**
   * Détache du principal. Les périodes de suivi se ferment à côté, dans
   * `SubAccountFollows` : elles sont un autre agrégat.
   */
  detachFromParent(): void {
    this.hierarchyValue = this.hierarchyValue.detach(this.identityId);
  }

  /**
   * **Confie le suivi commercial** de la fiche à une personne de l'équipe, ou
   * le retire (`null`). Un site n'a pas de suiveur : le suivi commercial est
   * celui de son principal, et un site suivi apparaîtrait comme une
   * acquisition qu'il n'est pas.
   *
   * L'existence et l'activité de la personne se jugent dans l'annuaire, hors
   * de l'agrégat ; ici, la forme seule.
   *
   * @returns `false` quand le suiveur est déjà celui-là : rien à écrire, rien à journaliser.
   * @throws {SiteHasNoFollowerError} la société est un site.
   * @throws {InvalidFollowerError} l'identifiant est blanc.
   */
  assignFollower(staffUserId: string | null): boolean {
    if (this.hierarchyValue.parentCompanyId !== null) {
      throw new SiteHasNoFollowerError(this.identityId ?? "", this.hierarchyValue.parentCompanyId);
    }
    const follower = staffUserId === null ? null : staffUserId.trim();
    if (follower === "") {
      throw new InvalidFollowerError();
    }
    if (follower === this.openingValue.followerStaffId) {
      return false;
    }
    this.openingValue = this.openingValue.withFollower(follower);
    return true;
  }

  /** Coche ou décoche « Compte de groupe, sans livraison » (§4). */
  markGroupWithoutDelivery(enabled: boolean): void {
    this.hierarchyValue = this.hierarchyValue.markGroupWithoutDelivery(this.identityId, enabled);
  }

  /**
   * **Suspend** le compte : il existe encore, il n'achète plus. Seul un compte
   * `active` se suspend — suspendre ce qui n'a jamais été ouvert ne veut rien
   * dire, et suspendre un compte résilié le rouvrirait à moitié.
   */
  suspend(cause: SuspensionCause): void {
    this.requireStatus("active", "Seul un compte actif peut être suspendu.");
    this.statusValue = "suspended";
    this.suspensionCauseValue = cause;
  }

  /**
   * **Réactive** un compte suspendu. Rien d'autre ne se réactive — et la cause
   * tombe avec la suspension : un compte actif ne traîne pas le motif de la
   * dernière coupure, sans quoi la prochaine reprise automatique s'appuierait sur
   * une raison périmée.
   */
  reactivate(): void {
    this.requireStatus("suspended", "Seul un compte suspendu peut être réactivé.");
    this.statusValue = "active";
    this.suspensionCauseValue = null;
  }

  /**
   * **Résilie** le compte — état **terminal**. Ni un compte déjà résilié ni un
   * compte jamais activé ne s'y prêtent : on ne clôt que ce qui a été ouvert, et
   * une résiliation ne se défait pas. Reprendre la relation, c'est rouvrir un
   * compte, pas ressusciter celui-là.
   */
  terminate(): void {
    if (!TERMINABLE.has(this.statusValue)) {
      throw new CompanyStatusTransitionError(
        this.identityId ?? "",
        this.statusValue,
        "Seul un compte actif, suspendu ou ouvert au comptoir peut être résilié.",
      );
    }
    this.statusValue = "terminated";
  }

  /**
   * **Convertit** un compte ouvert au comptoir en compte en attente : le
   * commerce a complété la fiche, le parcours d'activation normal reprend.
   * Il exige ce qui rend l'encours facturable — l'identité légale (SIRET
   * compris) et l'adresse de facturation, que le handler lit à côté.
   *
   * Pour activer directement, c'est {@link activate} qu'on appelle.
   *
   * @throws {CompanyStatusTransitionError} le compte n'est pas ouvert au comptoir.
   * @throws {CounterAccountConversionBlockedError} une pièce manque.
   */
  convertFromCounter(hasBillingAddress: boolean): void {
    if (this.statusValue !== "counter_opened") {
      throw new CompanyStatusTransitionError(
        this.identityId ?? "",
        this.statusValue,
        "Seul un compte ouvert au comptoir se convertit.",
      );
    }
    const missing = [
      ...(this.hasLegalIdentity ? [] : ["identite_legale"]),
      ...(hasBillingAddress ? [] : ["adresse_facturation"]),
    ];
    if (missing.length > 0) {
      throw new CounterAccountConversionBlockedError(this.identityId ?? "", missing);
    }
    this.statusValue = "pending";
  }

  /**
   * Refuse un accès client sur un compte ouvert au comptoir : il n'a pas
   * d'espace avant conversion.
   *
   * @throws {CounterAccountHasNoMembersError}
   */
  ensureAdmitsMembers(): void {
    if (this.statusValue === "counter_opened") {
      throw new CounterAccountHasNoMembersError(this.identityId ?? "");
    }
  }

  /** La suppression en cours, ou `null` : le compte est dans les listes. */
  get deletionRecord(): CompanyDeletion | null {
    return this.deletionValue;
  }

  /**
   * **Supprime** le compte (« Supprimer le compte ») : une suppression douce, rien n'est
   * effacé et le statut ne bouge pas. Réservé à un compte qui n'a jamais
   * commandé — dans aucun sens : un compte qui a servi se résilie, il ne
   * disparaît pas des listes. Un site se détache d'abord de son principal, et
   * un principal attend que ses sites soient détachés.
   *
   * `hasOrders` est lu par l'appelant chez le propriétaire des commandes, sous
   * le verrou de la ligne `companies` ; les sites, sous le verrou de la
   * hiérarchie (`AccountHierarchyLock`).
   *
   * @throws {CompanyAlreadyDeletedError} déjà supprimé : le premier motif reste.
   * @throws {SiteCannotBeDeletedError} un site rattaché à un principal.
   * @throws {PrincipalWithSitesCannotBeDeletedError} un principal qui a des sites.
   * @throws {CompanyHasOrdersError} le compte a des commandes.
   * @throws {InvalidDeletionReasonError} motif vide ou trop long.
   */
  delete(input: {
    readonly at: Date;
    readonly byStaffId: string | null;
    readonly byName: string | null;
    readonly reason: string;
    readonly hasOrders: boolean;
  }): void {
    const id = this.identityId ?? "";
    if (this.deletionValue !== null) {
      throw new CompanyAlreadyDeletedError(id);
    }
    if (this.hierarchyValue.parentCompanyId !== null) {
      throw new SiteCannotBeDeletedError(id);
    }
    if (this.hierarchyValue.hasSubAccounts) {
      throw new PrincipalWithSitesCannotBeDeletedError(id);
    }
    if (input.hasOrders) {
      throw new CompanyHasOrdersError(id);
    }
    this.deletionValue = CompanyDeletion.record(input);
  }

  /**
   * **Restaure** un compte supprimé : il revient dans les listes, avec le statut
   * qu'il avait — la suppression ne l'a pas touché.
   *
   * @throws {CompanyNotDeletedError} le compte n'est pas supprimé.
   */
  restore(): void {
    if (this.deletionValue === null) {
      throw new CompanyNotDeletedError(this.identityId ?? "");
    }
    this.deletionValue = null;
  }

  private requireStatus(expected: CompanyStatus, message: string): void {
    if (this.statusValue !== expected) {
      throw new CompanyStatusTransitionError(this.identityId ?? "", this.statusValue, message);
    }
  }

  /**
   * Le nom sous lequel elle se reconnaît : l'enseigne, à défaut la raison
   * sociale. C'est ce qu'affichent les écrans — la raison sociale, elle, ne sert
   * qu'aux documents légaux.
   */
  displayName(): string {
    return this.enseigneValue === "" ? this.raisonSocialeValue : this.enseigneValue;
  }

  /** Sérialise les champs **mutables** pour l'adaptateur (identité souple + contact + termes). */
  toPersistence(): CompanySoftState {
    return {
      enseigne: this.enseigneValue,
      raisonSociale: this.raisonSocialeValue,
      formeJuridique: this.formeJuridiqueValue,
      siret: this.siretDigits,
      siren: this.sirenDigits,
      vatNumber: this.vatNumberValue,
      contact: serializeContact(this.contactValue),
      grantedTerms: this.grantedTermsValue,
      requestedTerm: this.requestedTermValue,
      fulfillmentPreference: this.preferenceValue,
      status: this.statusValue,
      activatedAt: this.activatedAtValue,
      activatedBy: this.activatedByValue,
      activationMode: this.activationModeValue,
      suspensionCause: this.suspensionCauseValue,
      nafCode: this.nafCodeValue,
      kbis: this.kbisValue,
      directDebitBlock: this.directDebitBlockValue,
      hierarchyChange: this.hierarchyChanged()
        ? {
            parentCompanyId: this.hierarchyValue.parentCompanyId,
            groupWithoutDelivery: this.hierarchyValue.groupWithoutDelivery,
          }
        : null,
      statusChange:
        this.identityId === null || this.statusValue !== this.loadedStatus
          ? { status: this.statusValue }
          : null,
      followedByStaffId: this.openingValue.followerStaffId,
      deletion: this.deletionValue,
    };
  }
}

/**
 * Aplatit le détenteur pour les colonnes de `companies`, ou rend `null`.
 *
 * L'adaptateur choisit ce qu'il écrit dans des colonnes non nulles ; le domaine,
 * lui, ne fabrique pas un contact aux champs vides pour faire plaisir au schéma.
 */
function serializeContact(contact: CompanyContact | null): CompanySoftState["contact"] {
  if (contact === null) {
    return null;
  }
  return {
    firstName: contact.firstName.value,
    lastName: contact.lastName.value,
    fonction: contact.fonction,
    email: contact.email.value,
    phone: contact.phone.value,
  };
}

/** Texte obligatoire, normalisé (espaces réduits). */
function required(raw: string, field: string): string {
  const trimmed = collapse(raw);
  if (trimmed === "") {
    throw new InvalidCompanyIdentityError(field, "obligatoire");
  }
  return capped(trimmed, field);
}

/** Texte facultatif : vide autorisé, borné sinon. */
/**
 * Une forme juridique saisie, ou la chaîne vide. Le texte reconnu est gardé
 * tel quel (le stock d'avant la liste fermée l'est aussi) ; ce que
 * `toLegalForm` ne reconnaît pas est refusé.
 *
 * @throws {InvalidLegalFormError}
 */
function legalForm(raw: string): string {
  const value = optional(raw, "Forme juridique");
  if (value !== "" && toLegalForm(value) === null) {
    throw new InvalidLegalFormError(raw);
  }
  return value;
}

/** Un numéro de TVA sans espaces, points ni tirets, en capitales : pour comparer, pas pour valider. */
function compactVat(raw: string): string {
  return raw.replace(/[\s.-]/gu, "").toUpperCase();
}

/** Le numéro de TVA d'une société qui naît, contrôlé contre le SIREN déclaré avec elle. */
function declaredVatNumber(raw: string, rawSiret: string, rawSiren: string): string {
  const vatNumber = normalizedVatNumber(raw);
  ensureVatMatchesSiren(vatNumber, LegalRegistration.declare(rawSiret, rawSiren).sirenDigits);
  return vatNumber;
}

function optional(raw: string, field: string): string {
  const trimmed = collapse(raw);
  return trimmed === "" ? "" : capped(trimmed, field);
}

function collapse(raw: string): string {
  return raw.trim().replace(/\s+/gu, " ");
}

function capped(value: string, field: string): string {
  if (value.length > TEXT_MAX_LENGTH) {
    throw new InvalidCompanyIdentityError(field, `au plus ${TEXT_MAX_LENGTH} caractères`);
  }
  return value;
}

/**
 * La saisie déplace-t-elle l'adresse du détenteur hors de son compte ?
 * L'adresse du contact est déjà normalisée par `EmailAddress` ; celle du compte
 * l'est ici, pour ne pas refuser une casse ou un blanc.
 */
function movesHolderEmail(contact: CompanyContact, holderAccountEmail: string | null): boolean {
  return (
    holderAccountEmail !== null && contact.email.value !== holderAccountEmail.trim().toLowerCase()
  );
}
