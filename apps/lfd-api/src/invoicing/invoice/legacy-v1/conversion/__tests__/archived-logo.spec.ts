import type { Buffer } from "node:buffer";

import sharp, { type Sharp } from "sharp";

import { issuedInvoice } from "../../../domain/entities/__tests__/invoice-fixtures.js";
import { renderFacturXml } from "../../../../documents/domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../../../documents/domain/services/invoice-pdf.js";
import { TEST_FONTS } from "../../../../documents/domain/services/__tests__/invoice-fonts-fixture.js";
import { archivedLogoOf } from "../archived-logo.js";
import { provePdf, sha256Of } from "../pdf-proof.js";

/**
 * **Le geste de sortie « logo changé »** (`plan-bloc-invoicing.md`, § 5.3) :
 * le logo ressorti d'un document archivé, redéposé, rend un document que la
 * preuve accepte — même place, même mode ; seules les données de l'image
 * peuvent différer. Les logos sont fabriqués ici, en trois modes.
 */

const LOGO = { width: 120, height: 48 } as const;

function logo(channels: 3 | 4): Sharp {
  return sharp({
    create: {
      ...LOGO,
      channels,
      background: channels === 4 ? { r: 200, g: 40, b: 90, alpha: 0.5 } : { r: 20, g: 120, b: 60 },
    },
  });
}

async function rendered(withLogo: Buffer | null): Promise<Buffer> {
  const invoice = issuedInvoice();
  return renderInvoicePdf({
    invoice,
    xml: renderFacturXml(invoice),
    fonts: TEST_FONTS,
    logo: withLogo,
  });
}

/** Archive avec l'ancien logo, ressort-le, rends de nouveau avec lui : la preuve doit passer. */
async function roundTrip(original: Buffer): Promise<ReturnType<typeof provePdf>> {
  const archived = await rendered(original);
  const extracted = archivedLogoOf(archived);
  if (extracted.kind !== "file") {
    throw new TypeError(`logo non ressorti : ${extracted.kind}`);
  }
  return provePdf(archived, sha256Of(archived), await rendered(extracted.bytes));
}

describe("archivedLogoOf — le logo d'un document archivé, ressorti", () => {
  it("🔴 un PNG sans transparence : ressorti en PNG, la preuve passe", async () => {
    const proof = await roundTrip(await logo(3).png().toBuffer());

    expect(proof.proven).toBe(true);
  });

  it("🔴 un PNG avec transparence : recomposé avec son alpha, la preuve passe", async () => {
    const proof = await roundTrip(await logo(4).png().toBuffer());

    expect(proof.proven).toBe(true);
  });

  it("🔴 un JPEG : ressorti tel quel, la preuve passe", async () => {
    const original = await logo(3).jpeg().toBuffer();
    const archived = await rendered(original);
    const extracted = archivedLogoOf(archived);

    expect(extracted).toMatchObject({ kind: "file", extension: "jpg", bytes: original });
    expect((await roundTrip(original)).proven).toBe(true);
  });

  it("un document sans logo : rien à ressortir", async () => {
    expect(archivedLogoOf(await rendered(null))).toEqual({ kind: "none" });
  });

  it("le logo courant d'une autre forme fait « logo changé » ; l'ancien, ressorti, non", async () => {
    const archived = await rendered(await logo(3).png().toBuffer());
    const other = await sharp({
      create: { width: 60, height: 60, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();

    expect(provePdf(archived, sha256Of(archived), await rendered(other))).toMatchObject({
      proven: false,
      logoChanged: true,
    });
  });
});
