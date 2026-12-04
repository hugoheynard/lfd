import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { INVOICE_V2_FIXTURE_DIRECTORY } from "../src/invoicing/documents/infrastructure/__tests__/invoice-v2-fixture.js";

/** Les lignes v2 figées par la fixture de B4a, par cas. */
export function fixtureLinesByCase(): ReadonlyMap<string, unknown> {
  return new Map(
    readdirSync(INVOICE_V2_FIXTURE_DIRECTORY)
      .filter((name) => name.endsWith(".json"))
      .map((name) => {
        const row: unknown = JSON.parse(
          readFileSync(join(INVOICE_V2_FIXTURE_DIRECTORY, name), "utf8"),
        );
        const lines =
          typeof row === "object" && row !== null && "lines" in row ? row.lines : undefined;
        return [name.replace(/\.json$/u, ""), lines] as const;
      }),
  );
}
