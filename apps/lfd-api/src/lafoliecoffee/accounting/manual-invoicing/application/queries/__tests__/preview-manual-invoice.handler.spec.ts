import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import { ManualInvoiceActivityNotFoundError } from "../../../domain/errors/manual-invoice-issuance-errors.js";
import { InvalidManualAmountError } from "../../../domain/errors/manual-invoice-errors.js";
import { ManualInvoiceArticlesReader } from "../../../domain/ports/manual-invoice-article.repository.js";
import type { ManualInvoiceArticleState } from "../../../domain/entities/manual-invoice-article.js";
import { referenceWorld } from "../../commands/__tests__/manual-invoicing-reference-doubles.js";
import { PreviewManualInvoiceHandler } from "../preview-manual-invoice.handler.js";
import { PreviewManualInvoiceQuery } from "../preview-manual-invoice.query.js";

class NoArticles extends ManualInvoiceArticlesReader {
  active(): Promise<readonly ManualInvoiceArticleState[]> {
    return Promise.resolve([]);
  }
}

const LINE = {
  label: "Coffret",
  quantityThousandths: 2_000,
  unitPriceMillicents: 1_000_000,
  vatRate: 20,
};

function preview() {
  return new PreviewManualInvoiceHandler(referenceWorld().activitiesReading, new NoArticles());
}

describe("l'aperçu d'une facture libre", () => {
  it("rend le calcul de l'émission : lignes, remise de facture et son motif, ventilation, TTC", async () => {
    const view = await preview().execute(
      new PreviewManualInvoiceQuery({
        activityId: BTOB_SALES_ACTIVITY_ID,
        entries: [{ kind: "line", line: LINE }],
        documentDiscount: { kind: "percent", basisPoints: 1_000 },
      }),
    );

    expect(view.lines).toEqual([
      expect.objectContaining({ label: "Coffret", amountCents: 2_000, itemReference: null }),
    ]);
    expect(view.adjustments).toEqual([
      expect.objectContaining({ isCharge: false, key: "document_discount", amountCents: 200 }),
    ]);
    expect(view).toMatchObject({ taxableBaseCents: 1_800, vatCents: 360, totalCents: 2_160 });
  });

  it("rend une facture offerte à zéro, lignes à leur prix", async () => {
    const view = await preview().execute(
      new PreviewManualInvoiceQuery({
        activityId: BTOB_SALES_ACTIVITY_ID,
        entries: [{ kind: "line", line: LINE }],
        offered: true,
      }),
    );

    expect(view.lines[0]).toMatchObject({ grossUnitPriceMillicents: 1_000_000, amountCents: 0 });
    expect(view.totalCents).toBe(0);
  });

  it("oppose le refus nommé du calcul, et celui d'une activité inconnue", async () => {
    await expect(
      preview().execute(
        new PreviewManualInvoiceQuery({
          activityId: BTOB_SALES_ACTIVITY_ID,
          entries: [
            { kind: "line", line: { ...LINE, discount: { kind: "percent", basisPoints: 0 } } },
          ],
        }),
      ),
    ).rejects.toThrow(InvalidManualAmountError);
    await expect(
      preview().execute(
        new PreviewManualInvoiceQuery({
          activityId: "inconnue",
          entries: [{ kind: "line", line: LINE }],
        }),
      ),
    ).rejects.toThrow(ManualInvoiceActivityNotFoundError);
  });
});
