import { EntityCreditor } from "../../../creditor/domain/entities/entity-creditor.js";
import type { CreditorAccount } from "../../../creditor/domain/value-objects/creditor-account.js";
import type { CreditorIdentifier } from "../../../creditor/domain/value-objects/creditor-identifier.js";
import type { Iban } from "../../../creditor/domain/value-objects/iban.js";
import type {
  CreditorAccountProposal,
  PendingCreditorAccount,
} from "../../../creditor/domain/value-objects/pending-creditor-account.js";
import { LegalAddress } from "../value-objects/legal-address.js";
import { Siren } from "../value-objects/siren.js";
import { requireCapital, requireText } from "./legal-entity-rules.js";
import type {
  IdentityCorrection,
  LegalEntityDeclaration,
  LegalEntitySnapshot,
} from "./legal-entity-snapshot.js";

/**
 * Une **entité juridique émettrice** : qui encaisse, et sous quelle identité.
 * Ce n'est pas un client — c'est nous ; `Company` désigne le client pro.
 *
 * L'agrégat porte la société (identité, siège, logo, en service) et son
 * créancier ({@link EntityCreditor}), sous **une seule version** : le gel du
 * titulaire ne tient que si la frappe d'un mandat et un changement de compte
 * se sérialisent sur la même ligne (`plan-legal-entities.md`, § 4.2). Les
 * gestes du créancier passent par la racine, qui seule s'écrit.
 *
 * L'identité change librement : les documents en ont pris copie. La
 * facturation et le prélèvement de l'entité sont les réglages d'un métier,
 * sous leur propre version (§ 4.4).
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
    private readonly creditor: EntityCreditor,
    private versionValue: number,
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
      EntityCreditor.none(),
      0,
      null,
      null,
    );
  }

  /** Reconstruit une entité depuis sa ligne en base ; les VO revalident. */
  static reconstitute(snapshot: LegalEntitySnapshot): LegalEntity {
    const address = LegalAddress.create({
      line1: snapshot.addressLine1,
      line2: snapshot.addressLine2,
      postalCode: snapshot.postalCode,
      city: snapshot.city,
      countryCode: snapshot.countryCode,
    });
    return new LegalEntity(
      snapshot.id,
      snapshot.name,
      snapshot.legalForm,
      Siren.create(snapshot.siren),
      address,
      snapshot.rcs,
      snapshot.shareCapitalCents,
      snapshot.vatNumber,
      EntityCreditor.reconstitute(snapshot, { holder: snapshot.name, address }),
      snapshot.version,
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
   * Attache le logo rangé sous cette clé ; une entité archivée le peut aussi.
   * @throws {InvalidLegalEntityError} clé vide.
   */
  attachLogo(key: string): void {
    this.logoKeyValue = requireText(key, "Clé de stockage du logo");
  }

  /**
   * Retire le logo. L'objet rangé n'est pas supprimé : un redépôt écrase la même
   * clé, et la base reste seule autorité.
   */
  detachLogo(): void {
    this.logoKeyValue = null;
  }

  /** Ce qui change sans conséquence sur les documents déjà émis — ils ont copié. */
  correctIdentity(input: IdentityCorrection): boolean {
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
   * Une entité archivée n'émet plus rien, et ses documents passés restent.
   * @returns `false` quand elle l'est déjà : sa date d'archivage ne bouge pas.
   */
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

  /** L'ICS attribué, ou `null`. */
  get ics(): CreditorIdentifier | null {
    return this.creditor.ics;
  }

  /** Le compte tel qu'il est recopié du RIB, ou `null`. L'IBAN ne sort pas d'ici. */
  get creditorAccount(): CreditorAccount | null {
    return this.creditor.account;
  }

  /** La proposition en attente de confirmation, ou `null`. Personne ne l'imprime. */
  get pendingCreditorAccount(): PendingCreditorAccount | null {
    return this.creditor.pending;
  }

  /** Le créancier imprimé est-il gelé ? La fiche l'affiche AVANT la saisie. */
  get creditorIdentityFrozen(): boolean {
    return this.creditor.identityFrozen;
  }

  /** {@link EntityCreditor.assignIdentifier}. */
  assignCreditorIdentifier(ics: CreditorIdentifier): boolean {
    return this.creditor.assignIdentifier(ics);
  }

  /** {@link EntityCreditor.alreadyHolds}. */
  alreadyHoldsCreditorAccount(account: CreditorAccount): boolean {
    return this.creditor.alreadyHolds(account);
  }

  /** {@link EntityCreditor.setAccount}. */
  setCreditorAccount(
    account: CreditorAccount,
    proposal: CreditorAccountProposal,
  ): PendingCreditorAccount | null {
    return this.creditor.setAccount(account, proposal);
  }

  /** {@link EntityCreditor.confirm}. */
  confirmCreditorAccount(
    pendingId: string,
    retypedIban: Iban,
    confirmerStaffId: string,
  ): PendingCreditorAccount {
    return this.creditor.confirm(pendingId, retypedIban, confirmerStaffId);
  }

  /** {@link EntityCreditor.cancelPending}. */
  cancelPendingCreditorAccount(pendingId: string): PendingCreditorAccount {
    return this.creditor.cancelPending(pendingId);
  }

  /** La version lue, pour le verrou optimiste de `save`. */
  get version(): number {
    return this.versionValue;
  }

  /** L'écriture a réussi sous la version suivante. Appelé par le dépôt seul. */
  persistedAsNextVersion(): void {
    this.versionValue += 1;
  }

  /** Peut-elle émettre un prélèvement ? Il lui faut un ICS, un compte, et vivre. */
  canCollect(): boolean {
    return this.missingToCollect().length === 0;
  }

  /**
   * Ce qui manque pour encaisser, nommé. La fiche l'affiche telle quelle : une
   * seule définition de « complète ».
   */
  missingToCollect(): readonly string[] {
    const missing = [...this.creditor.missing()];
    if (this.archivedAtValue !== null) {
      missing.push("l'entité est archivée");
    }
    return missing;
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
      ...this.creditor.toColumns(),
      version: this.versionValue,
      logoKey: this.logoKeyValue,
      archivedAt: this.archivedAtValue,
    };
  }
}
