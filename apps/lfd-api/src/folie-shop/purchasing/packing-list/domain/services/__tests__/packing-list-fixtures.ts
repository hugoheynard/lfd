import { shippable } from "../../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import { ArticleIndex, type ArticleIdentity } from "../article-index.js";
import type { PackingListCorrection } from "../match-packing-list.js";
import type { PackingListRow } from "../read-packing-list.js";

/** Un mug commandé deux fois (60 puis 40 restants) et un t-shirt en deux tailles. */
export const ITEMS = [
  shippable({ orderItemId: "mug-old", sku: "MUG", ordered: 100, shippedElsewhere: 40 }),
  shippable({ orderItemId: "tee-s", sku: "TEE-S", ordered: 20 }),
  shippable({ orderItemId: "tee-m", sku: "TEE-M", ordered: 20 }),
  shippable({
    orderItemId: "mug-new",
    orderId: "po-2",
    orderReference: "PO-2000-0002",
    sku: "MUG",
    ordered: 40,
  }),
];

const tee = (sku: string, sizeCode: string): ArticleIdentity => ({
  sku,
  gtin: null,
  supplierReference: "NB-T1",
  sizeCode,
  colourNames: ["Noir", "Black"],
});

export const ARTICLES = [
  { sku: "MUG", gtin: "036000291452", supplierReference: null, sizeCode: null, colourNames: [] },
  tee("TEE-S", "S"),
  tee("TEE-M", "M"),
];

export const index = () => new ArticleIndex(ARTICLES, ITEMS);

export function row(overrides: Partial<PackingListRow> = {}): PackingListRow {
  return {
    line: 2,
    carton: "C1",
    pieces: "10",
    code: "MUG",
    supplierReference: "",
    size: "",
    colour: "",
    ...overrides,
  };
}

export function correction(overrides: Partial<PackingListCorrection> = {}): PackingListCorrection {
  return { line: 2, discarded: false, sku: null, pieces: null, carton: null, ...overrides };
}
