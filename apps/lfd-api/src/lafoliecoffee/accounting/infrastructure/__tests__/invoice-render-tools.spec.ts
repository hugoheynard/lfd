import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

/**
 * **Ce qui fige les octets d'un rendu** (`plan-bloc-invoicing.md`, § 5.3) :
 * `pdfkit` épinglé exact, et les polices embarquées gardées par leur
 * empreinte. Une pièce émise se reprouve à l'octet tant qu'ils ne bougent
 * pas ; s'ils bougent, la conversion n'a plus que la preuve par le contenu.
 * Changer l'un d'eux est une décision, pas une mise à jour de routine.
 */
const APP = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");
const PDFKIT_VERSION = "0.20.2";
const FONT_SHA256: Readonly<Record<string, string>> = {
  "SourceSans3-Regular.ttf": "4644c81b86ec9caaa76b634889968ed3c4f4f52f054855933acc7c2b21e53b0f",
  "SourceSans3-Bold.ttf": "9214b9d95e4231c609802815c2646c98174e2102d0d37f88978a7f8e71006e6a",
};

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

describe("les outils du rendu", () => {
  it("pdfkit est épinglé exact, et c'est la version installée", () => {
    const manifest = z
      .object({ dependencies: z.record(z.string(), z.string()) })
      .parse(JSON.parse(readFileSync(join(APP, "package.json"), "utf8")));
    expect(manifest.dependencies["pdfkit"]).toBe(PDFKIT_VERSION);
    const installed: unknown = JSON.parse(
      readFileSync(join(APP, "node_modules", "pdfkit", "package.json"), "utf8"),
    );
    expect(installed).toMatchObject({ version: PDFKIT_VERSION });
  });

  it.each(Object.entries(FONT_SHA256))("la police %s garde son empreinte", (file, expected) => {
    expect(sha256(join(APP, "fonts", file))).toBe(expected);
  });
});
