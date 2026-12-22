import { randomUUID } from "node:crypto";

import { GrantTermsCommand } from "../../lafoliecoffee/account/application/commands/grant-terms.command.js";
import { SetPayerBillingModeCommand } from "../../lafoliecoffee/accounting/application/commands/set-payer-billing-mode.command.js";
import { AttachMandateProofCommand } from "../../lafoliecoffee/payments/application/commands/attach-mandate-proof.command.js";
import { MintMandateCommand } from "../../lafoliecoffee/payments/application/commands/mint-mandate.command.js";
import { SetCompanyBankAccountCommand } from "../../lafoliecoffee/payments/application/commands/set-company-bank-account.command.js";
import { SignMandateCommand } from "../../lafoliecoffee/payments/application/commands/sign-mandate.command.js";
import { proofRevisionOf } from "../../lafoliecoffee/payments/domain/services/proof-revision.js";
import { InvoiceSeedStepError } from "./invoice-seed-errors.js";
import { asStaff, isoDay, SEED_STAFF_SUB, type SeedContext } from "./order-placing.seed.js";

/**
 * **Les trois payeurs du groupe des Cimes, prêts à être prélevés** : le
 * règlement au compte (mensuel) accordé, un RIB, un mandat SEPA signé, le
 * mode de facturation hebdomadaire. Chaque geste par la commande de l'écran,
 * à l'instant `at` du calendrier ; chacun seulement s'il manque.
 *
 * Le mandat suit le chemin du back-office : frappe, dépôt du scan, signature
 * sur la pièce relue. Le scan est un PDF minimal — le stockage des pièces
 * (`kbis`) est doublé par le harnais, rien ne part dans un bucket.
 */

/** Un payeur : son identifiant, et le RIB factice qu'il reçoit s'il n'en a pas. */
export interface SeedPayer {
  readonly companyId: string;
  readonly name: string;
  /** La forme juridique du titulaire — zone du mandat, exigée à la frappe. */
  readonly legalForm: string;
  /**
   * ⚠️ **IBAN de remplissage** — code banque et guichet `00000`, qu'aucun
   * établissement ne porte ; clé mod-97 valide pour que `Iban` l'accepte.
   */
  readonly iban: string;
}

const DEBTOR_BIC = "BANQFRPPXXX";
const MANDATE_SCAN = Buffer.from("%PDF-1.4\n%mandat signé (semis)\n", "latin1");

export async function readyPayers(
  context: SeedContext,
  payers: readonly SeedPayer[],
  { at, legalEntityId, staffId }: { at: Date; legalEntityId: string; staffId: string },
): Promise<void> {
  for (const payer of payers) {
    await asStaff(at, async () => {
      await grantMonthlyTerms(context, payer.companyId, staffId);
      await ensureBankAccount(context, payer);
      await ensureActiveMandate(context, payer.companyId, at);
      await ensureWeeklyMode(context, { legalEntityId, companyId: payer.companyId, staffId });
    });
  }
}

async function grantMonthlyTerms(
  context: SeedContext,
  companyId: string,
  staffId: string,
): Promise<void> {
  const row = await context.prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    select: { grantedTerms: true },
  });
  if (!row.grantedTerms.includes("monthly")) {
    await context.commands.execute(
      new GrantTermsCommand(companyId, [...row.grantedTerms, "monthly"], staffId, "sepa_debit"),
    );
  }
}

async function ensureBankAccount(context: SeedContext, payer: SeedPayer): Promise<void> {
  const existing = await context.prisma.companyBankAccount.findUnique({
    where: { companyId: payer.companyId },
    select: { companyId: true },
  });
  if (existing !== null) {
    return;
  }
  await context.commands.execute(
    new SetCompanyBankAccountCommand(payer.companyId, {
      iban: payer.iban,
      bic: DEBTOR_BIC,
      holder: payer.name,
      holderLegalForm: payer.legalForm,
      line1: "1 rue du Semis",
      line2: "",
      postalCode: "73000",
      city: "Chambéry",
      countryCode: "FR",
    }),
  );
}

/** Frappe, scan, signature — sauf si un mandat est déjà actif. */
async function ensureActiveMandate(context: SeedContext, companyId: string, at: Date) {
  const active = await context.prisma.paymentMandate.findFirst({
    where: { companyId, status: "active" },
    select: { id: true },
  });
  if (active !== null) {
    return;
  }
  const draft = await context.prisma.paymentMandate.findFirst({
    where: { companyId, status: "draft" },
    select: { id: true },
  });
  const mandateId =
    draft?.id ??
    (await context.commands.execute<MintMandateCommand, string>(new MintMandateCommand(companyId)));
  await context.commands.execute(
    new AttachMandateProofCommand(
      companyId,
      "mandat-signe.pdf",
      MANDATE_SCAN,
      SEED_STAFF_SUB,
      randomUUID(),
    ),
  );
  const proven = await context.prisma.paymentMandate.findUniqueOrThrow({
    where: { id: mandateId },
    select: { proofStorageKey: true },
  });
  if (proven.proofStorageKey === null) {
    throw new InvoiceSeedStepError(`le scan du mandat de ${companyId} n'a pas été rangé`);
  }
  await context.commands.execute(
    new SignMandateCommand(
      companyId,
      mandateId,
      isoDay(at),
      proofRevisionOf(proven.proofStorageKey),
    ),
  );
}

/**
 * Le mode hebdomadaire, seulement s'il n'est ni en vigueur ni déjà programmé :
 * le handler tient pour idempotent le mode EN VIGUEUR, mais refuse un second
 * changement pendant qu'un premier attend sa date — un semis rejoué au même
 * instant du calendrier le retrouverait programmé (vu le 2026-10-22).
 */
async function ensureWeeklyMode(
  context: SeedContext,
  {
    legalEntityId,
    companyId,
    staffId,
  }: { legalEntityId: string; companyId: string; staffId: string },
): Promise<void> {
  const weekly = await context.prisma.payerBillingMode.findFirst({
    where: { legalEntityId, payerCompanyId: companyId, mode: "weekly", cancelledAt: null },
    select: { id: true },
  });
  if (weekly !== null) {
    return;
  }
  await context.commands.execute(
    new SetPayerBillingModeCommand(legalEntityId, companyId, "weekly", staffId),
  );
}
