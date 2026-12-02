import {
  CreditorIdentityIsFrozenError,
  CreditorIdentifierIsImmutableError,
  InvalidLegalEntityError,
} from "../errors/accounting-errors.js";
import { CreditorIdentifier } from "../value-objects/creditor-identifier.js";
import { Bic } from "../value-objects/bic.js";
import { CreditorAccount } from "../value-objects/creditor-account.js";
import {
  type CreditorAccountProposal,
  PendingCreditorAccount,
} from "../value-objects/pending-creditor-account.js";
import { Iban } from "../value-objects/iban.js";
import { LegalAddress } from "../value-objects/legal-address.js";
import { Siren } from "../value-objects/siren.js";
import { PendingCreditorAccountGoneError } from "../errors/creditor-account-review-errors.js";

/** L'identité déclarée à la création. Les coordonnées bancaires viennent après. */
export interface LegalEntityDeclaration {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: Siren;
  readonly address: LegalAddress;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly vatNumber: string;
}

/** L'état complet, tel qu'il vit en base. Aucun type Prisma ici. */
export interface LegalEntitySnapshot {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly vatNumber: string;
  readonly ics: string | null;
  readonly creditorIban: string | null;
  /** Le BIC de la banque du compte ci-dessus. Public, contrairement à l'IBAN. */
  readonly creditorBic: string | null;
  /**
   * Le bloc recopié du RIB : titulaire et adresse **tels que la banque les
   * connaît**. Distincts de la raison sociale et du siège ci-dessus — voir
   * {@link CreditorAccount}. Tous nuls tant qu'aucun compte n'est saisi.
   */
  readonly creditorAccountHolder: string | null;
  readonly creditorAccountLine1: string | null;
  readonly creditorAccountLine2: string | null;
  readonly creditorAccountPostalCode: string | null;
  readonly creditorAccountCity: string | null;
  readonly creditorAccountCountryCode: string | null;
  /**
   * Le compte PROPOSÉ, en attente de la confirmation d'un second membre
   * (quatre yeux, `le-paiement-par-virement.md`, T0). Tous
   * nuls = rien en attente. 🔴 `creditorSnapshotOf` ne les lit jamais.
   */
  readonly pendingCreditorAccountId: string | null;
  readonly pendingCreditorIban: string | null;
  readonly pendingCreditorBic: string | null;
  readonly pendingCreditorAccountHolder: string | null;
  readonly pendingCreditorAccountLine1: string | null;
  readonly pendingCreditorAccountLine2: string | null;
  readonly pendingCreditorAccountPostalCode: string | null;
  readonly pendingCreditorAccountCity: string | null;
  readonly pendingCreditorAccountCountryCode: string | null;
  readonly pendingCreditorAccountProposedByStaffId: string | null;
  readonly pendingCreditorAccountProposedAt: Date | null;
  /**
   * La version lue — le verrou optimiste. `save` n'écrit que si la base porte
   * encore celle-ci ; l'agrégat la porte sans jamais la juger.
   */
  readonly version: number;
  /**
   * Quand le PREMIER mandat a été frappé sous cette entité, ou `null`.
   *
   * Posé par la frappe elle-même, dans sa transaction, via
   * `CreditorFreeze.markFirstMandateIssued` — qui fait monter `version` au
   * premier gel. Tant qu'il est nul, le créancier imprimé se corrige
   * librement ; après, il est gelé (cf. {@link LegalEntity.setCreditorAccount}).
   *
   * ⚠️ **L'agrégat le LIT, il ne l'écrit jamais** : aucune méthode ne le pose, et
   * `save` ne réécrit pas la colonne. Une entité chargée avant le gel échoue à
   * l'écriture sur la version, au lieu de passer derrière lui.
   */
  readonly firstMandateIssuedAt: Date | null;
  /**
   * La clé de l'objet de stockage qui porte le logo, ou `null`. 🔴 Elle ne sort
   * d'aucune API — une clé qui sort finit par être acceptée en entrée.
   */
  readonly logoKey: string | null;
  readonly archivedAt: Date | null;
}

