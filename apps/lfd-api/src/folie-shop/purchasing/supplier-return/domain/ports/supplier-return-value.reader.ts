import type { SupplierReturnSnapshot } from "../entities/supplier-return-state.js";

/** Ce qu'un retour a valu, et ce qu'il a rendu, sous `folie_shop_stock_value` (`plan-stock.md`, § 2). */
export abstract class SupplierReturnValueReader {
  abstract one(id: string): Promise<SupplierReturnSnapshot | null>;
}
