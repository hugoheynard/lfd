import { z } from "zod";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import type { PartnerLogo } from "../domain/value-objects/partner-logos.js";

const column = z.array(
  z.strictObject({
    name: z.string(),
    logoUrl: z.string().nullable(),
    website: z.string().nullable(),
  }),
);

/** @throws {CorruptedRecordError} la colonne ne dit pas une liste de partenaires. */
export function readPartnerLogos(value: unknown): readonly PartnerLogo[] {
  const { data } = column.safeParse(value);
  if (data === undefined) {
    throw new CorruptedRecordError("folie_event.event.partner_logos");
  }
  return data;
}

export function partnerLogosColumn(logos: readonly PartnerLogo[]) {
  return logos.map(({ name, logoUrl, website }) => ({ name, logoUrl, website }));
}