/**
 * Une **entité juridique émettrice** : qui encaisse, et sous quelle identité.
 *
 * Ce n'est pas un client — c'est nous. Le mot `Company` est déjà pris par le
 * client professionnel dans tout le bloc `b2b`, et confondre les deux ferait
 * d'un contexte entier un piège de vocabulaire.
 *
 * Ce que l'agrégat garde, et qu'un CRUD perdrait, ce sont **deux règles de
 * durée** que rien d'autre ne peut tenir :
 *
 * - **l'ICS ne se remplace pas.** Il est imprimé sur chaque mandat signé ; le
 *   changer ici ferait prélever sous un identifiant que personne n'a autorisé ;
 * - **encaisser demande un ICS ET un compte.** Un émetteur à moitié renseigné
 *   n'est pas une entité incomplète qu'on rattrapera à l'écran, c'est un lot de
 *   prélèvement qui part faux. `creditorSnapshotOf` refuse plutôt que de rendre
 *   des chaînes vides qu'un gabarit imprimerait sans broncher.
 *
 * Tout le reste — raison sociale, adresse, capital — **change librement**, et
 * c'est pour ça que les documents en prennent une copie (`CreditorSnapshot`).
 *
 * La facturation de l'entité (`InvoiceIssuerSettings`) et les réglages de son
 * prélèvement (`EntityCollectionSettings`) sont deux autres agrégats, sous
 * leur propre version : ce qui ne se gêne pas ne se sérialise pas
 * (`plan-legal-entities.md`, § 4.4). Le compte créancier et le gel du
 * titulaire, eux, restent ici, sous la même version (§ 4.2).
 */
export class LegalEntity {
  private constructor(
    readonly id: string,
    private nameValue: string,
    private legalFormValue: string,
    readonly siren: Siren,
    private addressValue: LegalAddress,
    private rcsValue: string,
    private shareCapitalCentsValue: number,
    private vatNumberValue: string,
    private icsValue: CreditorIdentifier | null,
    private creditorAccountValue: CreditorAccount | null,
    private pendingCreditorAccountValue: PendingCreditorAccount | null,
    private versionValue: number,
    private readonly firstMandateIssuedAtValue: Date | null,
    private logoKeyValue: string | null,
    private archivedAtValue: Date | null,
  ) {}

  /**
   * Déclare une entité — sans coordonnées bancaires : l'ICS arrive de la Banque
   * de France des semaines après qu'on a saisi la raison sociale, et exiger les
   * deux d'un coup interdirait de préparer le dossier en attendant.
   */
  static declare(declaration: LegalEntityDeclaration): LegalEntity {
    return new LegalEntity(
      requireText(declaration.id, "Identifiant"),
      requireText(declaration.name, "Raison sociale"),
      requireText(declaration.legalForm, "Forme juridique"),
      declaration.siren,
      declaration.address,
      declaration.rcs.trim(),
      requireCapital(declaration.shareCapitalCents),
      declaration.vatNumber.trim().toUpperCase(),
      // ICS et compte créancier : absents à la déclaration, rien en attente,
      // jamais écrite. Et aucun mandat.
      null,
      null,
      null,
      0,
      null,
      null,
      null,
    );
  }

  /** Reconstruit une entité depuis sa ligne en base ; les VO revalident. */
  static reconstitute(snapshot: LegalEntitySnapshot): LegalEntity {
    return new LegalEntity(
      snapshot.id,
      snapshot.name,
      snapshot.legalForm,
      Siren.create(snapshot.siren),
      LegalAddress.create({
        line1: snapshot.addressLine1,
        line2: snapshot.addressLine2,
        postalCode: snapshot.postalCode,
        city: snapshot.city,
        countryCode: snapshot.countryCode,
      }),
      snapshot.rcs,
      snapshot.shareCapitalCents,
      snapshot.vatNumber,
      snapshot.ics === null ? null : CreditorIdentifier.create(snapshot.ics),
      accountOf(snapshot),
      pendingAccountOf(snapshot),
      snapshot.version,
      snapshot.firstMandateIssuedAt,
      snapshot.logoKey,
      snapshot.archivedAt,
    );
  }

  get name(): string {
    return this.nameValue;
  }

  get legalForm(): string {
    return this.legalFormValue;
  }

  get rcs(): string {
    return this.rcsValue;
  }

  get vatNumber(): string {
    return this.vatNumberValue;
  }

  get shareCapitalCents(): number {
    return this.shareCapitalCentsValue;
  }

  get address(): LegalAddress {
    return this.addressValue;
  }

