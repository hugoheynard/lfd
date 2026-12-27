import { ExecutionContextHost } from "@nestjs/core/helpers/execution-context-host.js";
import { ServiceUnavailableException } from "@nestjs/common";
import { firstValueFrom, throwError } from "rxjs";

import {
  TicketingKeyNotFoundError,
  TicketingKeysNotAppliedError,
} from "../../domain/key-errors.js";
import { TicketingKeysNotAppliedInterceptor } from "../keys-not-applied.interceptor.js";

const answered = (error: Error): Promise<unknown> =>
  firstValueFrom(
    new TicketingKeysNotAppliedInterceptor().intercept(new ExecutionContextHost([]), {
      handle: () => throwError(() => error),
    }),
  ).catch((thrown: unknown) => thrown);

describe("« enregistré, pas encore appliqué »", () => {
  it("répond 503 avec sa phrase, sans la cause", async () => {
    const answer = await answered(new TicketingKeysNotAppliedError(new Error("la base a dit")));
    if (!(answer instanceof ServiceUnavailableException)) throw new TypeError("503 attendu");
    expect(answer.getResponse()).toEqual({
      code: "folie_event.ticketing_key.not_applied",
      message: answer.message,
    });
    expect(answer.message).toMatch(/enregistré, mais pas encore appliqué.*Recommencez/u);
    expect(answer.message).not.toContain("la base a dit");
  });

  it("laisse passer les autres refus tels quels", async () => {
    const refusal = new TicketingKeyNotFoundError("k9");
    expect(await answered(refusal)).toBe(refusal);
  });
});
