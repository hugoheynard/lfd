import type { Buffer } from "node:buffer";

import { FixedBrandLogo } from "../../brand/__tests__/fixed-brand-logo.js";
import { PaperPages } from "../paper-pages.js";
import { render } from "../paper-pdf-kit.js";
import { pdfPages } from "./pdf-text.js";

/** Deux pages d'une même section ; l'instant n'est comparé à rien. */
function paper(logo: Buffer | null): Promise<Buffer> {
  return render(
    new Date(0),
    "papier.pdf",
    (doc) => {
      const pages = new PaperPages(doc);
      pages.open("TITRE");
      pages.room(1000, 1);
      pages.finish({ logo, headerRight: "jour", footerLeft: "pied" });
    },
    true,
  );
}

describe("PaperPages, l'en-tête", () => {
  it("avec ou sans logo, chaque page garde son titre ; sans, aucune image", async () => {
    const withLogo = await paper(await new FixedBrandLogo().load());
    const without = await paper(null);
    expect(withLogo.toString("latin1")).toContain("/Subtype /Image");
    expect(without.toString("latin1")).not.toContain("/Subtype /Image");
    expect(pdfPages(without)).toEqual(pdfPages(withLogo));
    expect(pdfPages(without)).toHaveLength(2);
  });
});