  /** L'ICS attribué, ou `null` tant que la Banque de France ne l'a pas donné. */
  get ics(): CreditorIdentifier | null {
    return this.icsValue;
  }

  get archived(): boolean {
    return this.archivedAtValue !== null;
  }

  /** L'entité a-t-elle un logo ? La seule question que l'écran pose. */
  get hasLogo(): boolean {
    return this.logoKeyValue !== null;
  }

  /** Où le logo est rangé, pour qui a le droit d'aller le chercher. */
  get logoKey(): string | null {
    return this.logoKeyValue;
  }

  /**
   * Attache le logo déjà rangé sous cette clé — méthode métier, et pas un
   * `repo.setLogo(id, key)` qui mettrait la règle du jour où il y en aura une
   * dans le handler appelant, donc nulle part pour le prochain.
   *
   * ⚠️ **Rien ne refuse ici**, délibérément : une entité archivée peut recevoir
   * un logo, et le logo ne conditionne pas `canCollect()`.
   *
   * @throws {InvalidLegalEntityError} clé vide.
   */
  attachLogo(key: string): void {
    this.logoKeyValue = requireText(key, "Clé de stockage du logo");
  }

  /**
   * Retire le logo. L'objet rangé n'est pas supprimé : un redépôt écrase la même
   * clé, et une suppression qui échouerait laisserait la base dire « pas de
   * logo » pendant que le bucket en garde un. La base est seule autorité.
   */
  detachLogo(): void {
    this.logoKeyValue = null;
  }

  /** Ce qui change sans conséquence sur les documents déjà émis — ils ont copié. */
  correctIdentity(input: {
    readonly name: string;
    readonly legalForm: string;
    readonly rcs: string;
    readonly shareCapitalCents: number;
    readonly vatNumber: string;
  }): boolean {
    const name = requireText(input.name, "Raison sociale");
    const legalForm = requireText(input.legalForm, "Forme juridique");
    const rcs = input.rcs.trim();
    const shareCapitalCents = requireCapital(input.shareCapitalCents);
    const vatNumber = input.vatNumber.trim().toUpperCase();
    const changed =
      name !== this.nameValue ||
      legalForm !== this.legalFormValue ||
      rcs !== this.rcsValue ||
      shareCapitalCents !== this.shareCapitalCentsValue ||
      vatNumber !== this.vatNumberValue;
    this.nameValue = name;
    this.legalFormValue = legalForm;
    this.rcsValue = rcs;
    this.shareCapitalCentsValue = shareCapitalCents;
    this.vatNumberValue = vatNumber;
    return changed;
  }

  /** @returns `false` quand le siège est déjà à cette adresse. */
  moveTo(address: LegalAddress): boolean {
    if (this.addressValue.equals(address)) {
      return false;
    }
    this.addressValue = address;
    return true;
  }

  /**
   * Attribue l'ICS. **Une seule fois** — le même en second appel est accepté
   * (une saisie rejouée n'est pas une faute) et ne change rien, un autre est
   * refusé.
   *
   * @returns `false` quand cet ICS était déjà attribué.
   * @throws {CreditorIdentifierIsImmutableError} un autre ICS est déjà en place.
   */
  assignCreditorIdentifier(ics: CreditorIdentifier): boolean {
    const current = this.icsValue;
    if (current !== null && current.value !== ics.value) {
      throw new CreditorIdentifierIsImmutableError(current.value, ics.value);
    }
    if (current !== null) {
      return false;
    }
    this.icsValue = ics;
    return true;
  }

