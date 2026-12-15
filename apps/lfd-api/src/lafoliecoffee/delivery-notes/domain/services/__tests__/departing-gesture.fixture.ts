import type { DepartingGesture } from "../../../../orders/domain/value-objects/departing-gesture.js";

/** Un geste bien formé sur le croissant à 1,00 € HT : 2 pièces offertes, rang 1. */
export function departingGesture(overrides: Partial<DepartingGesture> = {}): DepartingGesture {
  return {
    rank: 1,
    sku: "CRO",
    quantity: 2,
    mode: "offered",
    value: null,
    reasonCode: "damaged_goods",
    reasonNote: "",
    chainUnitMillicents: 100_000,
    unitPriceMillicents: 0,
    ...overrides,
  };
}

/** Le même article à −50 %, rang 2. */
export function halfPriceGesture(overrides: Partial<DepartingGesture> = {}): DepartingGesture {
  return departingGesture({
    rank: 2,
    mode: "percent",
    value: 5_000,
    unitPriceMillicents: 50_000,
    ...overrides,
  });
}
