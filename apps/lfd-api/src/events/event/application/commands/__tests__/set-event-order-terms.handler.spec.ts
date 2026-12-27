import { AT, declaredEvent } from "../../../domain/entities/__tests__/event-fixtures.js";
import { EventArchivedError, EventNotFoundError } from "../../../domain/errors/event-errors.js";
import {
  EventCustomerNotFoundError,
  EventPayerNotInHouseError,
} from "../../../domain/errors/event-order-terms-errors.js";
import { customer } from "../../../domain/value-objects/__tests__/order-terms-fixtures.js";
import type { EventDepositValue } from "../../../domain/value-objects/event-deposit.js";
import type { EventSettlement } from "../../../domain/value-objects/event-order-terms.js";
import { SetEventOrderTermsCommand } from "../set-event-order-terms.command.js";
import { SetEventOrderTermsHandler } from "../set-event-order-terms.handler.js";
import { KnownCustomers } from "./commerce-doubles.js";
import { ambient, InMemoryEventRepository } from "./event-doubles.js";

function setup() {
  const events = new InMemoryEventRepository();
  const event = declaredEvent();
  events.saved.set(event.id, event);
  const { clock, uow } = ambient();
  const customers = new KnownCustomers(new Map([["c_1", customer()]]));
  return { events, event, handler: new SetEventOrderTermsHandler(events, customers, clock, uow) };
}

function command(
  over: {
    readonly eventId?: string;
    readonly companyId?: string;
    readonly settlement?: EventSettlement;
    readonly deposit?: EventDepositValue;
  } = {},
): SetEventOrderTermsCommand {
  return new SetEventOrderTermsCommand(
    over.eventId ?? "evt_1",
    over.companyId ?? "c_1",
    "u_1",
    over.settlement ?? "account",
    over.deposit ?? null,
    "staff_2",
  );
}

describe("SetEventOrderTermsHandler", () => {
  it("fige les noms lus au commerce, l'auteur et l'instant", async () => {
    const { event, events, handler } = setup();
    await handler.execute(command());
    expect(events.saves).toBe(1);
    expect(event.orderTerms).toMatchObject({
      updatedBy: "staff_2",
      updatedAt: AT,
      terms: { companyName: "Office du tourisme", buyerName: "Camille Durand" },
    });
  });

  it("404 sur un client inconnu, un événement inconnu ; rien n'est écrit", async () => {
    const { events, handler } = setup();
    await expect(handler.execute(command({ companyId: "absent" }))).rejects.toThrow(
      EventCustomerNotFoundError,
    );
    await expect(handler.execute(command({ eventId: "absent" }))).rejects.toThrow(
      EventNotFoundError,
    );
    expect(events.saves).toBe(0);
  });

  it("garde l'acompte convenu avec un virement", async () => {
    const { event, handler } = setup();
    const deposit = { kind: "amount", amountCents: 50_000 } as const;
    await handler.execute(command({ settlement: "transfer", deposit }));
    expect(event.orderTerms?.terms).toMatchObject({ settlement: "transfer", deposit });
  });

  it("un règlement refusé n'écrit rien", async () => {
    const { events, handler } = setup();
    await expect(handler.execute(command({ settlement: "in_house" }))).rejects.toThrow(
      EventPayerNotInHouseError,
    );
    expect(events.saves).toBe(0);
  });

  it("409 sur un événement archivé", async () => {
    const { event, events, handler } = setup();
    event.archive(AT);
    await expect(handler.execute(command())).rejects.toThrow(EventArchivedError);
    expect(events.saves).toBe(0);
  });
});
