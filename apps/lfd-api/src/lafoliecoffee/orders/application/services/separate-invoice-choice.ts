import type { PlaceOrderPayload } from "@lfd/contracts";

import type { Order } from "../../domain/entities/order.js";
import {
  SeparateInvoiceAccountRequiredError,
  SeparateInvoiceNotAcceptedError,
} from "../../domain/errors/separate-invoice-choice-errors.js";
import type { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import type { SeparateInvoiceChoicePolicy } from "../../domain/ports/separate-invoice-choice-policy.js";
import {
  answersOnPeriodQuote,
  type PayerCommitmentTerms,
} from "../../domain/services/budget-commitment-rule.js";

/** Le payeur d'une commande, tel que la passation le retient. */
export interface SeparateInvoicePayer {
  /** `null` : une commande sans société. */
  readonly payerId: string | null;
  readonly inHouse: boolean;
}

/** Les deux lectures de la règle, et elles seules. */
export interface SeparateInvoiceChoicePorts {
  readonly choices: SeparateInvoiceChoicePolicy;
  readonly requirements: PayerCommitmentRequirements;
}

/**
 * **Ce payeur peut-il demander une facture à part ?** — la seule règle, lue par
 * la case de la boutique (`GET /me/separate-invoice`) et par la passation. Non
 * pour une commande sans société, un de nos restaurants, un payeur à qui
 * l'équipe ne l'a pas ouvert, et un payeur sur devis de période, qui n'a qu'une
 * facture par clôture.
 *
 * @returns ce que le payeur dit de son engagement, que l'agrégat relit pour
 *   poser la marque ; `null` : le choix ne lui est pas ouvert.
 */
export async function separateInvoiceTermsFor(
  payer: SeparateInvoicePayer,
  ports: SeparateInvoiceChoicePorts,
): Promise<PayerCommitmentTerms | null> {
  const { payerId, inHouse } = payer;
  if (payerId === null || inHouse || !(await ports.choices.isOpenFor(payerId))) {
    return null;
  }
  const terms = await ports.requirements.of(payerId);
  return answersOnPeriodQuote(terms) ? null : terms;
}

/**
 * **« Facturer cette commande à part », coché au panier** — à juger AVANT le
 * règlement, qui prépare l'intention de paiement. Non demandé, rien n'est lu.
 *
 * Le règlement au compte doit être écrit par le client : sans lui, la passation
 * pourrait encore retenir la carte.
 *
 * @throws {SeparateInvoiceAccountRequiredError} `settlement` n'est pas `account`.
 * @throws {SeparateInvoiceNotAcceptedError} le choix n'est pas ouvert au payeur.
 */
export async function takeSeparateInvoiceChoice(
  order: Order,
  payload: Pick<PlaceOrderPayload, "separateInvoice" | "settlement">,
  ports: SeparateInvoiceChoicePorts,
): Promise<void> {
  if (payload.separateInvoice !== true) {
    return;
  }
  if (payload.settlement !== "account") {
    throw new SeparateInvoiceAccountRequiredError();
  }
  const terms = await separateInvoiceTermsFor(
    { payerId: order.billedCompanyId, inHouse: order.isInHouse },
    ports,
  );
  if (terms === null) {
    throw new SeparateInvoiceNotAcceptedError();
  }
  order.separateInvoice(true, terms);
}
