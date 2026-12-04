import { instantToLocal } from "@lfd/contracts";

import type { StaffAuthorDirectory } from "../../../staff/directory/domain/staff-author-directory.js";
import type { IdGenerator } from "../../../platform/id/id-generator.js";
import type { Clock } from "../../../platform/time/clock.js";
import type {
  ChorusDeposit,
  ChorusDepositEntry,
  ChorusGesture,
} from "../domain/entities/chorus-deposit.js";
import { ChorusDepositInvoiceNotFoundError } from "../domain/errors/chorus-deposit-errors.js";
import { ChorusDepositNotedEvent } from "../domain/events/chorus-deposit.events.js";
import type { ChorusDepositRepository } from "../domain/ports/chorus-deposit.repository.js";

/** Ce dont un geste du dépôt Chorus a besoin avant la transaction : l'auteur, l'instant, l'identifiant. */
export interface ChorusGestureSources {
  readonly authors: StaffAuthorDirectory;
  readonly ids: IdGenerator;
  readonly clock: Clock;
}

/** Qui fait le geste, sur quelle facture, et le jour saisi. */
export interface ChorusGestureInput {
  readonly invoiceId: string;
  readonly occurredOn: string;
  readonly staffUserId: string;
}

/**
 * Le geste tel que l'agrégat le juge. Le nom de l'auteur est figé à
 * l'écriture (`staff_name`) ; une fiche sans nom laisse `null`. Lu hors de la
 * transaction : l'annuaire n'est pas une table du bloc.
 */
export async function chorusGestureOf(
  sources: ChorusGestureSources,
  input: ChorusGestureInput,
): Promise<ChorusGesture> {
  const at = sources.clock.now();
  const staffName = (await sources.authors.identify([input.staffUserId])).nameOf(input.staffUserId);
  return {
    entryId: sources.ids.next(),
    occurredOn: input.occurredOn,
    today: instantToLocal(at).day,
    staffId: input.staffUserId,
    staffName,
    at,
  };
}

/**
 * Charger le dépôt d'une facture, appeler la méthode de l'agrégat, écrire sa
 * ligne — dans la transaction de l'appelant, qui publie le fait rendu.
 *
 * @throws {ChorusDepositInvoiceNotFoundError} la pièce n'existe pas.
 * @throws les refus de l'agrégat `ChorusDeposit`.
 */
export async function noteOnDeposit(
  deposits: ChorusDepositRepository,
  invoiceId: string,
  act: (deposit: ChorusDeposit) => ChorusDepositEntry,
): Promise<ChorusDepositNotedEvent> {
  const deposit = await deposits.load(invoiceId);
  if (deposit === null) {
    throw new ChorusDepositInvoiceNotFoundError(invoiceId);
  }
  const entry = act(deposit);
  await deposits.save(deposit);
  return new ChorusDepositNotedEvent(deposit.invoice, entry);
}