  /**
   * Le compte où l'argent arrive. Il change : on peut changer de banque.
   *
   * **C'est la recopie d'un RIB, en un seul geste** : titulaire, adresse, IBAN,
   * BIC. Un compte à moitié rempli ne se découvrirait qu'au rejet du lot, cinq
   * jours après l'envoi — {@link CreditorAccount} le rend inexprimable.
   *
   * 🔴 **La première saisie est immédiate, les suivantes attendent un second
   * membre** (Hugo, 2026-11-12). Tant qu'aucun compte n'est confirmé, aucun
   * client ne paie et aucun lot ne part : rien à détourner. Ensuite, le compte
   * est imprimé sur les factures comme le compte à payer, et toute
   * modification devient une proposition ({@link PendingCreditorAccount}) qui
   * remplace celle qui attendait ; le compte confirmé reste celui que tout le
   * monde lit jusqu'à {@link confirmCreditorAccount}.
   *
   * 🔴 **Après le premier mandat, le titulaire et l'adresse sont GELÉS**, pour
   * la raison exacte qui rend l'ICS immuable : le papier signé les porte, et le
   * débiteur a autorisé CE créancier-là. L'IBAN et le BIC restent libres —
   * aucun mandat ne les porte ({@link CreditorAccount.sameIdentityAs}).
   *
   * @returns la proposition en attente, ou `null` si le compte est pris tout de suite.
   * @throws {CreditorIdentityIsFrozenError} un mandat existe et le nom change.
   */
  /**
   * Ce RIB est-il déjà celui qui attend sa confirmation — ou, sans proposition,
   * le compte confirmé ? Une saisie rejouée n'a alors rien à proposer : en
   * reproposer un ferait périmer la saisie que le second membre s'apprête à
   * confirmer, ou proposer le compte déjà en place.
   */
  alreadyHoldsCreditorAccount(account: CreditorAccount): boolean {
    const pending = this.pendingCreditorAccountValue;
    if (pending !== null) {
      return pending.account.equals(account);
    }
    return this.creditorAccountValue?.equals(account) === true;
  }

  setCreditorAccount(
    account: CreditorAccount,
    proposal: CreditorAccountProposal,
  ): PendingCreditorAccount | null {
    this.assertIdentityKept(account);
    if (this.creditorAccountValue === null) {
      this.creditorAccountValue = account;
      return null;
    }
    const pending = PendingCreditorAccount.propose(account, proposal);
    this.pendingCreditorAccountValue = pending;
    return pending;
  }

  /**
   * Confirme la proposition en attente : elle devient LE compte.
   *
   * Refusée si `pendingId` ne désigne plus la saisie en attente (remplacée,
   * confirmée ou annulée), si le confirmateur en est l'auteur — même fiche du
   * staff —, si l'IBAN ressaisi à l'aveugle diffère, ou si un mandat a été
   * frappé depuis et que la proposition change le créancier imprimé.
   *
   * ⚠️ Une seule personne qui tient deux fiches du staff reste hors de portée :
   * l'agrégat compare des fiches, pas des personnes.
   *
   * @returns la proposition confirmée.
   */
  confirmCreditorAccount(
    pendingId: string,
    retypedIban: Iban,
    confirmerStaffId: string,
  ): PendingCreditorAccount {
    const pending = this.requirePending(pendingId);
    pending.assertConfirmableBy(pendingId, retypedIban, confirmerStaffId);
    this.assertIdentityKept(pending.account);
    this.creditorAccountValue = pending.account;
    this.pendingCreditorAccountValue = null;
    return pending;
  }

  /**
   * Annule la proposition en attente ; le compte confirmé ne bouge pas.
   * L'auteur peut annuler la sienne : retirer n'engage rien.
   *
   * @returns la proposition annulée.
   * @throws {PendingCreditorAccountGoneError} `pendingId` n'est plus en attente.
   */
  cancelPendingCreditorAccount(pendingId: string): PendingCreditorAccount {
    const pending = this.requirePending(pendingId);
    this.pendingCreditorAccountValue = null;
    return pending;
  }

  /** La proposition en attente de confirmation, ou `null`. Personne ne l'imprime. */
  get pendingCreditorAccount(): PendingCreditorAccount | null {
    return this.pendingCreditorAccountValue;
  }

  /** La version lue, pour le verrou optimiste de `save`. */
  get version(): number {
    return this.versionValue;
  }

  /**
   * L'écriture a réussi sous la version suivante : l'agrégat la prend, pour
   * qu'un second `save` du même objet ne se croie pas périmé. Appelé par le
   * dépôt seul.
   */
  persistedAsNextVersion(): void {
    this.versionValue += 1;
  }

  private requirePending(pendingId: string): PendingCreditorAccount {
    const pending = this.pendingCreditorAccountValue;
    if (pending === null) {
      throw new PendingCreditorAccountGoneError(pendingId);
    }
    pending.assertDesignatedBy(pendingId);
    return pending;
  }

