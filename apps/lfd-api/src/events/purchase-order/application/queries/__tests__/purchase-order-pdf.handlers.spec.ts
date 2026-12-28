import { FixedBrandLogo } from "../../../../../platform/brand/__tests__/fixed-brand-logo.js";
import { pdfPages } from "../../../../../platform/pdf/__tests__/pdf-text.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  authorsKnownAs,
  FixedStaffAuthorDirectory,
} from "../../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import { AT } from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import { PurchaseOrderNotFoundError } from "../../../domain/errors/purchase-order-errors.js";
import {
  PurchaseOrderReader,
  type PurchaseOrderWithHistory,
} from "../../../domain/ports/purchase-order.reader.js";
import { specimenPurchaseOrders } from "../../document-specimens/specimen-purchase-order.js";
import { GetPurchaseOrderPdfHandler } from "../get-purchase-order-pdf.handler.js";
import { GetPurchaseOrderPdfQuery } from "../get-purchase-order-pdf.query.js";
import { GetPurchaseOrderSpecimenHandler } from "../get-purchase-order-specimen.handler.js";

const { first, second } = specimenPurchaseOrders(AT);

class OneOrder extends PurchaseOrderReader {
  constructor(private readonly found: PurchaseOrderWithHistory | null) {
    super();
  }

  find(): Promise<PurchaseOrderWithHistory | null> {
    return Promise.resolve(this.found);
  }
}

function handler(found: PurchaseOrderWithHistory | null) {
  const staff = new FixedStaffAuthorDirectory(
    authorsKnownAs({ firstName: "Paul", lastName: "Martin" }, second.issuedBy),
  );
  return new GetPurchaseOrderPdfHandler(new OneOrder(found), staff, new FixedBrandLogo());
}

describe("GetPurchaseOrderPdfHandler", () => {
  it("nomme l'auteur et le fichier, et dit les écarts de la version 2", async () => {
    const query = new GetPurchaseOrderPdfQuery("evt_1", second.id);
    const pdf = await handler({
      order: second,
      previous: first,
      latestVersion: 2,
      supplierKind: "workshop",
    }).execute(query);
    const text = pdfPages(pdf.bytes).join("\n");
    expect(pdf.fileName).toBe("BC-2026-9999-v2.pdf");
    expect(text).toContain("Paul Martin");
    expect(text).toContain("80 pièces au lieu de 4 pièces");
  });

  it("🔴 le logo ne va qu'au bon de l'atelier", async () => {
    const query = new GetPurchaseOrderPdfQuery("evt_1", first.id);
    const imagesOf = async (supplierKind: "workshop" | "external") => {
      const found = { order: first, previous: null, latestVersion: 2, supplierKind };
      const { bytes } = await handler(found).execute(query);
      return bytes.toString("latin1").includes("/Subtype /Image");
    };
    expect(await imagesOf("workshop")).toBe(true);
    expect(await imagesOf("external")).toBe(false);
  });

  it("404 quand le bon n'est pas de cet événement", async () => {
    await expect(
      handler(null).execute(new GetPurchaseOrderPdfQuery("evt_2", "bon")),
    ).rejects.toThrow(PurchaseOrderNotFoundError);
  });
});

describe("GetPurchaseOrderSpecimenHandler", () => {
  it("rend une version 2 d'exemple, avec ses changements", async () => {
    const pdf = await new GetPurchaseOrderSpecimenHandler(
      new FixedClock(AT),
      new FixedBrandLogo(),
    ).execute();
    expect(pdf.fileName).toBe("exemple-BC-2026-9999-v2.pdf");
    expect(pdfPages(pdf.bytes).join("\n")).toContain("Changements depuis la version");
  });
});
