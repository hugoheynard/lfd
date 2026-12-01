import type { AdminBackorderQuotePayload } from "@lfd/contracts";

import { ExternalOrderNumber } from "../../../../domain/value-objects/external-order-number.js";
import {
  BACKORDER,
  FixedBackorderReplays,
  InMemoryBackorders,
  openBackorder,
  originReplay,
} from "../../__tests__/backorder-conversion-doubles.js";
import {
  conversionScene,
  convertPayload,
  quotePayload,
  STAFF,
} from "../../__tests__/backorder-conversion-scene.js";
import { ConvertBackorderCommand } from "../convert-backorder.command.js";

/**
 * **Le reliquat transformé reprend la référence de commande du client**
 * (plan `plan-numero-de-commande-externe.md`, X14) : celle de sa commande
 * d'origine, sans rejuger le réglage — la scène ne coche aucune société, et
 * la référence passe quand même. Sans quoi la commande née d'ORD-12
 * tomberait « sans référence » sur la page de correspondance de la facture.
 */

function scene(externalOrderNumber: string | null) {
  const backorders = new InMemoryBackorders([openBackorder()]);
  return conversionScene({
    backorders,
    replays: new FixedBackorderReplays(
      originReplay({ externalOrderNumber: ExternalOrderNumber.stored(externalOrderNumber) }),
    ),
  });
}

async function seenTotalOf(
  s: ReturnType<typeof conversionScene>,
  over: Partial<AdminBackorderQuotePayload> = {},
): Promise<number> {
  const quoted = await s.quote.execute({
    staffUserId: STAFF,
    backorderId: BACKORDER,
    payload: quotePayload(over),
    exceedItemLimits: false,
  });
  if (quoted.amounts === null) {
    throw new RangeError(`estimation refusée : ${quoted.refusal?.message ?? "?"}`);
  }
  return quoted.amounts.totalCents;
}

async function convert(s: ReturnType<typeof conversionScene>): Promise<void> {
  const total = await seenTotalOf(s);
  await s.convert.execute(
    new ConvertBackorderCommand(
      STAFF,
      BACKORDER,
      convertPayload({ expectedTotalCents: total }),
      "key_1",
      false,
      false,
    ),
  );
}

describe("ConvertBackorderHandler — la référence de commande du client (X14)", () => {
  it("reprend celle de l'origine, sans que le réglage soit coché", async () => {
    const s = scene("PO-2026-0778");

    await convert(s);

    expect(s.placed.map((order) => order.externalOrderNumber)).toEqual(["PO-2026-0778"]);
  });

  it("une origine sans référence donne une commande sans référence", async () => {
    const s = scene(null);

    await convert(s);

    expect(s.placed.map((order) => order.externalOrderNumber)).toEqual([null]);
  });
});
