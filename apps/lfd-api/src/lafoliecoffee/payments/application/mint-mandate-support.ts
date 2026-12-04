import type { CreditorReader } from "../../accounting/domain/ports/creditor.reader.js";
import type { MandatePaymentType } from "../../accounting/domain/value-objects/mandate-defaults.js";
import type { SepaScheme } from "../../accounting/domain/value-objects/sepa-scheme.js";
import type { CreditorFreeze } from "../../../legal-entities/channels/gestures/index.js";
import type { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import type { SecretGenerator } from "../../../platform/secret/secret-generator.js";
import type { Clock } from "../../../platform/time/clock.js";
import { mintMandate, type PaymentMandate } from "../domain/entities/payment-mandate.js";
import { MandateDraftAlreadyExistsError } from "../domain/errors/mandate-errors.js";
import { MandateMentionsMissingError } from "../domain/errors/mint-blocker-errors.js";
import type { MandateActorChannel } from "../domain/events/payment-mandate-facts.js";
import { MandateMintedEvent } from "../domain/events/payment-mandate.events.js";
import type { PaymentMandateRepository } from "../domain/payment-mandate.repository.js";
import type { CompanyBankAccountRepository } from "../domain/ports/company-bank-account.repository.js";
import { Rum } from "../../accounting/domain/value-objects/rum.js";
import type { MandateDebtorReader } from "../domain/ports/mandate-debtor.reader.js";
import type { MandateDebtorSnapshot } from "../domain/entities/payment-mandate.js";
import { readMintReadiness } from "./mint-readiness.js";
import { mandateCompanyOf } from "./mandate-journal-names.js";

/** Les ports de la frappe — partagés par le staff et le client. */
export interface MintMandateDeps {
  readonly mandates: PaymentMandateRepository;
  readonly accounts: CompanyBankAccountRepository;
  readonly creditors: CreditorReader;
  /** Le débiteur résolu — la société du principal pour un site (§2.1 ter). */
  readonly debtors: MandateDebtorReader;
  /** Le gel du titulaire, posé dans la transaction de la frappe, AVANT la relecture. */
  readonly freeze: CreditorFreeze;
  readonly clock: Clock;
  readonly secrets: SecretGenerator;
  readonly events: DomainEventPublisher;
  readonly uow: UnitOfWork;
}

/**
 * Ce que la frappe a produit : une RUM neuve, ou le brouillon qui l'occupait
 * déjà. Les deux appelants ne tranchent pas pareil — le staff refuse en 409 en
 * nommant la RUM, le client reçoit le brouillon (plan mandat client §2).
 */
/** Ce que la frappe retient de l'émetteur — dont ce que le mandat fige. */
interface MintIssuer {
  readonly customer: string;
  readonly creditorId: string;
  readonly scheme: SepaScheme;
  readonly paymentType: MandatePaymentType;
  /** Le compte que le mandat nommera, et son débiteur figé (§2.1 ter). */
  readonly bankAccountId: string;
  readonly debtor: MandateDebtorSnapshot;
}

export type MintOutcome =
  | { readonly minted: true; readonly mandateId: string }
  | { readonly minted: false; readonly draft: PaymentMandate };

/**
 * Frappe un brouillon — **sans mur** : l'appelant a déjà décidé du droit d'agir.
 *
 * ## L'ordre, dans UNE transaction
 *
 * Société (404) → **mentions** (409) → brouillon existant → **gel du
 * titulaire** → relecture du créancier sous ce verrou → tirage de la RUM →
 * écriture. Un refus après le gel l'annule avec la transaction ; aucune RUM
 * n'est tirée avant que tout soit jugé.
 *
 * Le gel (`CreditorFreeze`) verrouille la ligne de l'entité et fait monter sa
 * version au premier mandat : une confirmation de compte lue avant échoue au
 * lieu d'imprimer un autre titulaire, et le créancier relu ici est celui que
 * personne ne peut plus changer avant la fin de la frappe
 * (`plan-legal-entities.md`, § 4.2).
 *
 * Le RIB et l'émetteur sont deux mentions parmi celles de `mintBlockersOf`,
 * toutes opposées ensemble par `MandateMentionsMissingError` : les dire une à
 * une ferait recommencer autant de fois qu'il en manque.
 *
 * ## La course
 *
 * Deux frappes simultanées passent toutes deux `findDraft`. L'index partiel
 * tranche, l'adaptateur le traduit, et la relecture a lieu ICI, une fois la
 * transaction avortée retombée : c'est le seul endroit où relire est possible.
 */
export async function mintDraftMandate(
  deps: MintMandateDeps,
  companyId: string,
  via: MandateActorChannel,
): Promise<MintOutcome> {
  try {
    return await deps.uow.run(() => mintInTransaction(deps, companyId, via));
  } catch (error) {
    const raced = error instanceof MandateDraftAlreadyExistsError;
    const draft = raced ? await deps.mandates.findDraft(companyId) : null;
    if (draft === null) {
      throw error;
    }
    return { minted: false, draft };
  }
}

/** La frappe entière, dans la transaction ouverte par l'appelant. */
async function mintInTransaction(
  deps: MintMandateDeps,
  companyId: string,
  via: MandateActorChannel,
): Promise<MintOutcome> {
  const before = await mintPreconditions(deps, companyId);
  const existing = await deps.mandates.findDraft(companyId);
  if (existing !== null) {
    return { minted: false, draft: existing };
  }
  const mintedAt = deps.clock.now();
  await deps.freeze.markFirstMandateIssued(before.creditorId, mintedAt);
  // Sous le verrou : le créancier que le mandat imprimera ne bouge plus.
  const issuer = await mintPreconditions(deps, companyId);
  if (issuer.creditorId !== before.creditorId) {
    // L'émetteur unique a changé entre les deux lectures : c'est celui que le
    // mandat nommera qui doit être gelé.
    await deps.freeze.markFirstMandateIssued(issuer.creditorId, mintedAt);
  }
  return { minted: true, mandateId: await writeMinted(deps, companyId, issuer, via, mintedAt) };
}

/**
 * Les gardes qui précèdent le brouillon — la société, puis toutes les mentions
 * obligatoires d'un coup, jugées comme les lectures les annoncent. Rend la
 * référence client et l'émetteur utiles au tirage.
 */
async function mintPreconditions(deps: MintMandateDeps, companyId: string): Promise<MintIssuer> {
  const {
    holder,
    debtor,
    account,
    issuer: creditor,
    blockers,
  } = await readMintReadiness(deps, companyId);
  // `creditor === null` implique `issuer_missing`, `account === null`
  // `bank_account_missing` : les deux dernières conditions ne servent qu'à le
  // dire au compilateur.
  if (blockers.length > 0 || creditor === null || account === null) {
    throw new MandateMentionsMissingError(blockers);
  }
  // 🔴 Le schéma et le type sont RECOPIÉS ici, une fois : le mandat les fige, et
  // un réglage changé demain ne touche plus ce papier.
  return {
    customer: holder.reference,
    creditorId: creditor.legalEntityId,
    scheme: creditor.mandateScheme,
    paymentType: creditor.mandatePaymentType,
    bankAccountId: account.id,
    debtor: debtor.debtor,
  };
}

/**
 * Tire la RUM, écrit le brouillon et trace — dans la transaction de la
 * frappe, après le gel. Un seul instant pour la RUM et le gel : les deux
 * disent la même frappe.
 */
async function writeMinted(
  deps: MintMandateDeps,
  companyId: string,
  issuer: MintIssuer,
  via: MandateActorChannel,
  mintedAt: Date,
): Promise<string> {
  const rum = Rum.mint({
    customerReference: issuer.customer,
    at: mintedAt,
    secret: deps.secrets.next(),
  });
  const mandateId = await deps.mandates.create(
    mintMandate({
      companyId,
      creditorId: issuer.creditorId,
      reference: rum.value,
      scheme: issuer.scheme,
      paymentType: issuer.paymentType,
      bankAccountId: issuer.bankAccountId,
      debtor: issuer.debtor,
    }),
  );
  await deps.events.publishTraced(
    new MandateMintedEvent(
      mandateId,
      await mandateCompanyOf(deps.mandates, companyId),
      rum.value,
      via,
    ),
  );
  return mandateId;
}
