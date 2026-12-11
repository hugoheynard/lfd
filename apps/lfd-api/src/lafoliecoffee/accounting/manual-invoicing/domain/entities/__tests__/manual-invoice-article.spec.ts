import { ManualInvoiceArticle, type ManualInvoiceArticleDraft } from "../manual-invoice-article.js";
import {
  InvalidManualInvoicingReferenceError,
  ManualInvoiceArticleAlreadyArchivedError,
} from "../../errors/manual-invoicing-reference-errors.js";

const AT = new Date(0);

function draft(overrides: Partial<ManualInvoiceArticleDraft> = {}): ManualInvoiceArticleDraft {
  return {
    id: "art_1",
    code: "cafe-1kg",
    label: "  Café en grains 1 kg ",
    unitCode: "H87",
    defaultUnitPriceMillicents: 2_150_000,
    vatRatePercent: 5.5,
    activityId: "btob-sales-pf",
    createdAt: AT,
    createdByStaffId: "staff_1",
    ...overrides,
  };
}

describe("un article de la facture libre", () => {
  it("range son code en majuscules et son intitulé sans blancs", () => {
    const state = ManualInvoiceArticle.create(draft()).toState();

    expect(state.code).toBe("CAFE-1KG");
    expect(state.label).toBe("Café en grains 1 kg");
    expect(state.archivedAt).toBeNull();
  });

  it("admet un prix par défaut nul et le kilogramme", () => {
    expect(() =>
      ManualInvoiceArticle.create(draft({ defaultUnitPriceMillicents: 0, unitCode: "KGM" })),
    ).not.toThrow();
  });

  it.each([
    ["un code vide", { code: " " }],
    ["un code à espace", { code: "CAFE 1KG" }],
    ["un intitulé vide", { label: "  " }],
    ["un prix négatif", { defaultUnitPriceMillicents: -1 }],
    ["un prix fractionnaire", { defaultUnitPriceMillicents: 1.5 }],
    ["un taux impossible", { vatRatePercent: 120 }],
    ["une activité vide", { activityId: "" }],
  ])("refuse %s", (_case, overrides) => {
    expect(() => ManualInvoiceArticle.create(draft(overrides))).toThrow(
      InvalidManualInvoicingReferenceError,
    );
  });

  it("s'archive une fois, et refuse la seconde en le disant", () => {
    const article = ManualInvoiceArticle.create(draft());
    article.archive(AT);

    expect(article.isArchived).toBe(true);
    expect(() => article.archive(AT)).toThrow(ManualInvoiceArticleAlreadyArchivedError);
  });
});