  /** @throws {CreditorIdentityIsFrozenError} un mandat existe et le créancier imprimé change. */
  private assertIdentityKept(account: CreditorAccount): void {
    const current = this.creditorAccountValue;
    if (
      this.firstMandateIssuedAtValue !== null &&
      current !== null &&
      !current.sameIdentityAs(account)
    ) {
      throw new CreditorIdentityIsFrozenError(current.holder, account.holder);
    }
  }

  /**
   * Le créancier imprimé est-il gelé ? La fiche l'affiche pour que le geste
   * soit refusé AVANT la saisie, et pas après.
   */
  get creditorIdentityFrozen(): boolean {
    return this.firstMandateIssuedAtValue !== null;
  }

  /** Le compte tel qu'il est recopié du RIB, ou `null`. L'IBAN ne sort pas d'ici. */
  get creditorAccount(): CreditorAccount | null {
    return this.creditorAccountValue;
  }

  /** Une entité archivée n'émet plus rien, et ses documents passés restent. */
  /** @returns `false` quand elle l'est déjà : sa date d'archivage ne bouge pas. */
  archive(at: Date): boolean {
    if (this.archivedAtValue !== null) {
      return false;
    }
    this.archivedAtValue = at;
    return true;
  }

  /** @returns `false` quand elle est déjà en service. */
  restore(): boolean {
    if (this.archivedAtValue === null) {
      return false;
    }
    this.archivedAtValue = null;
    return true;
  }

  /** Peut-elle émettre un prélèvement ? Il lui faut un ICS, un compte, et vivre. */
  canCollect(): boolean {
    return this.missingToCollect().length === 0;
  }

  /** L'état complet, à écrire tel quel. */
  toPersistence(): LegalEntitySnapshot {
    return {
      id: this.id,
      name: this.nameValue,
      legalForm: this.legalFormValue,
      siren: this.siren.value,
      addressLine1: this.addressValue.line1,
      addressLine2: this.addressValue.line2,
      postalCode: this.addressValue.postalCode,
      city: this.addressValue.city,
      countryCode: this.addressValue.countryCode,
      rcs: this.rcsValue,
      shareCapitalCents: this.shareCapitalCentsValue,
      vatNumber: this.vatNumberValue,
      ics: this.icsValue?.value ?? null,
      creditorIban: this.creditorAccountValue?.iban.value ?? null,
      creditorBic: this.creditorAccountValue?.bic.value ?? null,
      creditorAccountHolder: this.creditorAccountValue?.holder ?? null,
      creditorAccountLine1: this.creditorAccountValue?.address.line1 ?? null,
      creditorAccountLine2: this.creditorAccountValue?.address.line2 ?? null,
      creditorAccountPostalCode: this.creditorAccountValue?.address.postalCode ?? null,
      creditorAccountCity: this.creditorAccountValue?.address.city ?? null,
      creditorAccountCountryCode: this.creditorAccountValue?.address.countryCode ?? null,
      ...pendingColumnsOf(this.pendingCreditorAccountValue),
      version: this.versionValue,
      firstMandateIssuedAt: this.firstMandateIssuedAtValue,
      logoKey: this.logoKeyValue,
      archivedAt: this.archivedAtValue,
    };
  }

  /**
   * Ce qui manque pour encaisser, nommé.
   *
   * Public, et pas seulement pour le message d'erreur : la fiche l'affiche telle
   * quelle. Le rédiger une seconde fois côté écran ferait deux définitions de
   * « complète », dont celle que l'utilisateur lit serait la moins surveillée.
   */
  missingToCollect(): readonly string[] {
    const missing: string[] = [];
    if (this.icsValue === null) {
      missing.push("l'identifiant créancier (ICS)");
    }
    if (this.creditorAccountValue === null) {
      missing.push("le compte bancaire de l'entité");
    }
    if (this.archivedAtValue !== null) {
      missing.push("l'entité est archivée");
    }
    return missing;
  }
}

function requireText(raw: string, field: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    throw new InvalidLegalEntityError(field, "obligatoire");
  }
  return trimmed;
}

/** Le capital s'imprime sur les mentions légales : entier, en centimes, positif. */
function requireCapital(cents: number): number {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new InvalidLegalEntityError("Capital social", "entier positif, en centimes");
  }
  return cents;
}

