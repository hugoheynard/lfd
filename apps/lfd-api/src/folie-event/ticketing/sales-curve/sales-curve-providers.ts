import type { Provider, Type } from "@nestjs/common";

import { GetSalesCurveHandler } from "./application/get-sales-curve.js";
import { SalesCurveReader } from "./domain/ports/sales-curve.reader.js";
import { AdminSalesCurveController } from "./http/admin-sales-curve.controller.js";
import { PrismaSalesCurveReader } from "./infrastructure/prisma-sales-curve.reader.js";

/** **La courbe des ventes**, rangée à part pour que le module reste lisible. */
export const SALES_CURVE_CONTROLLERS: readonly Type[] = [AdminSalesCurveController];

export const SALES_CURVE_PROVIDERS: readonly Provider[] = [
  { provide: SalesCurveReader, useClass: PrismaSalesCurveReader },
  GetSalesCurveHandler,
];
