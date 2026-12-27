import { AT, declaredEvent, LATER } from "../../../domain/entities/__tests__/event-fixtures.js";
import { EventArchivedError, EventNotFoundError } from "../../../domain/errors/event-errors.js";
import {
  EventQuoteNotFoundError,
  EventQuoteTakenError,
} from "../../../domain/errors/event-purpose-errors.js";
import { agreedTerms } from "../../../domain/value-objects/__tests__/order-terms-fixtures.js";
import { SetEventQuoteCommand } from "../set-event-quote.command.js";
import { SetEventQuoteHandler } from "../set-event-quote.handler.js";
import { KnownQuotes } from "./commerce-doubles.js";
import { ambient, InMemoryEventRepository, RecordingEventReader } from "./event-doubles.js";

const QUOTE = { id: "q_1", number: "DV-1", state: "draft", companyId: "c_1" } as const;

function setup(quoted: ReadonlyMap<string, string> = new Map()) {
  const events = new InMemoryEventRepository();
  const event = declaredEvent();
  event.setOrderTerms(agreedTerms(), "staff_1", AT);
  events.saved.set(event.id, event);
  const { clock, uow } = ambient();
  const reader = new RecordingEventReader([], new Map(), quoted);
  const handler = new SetEventQuoteHandler(events, reader, new KnownQuotes([QUOTE]), clock, uow);
  return { events, event, handler };
}

describe("SetEventQuoteHandler", () => {
  it("rattache le devis du client, puis le détache", async () => {
    const { event, handler } = setup();
    await handler.execute(new SetEventQuoteCommand("evt_1", "q_1"));
    expect(event.purpose.quoteId).toBe("q_1");
    expect(event.isPurposeChanged).toBe(true);
    await handler.execute(new SetEventQuoteCommand("evt_1", null));
    expect(event.purpose.quoteId).toBeNull();
  });

  it("rejoué, un devis déjà rattaché ici n'est pas pris pour celui d'un autre", async () => {
    const { event, handler } = setup(new Map([["q_1", "Salon du chocolat"]]));
    event.linkQuote(QUOTE, LATER);
    await handler.execute(new SetEventQuoteCommand("evt_1", "q_1"));
    expect(event.purpose.quoteId).toBe("q_1");
  });

  it("nomme l'événement qui a déjà ce devis, et n'écrit rien", async () => {
    const { events, handler } = setup(new Map([["q_1", "Mariage Durand"]]));
    const attempt = handler.execute(new SetEventQuoteCommand("evt_1", "q_1"));
    await expect(attempt).rejects.toThrow(EventQuoteTakenError);
    await expect(attempt).rejects.toThrow(/Mariage Durand/u);
    expect(events.saves).toBe(0);
  });

  it("404 sur un devis ou un événement inconnu, 409 sur un événement archivé", async () => {
    const { event, handler } = setup();
    await expect(handler.execute(new SetEventQuoteCommand("evt_1", "absent"))).rejects.toThrow(
      EventQuoteNotFoundError,
    );
    await expect(handler.execute(new SetEventQuoteCommand("absent", "q_1"))).rejects.toThrow(
      EventNotFoundError,
    );
    event.archive(AT);
    await expect(handler.execute(new SetEventQuoteCommand("evt_1", "q_1"))).rejects.toThrow(
      EventArchivedError,
    );
  });
});
