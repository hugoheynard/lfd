import type { SeparateInvoiceChoiceView } from "@lfd/contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CompanyNotFoundError } from "../../../domain/errors/account-errors.js";
import { SeparateInvoiceChoiceReader } from "../../../domain/ports/separate-invoice-choice.reader.js";
import { GetSeparateInvoiceChoiceHandler } from "../get-separate-invoice-choice.handler.js";
import { GetSeparateInvoiceChoiceQuery } from "../get-separate-invoice-choice.query.js";

const VIEW: SeparateInvoiceChoiceView = {
  companyId: "co_1",
  enabled: false,
  payer: null,
  inHouse: false,
  recordedBy: null,
  recordedAt: null,
};

class OneChoice extends SeparateInvoiceChoiceReader {
  read(companyId: string): Promise<SeparateInvoiceChoiceView | null> {
    return Promise.resolve(companyId === VIEW.companyId ? VIEW : null);
  }
}

const handler = new GetSeparateInvoiceChoiceHandler(new OneChoice(), new FixedClock(new Date(0)));

describe("GetSeparateInvoiceChoiceHandler", () => {
  it("rend le réglage, « jamais réglé » compris", async () => {
    expect(await handler.execute(new GetSeparateInvoiceChoiceQuery("co_1"))).toEqual(VIEW);
  });

  it("une société inconnue ne se lit pas comme un réglage fermé", async () => {
    await expect(handler.execute(new GetSeparateInvoiceChoiceQuery("co_x"))).rejects.toThrow(
      CompanyNotFoundError,
    );
  });
});
