import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { InvoicedPayers } from "../../../../invoicing/channels/readings/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PayerNeverInvoicedError } from "../../domain/errors/ledger-account-errors.js";
import { LedgerCodeAssignedEvent } from "../../domain/events/ledger-code-assigned.event.js";
import { LedgerCodeRegisterRepository } from "../../domain/ports/ledger-code-register.repository.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../../domain/services/issuing-application.js";
import { LedgerCode } from "../../domain/value-objects/ledger-code.js";
import { AssignLedgerAccountsCommand } from "./assign-ledger-accounts.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ASSIGN_GESTURE = "accounting.assign-ledger-accounts";

/**
 * Fige les codes validés par la comptabilité, avec leur trace, dans une
 * transaction : un seul refus n'en fige aucun. Le nom et le SIREN gardés sont
 * ceux de la plus ancienne facture, jamais ceux de l'écran.
 *
 * @throws {InvalidLedgerCodeError}
 * @throws {ReservedLedgerCodeError}
 * @throws {PayerNeverInvoicedError}
 * @throws {PayerAlreadyHasLedgerCodeError}
 * @throws {LedgerCodeTakenError}
 */
@CommandHandler(AssignLedgerAccountsCommand)
export class AssignLedgerAccountsHandler implements ICommandHandler<
  AssignLedgerAccountsCommand,
  void
> {
  constructor(
    private readonly payers: InvoicedPayers,
    private readonly registers: LedgerCodeRegisterRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: AssignLedgerAccountsCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ASSIGN_GESTURE,
        subject: intentSubject(
          "ledger-accounts",
          command.accounts.map(({ payerCompanyId, code }) => [payerCompanyId, code]),
        ),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.assign(command, seal),
    );
  }

  private async assign(
    command: AssignLedgerAccountsCommand,
    seal: () => Promise<void>,
  ): Promise<void> {
    const invoiced = new Map(
      (await this.payers.of(LAFOLIECOFFEE_ISSUING_APPLICATION)).map((payer) => [
        payer.payerCompanyId,
        payer,
      ]),
    );
    const requested = command.accounts.map(({ payerCompanyId, code }) => {
      const payer = invoiced.get(payerCompanyId);
      if (payer === undefined) {
        throw new PayerNeverInvoicedError(payerCompanyId);
      }
      return { payer: { ...payer, payerKind: "company" as const }, code: LedgerCode.of(code) };
    });
    const at = this.clock.now();
    await this.uow.run(async () => {
      const register = await this.registers.loadForUpdate();
      for (const { payer, code } of requested) {
        register.assign(payer, code);
      }
      await this.registers.save(register, { staffId: command.staffId, at });
      for (const account of register.added) {
        await this.events.publishTraced(new LedgerCodeAssignedEvent(account, at));
      }
      await seal();
    });
  }
}
