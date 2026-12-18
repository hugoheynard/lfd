import type { ActivationSupportPayload, SupportRequestView } from "@lfd/backoffice-contracts";

import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { SupportRequestNotFoundError } from "../../../domain/errors/support-errors.js";
import { SupportHandledEvent } from "../../../domain/events/support-handled.event.js";
import {
  SupportRequestRepository,
  type HandledSupportRequest,
} from "../../../domain/ports/support-request.repository.js";
import { HandleSupportRequestCommand } from "../handle-support-request.command.js";
import { HandleSupportRequestHandler } from "../handle-support-request.handler.js";
import { RecordingDurable } from "./durable-doubles.js";
import { journalNames } from "./member-acts-doubles.js";

// Comparée à aucune horloge : l'instant que le handler fige.
const NOW = new Date("2026-06-01T08:00:00.000Z");

/** Une demande ouverte `sr_1`, qui se clôt une fois — comme l'`UPDATE … WHERE handled_at IS NULL`. */
class OneOpenRequest extends SupportRequestRepository {
  private handled = false;

  hasOpenRequest(): Promise<boolean> {
    return Promise.resolve(!this.handled);
  }
  record(_userId: string, _request: ActivationSupportPayload): Promise<string> {
    return Promise.resolve("sr_1");
  }
  list(): Promise<readonly SupportRequestView[]> {
    return Promise.resolve([]);
  }
  markHandled(id: string): Promise<HandledSupportRequest | null> {
    if (id !== "sr_1") {
      return Promise.resolve(null);
    }
    const newlyHandled = !this.handled;
    this.handled = true;
    return Promise.resolve({ companyId: "c1", requestedByUserId: "u1", newlyHandled });
  }
}

function build() {
  const durable = new RecordingDurable();
  const handler = new HandleSupportRequestHandler(
    new OneOpenRequest(),
    durable,
    new FixedClock(NOW),
    journalNames(),
    new DirectUnitOfWork(),
  );
  return { durable, handler };
}

describe("HandleSupportRequestHandler", () => {
  it("clôt la demande et écrit le traitement dans la boîte d'envoi", async () => {
    const { durable, handler } = build();

    await handler.execute(new HandleSupportRequestCommand("sr_1"));

    expect(durable.facts).toHaveLength(1);
    const fact = durable.facts[0];
    expect(fact?.key).toBe("support.handled:sr_1");
    expect(SupportHandledEvent.fromPayload(fact?.payload ?? {})).toMatchObject({
      supportRequestId: "sr_1",
      handledAt: NOW,
    });
  });

  // Régression : re-traiter une demande close republiait `support.handled` à chaque appel.
  it("rejouée sur une demande déjà traitée, ne republie rien", async () => {
    const { durable, handler } = build();
    await handler.execute(new HandleSupportRequestCommand("sr_1"));

    await handler.execute(new HandleSupportRequestCommand("sr_1"));

    expect(durable.facts).toHaveLength(1);
  });

  it("refuse une demande inconnue (404)", async () => {
    const { handler } = build();

    await expect(handler.execute(new HandleSupportRequestCommand("inconnue"))).rejects.toThrow(
      SupportRequestNotFoundError,
    );
  });
});