/**
 * Rebâtit le compte depuis les colonnes, ou rend `null`.
 *
 * L'IBAN décide seul : les autres colonnes sont arrivées après lui (2026-09-12),
 * et une ligne écrite avant n'en porte aucune. Les lire strictement ferait
 * disparaître le compte des entités existantes — un écran qui se vide tout seul
 * est pire qu'un écran incomplet.
 */
function accountOf(snapshot: LegalEntitySnapshot): CreditorAccount | null {
  if (snapshot.creditorIban === null || snapshot.creditorBic === null) {
    return null;
  }
  return CreditorAccount.create({
    holder: snapshot.creditorAccountHolder ?? snapshot.name,
    address: LegalAddress.create({
      line1: snapshot.creditorAccountLine1 ?? snapshot.addressLine1,
      line2: snapshot.creditorAccountLine2 ?? snapshot.addressLine2,
      postalCode: snapshot.creditorAccountPostalCode ?? snapshot.postalCode,
      city: snapshot.creditorAccountCity ?? snapshot.city,
      countryCode: snapshot.creditorAccountCountryCode ?? snapshot.countryCode,
    }),
    iban: Iban.create(snapshot.creditorIban),
    bic: Bic.create(snapshot.creditorBic),
  });
}

/** La proposition en attente, rebâtie de ses colonnes — toutes, ou aucune (CHECK). */
function pendingAccountOf(snapshot: LegalEntitySnapshot): PendingCreditorAccount | null {
  if (
    snapshot.pendingCreditorAccountId === null ||
    snapshot.pendingCreditorIban === null ||
    snapshot.pendingCreditorBic === null ||
    snapshot.pendingCreditorAccountHolder === null ||
    snapshot.pendingCreditorAccountProposedByStaffId === null ||
    snapshot.pendingCreditorAccountProposedAt === null
  ) {
    return null;
  }
  return PendingCreditorAccount.propose(
    CreditorAccount.create({
      holder: snapshot.pendingCreditorAccountHolder,
      address: LegalAddress.create({
        line1: snapshot.pendingCreditorAccountLine1 ?? "",
        line2: snapshot.pendingCreditorAccountLine2 ?? "",
        postalCode: snapshot.pendingCreditorAccountPostalCode ?? "",
        city: snapshot.pendingCreditorAccountCity ?? "",
        countryCode: snapshot.pendingCreditorAccountCountryCode ?? "",
      }),
      iban: Iban.create(snapshot.pendingCreditorIban),
      bic: Bic.create(snapshot.pendingCreditorBic),
    }),
    {
      id: snapshot.pendingCreditorAccountId,
      staffId: snapshot.pendingCreditorAccountProposedByStaffId,
      at: snapshot.pendingCreditorAccountProposedAt,
    },
  );
}

type PendingColumns = Pick<
  LegalEntitySnapshot,
  | "pendingCreditorAccountId"
  | "pendingCreditorIban"
  | "pendingCreditorBic"
  | "pendingCreditorAccountHolder"
  | "pendingCreditorAccountLine1"
  | "pendingCreditorAccountLine2"
  | "pendingCreditorAccountPostalCode"
  | "pendingCreditorAccountCity"
  | "pendingCreditorAccountCountryCode"
  | "pendingCreditorAccountProposedByStaffId"
  | "pendingCreditorAccountProposedAt"
>;

/** La proposition en attente, à plat — toute nulle quand rien n'attend. */
function pendingColumnsOf(pending: PendingCreditorAccount | null): PendingColumns {
  const account = pending?.account ?? null;
  return {
    pendingCreditorAccountId: pending?.id ?? null,
    pendingCreditorIban: account?.iban.value ?? null,
    pendingCreditorBic: account?.bic.value ?? null,
    pendingCreditorAccountHolder: account?.holder ?? null,
    pendingCreditorAccountLine1: account?.address.line1 ?? null,
    pendingCreditorAccountLine2: account?.address.line2 ?? null,
    pendingCreditorAccountPostalCode: account?.address.postalCode ?? null,
    pendingCreditorAccountCity: account?.address.city ?? null,
    pendingCreditorAccountCountryCode: account?.address.countryCode ?? null,
    pendingCreditorAccountProposedByStaffId: pending?.proposedByStaffId ?? null,
    pendingCreditorAccountProposedAt: pending?.proposedAt ?? null,
  };
}
