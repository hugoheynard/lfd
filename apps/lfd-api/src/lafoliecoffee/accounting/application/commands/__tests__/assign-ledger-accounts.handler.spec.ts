import {
  InvoicedPayers,
  type InvoicedPayer,
} from "../../../../../invoicing/channels/readings/index.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  LedgerCodeRegister,
  type LedgerAccount,
} from "../../../domain/entities/ledger-code-register.js";
import {
  LedgerCodeTakenError,
  PayerNeverInvoicedError,
} from "../../../domain/errors/ledger-account-errors.js";
import { LedgerCodeRegisterRepository } from "../../../domain/ports/ledger-code-register.repository.js";
import { AssignLedgerAccountsCommand } from "../assign-ledger-accounts.command.js";
import { AssignLedgerAccountsHandler } from "../assign-ledger-accounts.handler.js";

const PAYERS: readonly InvoicedPayer[] = [
  { payerCompanyId: "a", legalName: "Le Chalet SAS", siren: "552100554" },
  { payerCompanyId: "b", legalName: "Le Refuge", siren: "732829320" },
];

class FixedPayers extends InvoicedPayers {
  of(): Promise<readonly InvoicedPayer[]> {
    return Promise.resolve(PAYERS);
  }
}

class InMemoryRegister extends LedgerCodeRegisterRepository {
  readonly stored: LedgerAccount[] = [];

  loadForUpdate(): Promise<LedgerCodeRegister> {
    return Promise.resolve(LedgerCodeRegister.of(this.stored));
  }

  save(register: LedgerCodeRegister): Promise<void> {
    this.stored.push(...register.added);
    return Promise.resolve();
  }
}

function world(): {
  readonly register: InMemoryRegister;
  readonly events: RecordingPublisher;
  readonly handler: AssignLedgerAccountsHandler;
} {
  const register = new InMemoryRegister();
  const events = new RecordingPublisher();
  const clock = new FixedClock(new Date("2026-12-11T09:00:00.000Z"));
  const handler = new AssignLedgerAccountsHandler(
    new FixedPayers(),
    register,
    events,
    new DirectUnitOfWork(),
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    clock,
  );
  return { register, events, handler };
}

const command = (accounts: AssignLedgerAccountsCommand["accounts"]): AssignLedgerAccountsCommand =>
  new AssignLedgerAccountsCommand(accounts, "staff_1", "intent_1");

describe("AssignLedgerAccountsHandler", () => {
  it("fige chaque code sous le nom de la facture, et le trace", async () => {
    const w = world();

    await w.handler.execute(
      command([
        { payerCompanyId: "a", code: "CLECHALET" },
        { payerCompanyId: "b", code: "CREFUGE73" },
      ]),
    );

    expect(w.register.stored).toEqual([
      { ...PAYERS[0], payerKind: "company", code: "CLECHALET" },
      { ...PAYERS[1], payerKind: "company", code: "CREFUGE73" },
    ]);
    expect(w.events.factTypes()).toEqual([
      "payer.ledger_code_assigned",
      "payer.ledger_code_assigned",
    ]);
  });

  it("un code en double n'en fige aucun", async () => {
    const w = world();

    await expect(
      w.handler.execute(
        command([
          { payerCompanyId: "a", code: "CX" },
          { payerCompanyId: "b", code: "CX" },
        ]),
      ),
    ).rejects.toBeInstanceOf(LedgerCodeTakenError);
    expect(w.register.stored).toEqual([]);
    expect(w.events.factTypes()).toEqual([]);
  });

  it("refuse un client jamais facturé", async () => {
    const w = world();

    await expect(
      w.handler.execute(command([{ payerCompanyId: "inconnu", code: "CX" }])),
    ).rejects.toBeInstanceOf(PayerNeverInvoicedError);
  });
});
