import { LegalAddress } from "../../../entity/domain/value-objects/legal-address.js";
import { Bic } from "../value-objects/bic.js";
import { CreditorAccount } from "../value-objects/creditor-account.js";
import { Iban } from "../value-objects/iban.js";
import { PendingCreditorAccount } from "../value-objects/pending-creditor-account.js";

/**
 * Les colonnes du compte créancier, telles qu'elles vivent sur la ligne de
 * l'entité. Aucun type Prisma ici.
 */
export interface CreditorColumns {
  readonly ics: string | null;
  readonly creditorIban: string | null;
  /** Le BIC de la banque du compte ci-dessous. Public, contrairement à l'IBAN. */
  readonly creditorBic: string | null;
  /**
   * Le bloc recopié du RIB : titulaire et adresse **tels que la banque les
   * connaît**. Distincts de la raison sociale et du siège — voir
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
   * (quatre yeux). Tous nuls = rien en attente. Personne ne l'imprime.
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
   * Quand le PREMIER mandat a été frappé sous cette entité, ou `null`.
   *
   * Posé par la frappe elle-même, dans sa transaction, via
   * `CreditorFreeze.markFirstMandateIssued` — qui fait monter la version de
   * l'entité au premier gel. ⚠️ **Le créancier le LIT, il ne l'écrit jamais** :
   * une entité chargée avant le gel échoue à l'écriture sur la version, au
   * lieu de passer derrière lui.
   */
  readonly firstMandateIssuedAt: Date | null;
}

/**
 * Ce qu'une ligne écrite avant le bloc du RIB prend à la place : la raison
 * sociale et le siège de l'entité.
 */
export interface CreditorFallback {
  readonly holder: string;
  readonly address: LegalAddress;
}

/**
 * Rebâtit le compte depuis les colonnes, ou rend `null`.
 *
 * L'IBAN décide seul : une ligne écrite avant le bloc du RIB n'en porte aucune
 * autre colonne, et la lire strictement ferait disparaître le compte d'une
 * entité existante. Titulaire et adresse prennent alors l'identité légale.
 */
export function accountOfColumns(
  columns: CreditorColumns,
  fallback: CreditorFallback,
): CreditorAccount | null {
  if (columns.creditorIban === null || columns.creditorBic === null) {
    return null;
  }
  const address = fallback.address;
  return CreditorAccount.create({
    holder: columns.creditorAccountHolder ?? fallback.holder,
    address: LegalAddress.create({
      line1: columns.creditorAccountLine1 ?? address.line1,
      line2: columns.creditorAccountLine2 ?? address.line2,
      postalCode: columns.creditorAccountPostalCode ?? address.postalCode,
      city: columns.creditorAccountCity ?? address.city,
      countryCode: columns.creditorAccountCountryCode ?? address.countryCode,
    }),
    iban: Iban.create(columns.creditorIban),
    bic: Bic.create(columns.creditorBic),
  });
}

/** La proposition en attente, rebâtie de ses colonnes — toutes, ou aucune (CHECK). */
export function pendingOfColumns(columns: CreditorColumns): PendingCreditorAccount | null {
  if (
    columns.pendingCreditorAccountId === null ||
    columns.pendingCreditorIban === null ||
    columns.pendingCreditorBic === null ||
    columns.pendingCreditorAccountHolder === null ||
    columns.pendingCreditorAccountProposedByStaffId === null ||
    columns.pendingCreditorAccountProposedAt === null
  ) {
    return null;
  }
  return PendingCreditorAccount.propose(
    CreditorAccount.create({
      holder: columns.pendingCreditorAccountHolder,
      address: LegalAddress.create({
        line1: columns.pendingCreditorAccountLine1 ?? "",
        line2: columns.pendingCreditorAccountLine2 ?? "",
        postalCode: columns.pendingCreditorAccountPostalCode ?? "",
        city: columns.pendingCreditorAccountCity ?? "",
        countryCode: columns.pendingCreditorAccountCountryCode ?? "",
      }),
      iban: Iban.create(columns.pendingCreditorIban),
      bic: Bic.create(columns.pendingCreditorBic),
    }),
    {
      id: columns.pendingCreditorAccountId,
      staffId: columns.pendingCreditorAccountProposedByStaffId,
      at: columns.pendingCreditorAccountProposedAt,
    },
  );
}

type PendingColumns = Pick<
  CreditorColumns,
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
export function pendingColumnsOf(pending: PendingCreditorAccount | null): PendingColumns {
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
