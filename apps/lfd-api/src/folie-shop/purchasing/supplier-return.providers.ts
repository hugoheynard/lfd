import type { Provider, Type } from "@nestjs/common";

import { CancelSupplierReturnHandler } from "./supplier-return/application/cancel-supplier-return.js";
import { CreditSupplierReturnHandler } from "./supplier-return/application/credit-supplier-return.js";
import { DraftSupplierReturnHandler } from "./supplier-return/application/draft-supplier-return.js";
import { GetSupplierReturnValueHandler } from "./supplier-return/application/get-supplier-return-value.js";
import { GetSupplierReturnHandler } from "./supplier-return/application/get-supplier-return.js";
import { ListSupplierReturnsHandler } from "./supplier-return/application/list-supplier-returns.js";
import { RefuseSupplierReturnHandler } from "./supplier-return/application/refuse-supplier-return.js";
import { RemoveSupplierReturnLineHandler } from "./supplier-return/application/remove-supplier-return-line.js";
import { SetSupplierReturnLineHandler } from "./supplier-return/application/set-supplier-return-line.js";
import { ShipSupplierReturnHandler } from "./supplier-return/application/ship-supplier-return.js";
import { CreditNumberHolders } from "./supplier-return/domain/ports/credit-number-holders.js";
import { SupplierReturnValueReader } from "./supplier-return/domain/ports/supplier-return-value.reader.js";
import { SupplierReturnReader } from "./supplier-return/domain/ports/supplier-return.reader.js";
import { SupplierReturnRepository } from "./supplier-return/domain/ports/supplier-return.repository.js";
import { AdminSupplierReturnValuesController } from "./supplier-return/http/admin-supplier-return-values.controller.js";
import { AdminSupplierReturnsController } from "./supplier-return/http/admin-supplier-returns.controller.js";
import { PrismaCreditNumberHolders } from "./supplier-return/infrastructure/prisma-credit-number-holders.js";
import { PrismaSupplierReturnValueReader } from "./supplier-return/infrastructure/prisma-supplier-return-value.reader.js";
import { PrismaSupplierReturnReader } from "./supplier-return/infrastructure/prisma-supplier-return.reader.js";
import { PrismaSupplierReturnRepository } from "./supplier-return/infrastructure/prisma-supplier-return.repository.js";
import { SupplierOpenReturns } from "./supplier/domain/ports/supplier-open-returns.js";
import { PrismaSupplierOpenReturns } from "./supplier/infrastructure/prisma-supplier-open-returns.js";

export const SUPPLIER_RETURN_CONTROLLERS: readonly Type[] = [
  AdminSupplierReturnsController,
  AdminSupplierReturnValuesController,
];

/** **Les retours au fournisseur, câblés** (`documentation/folie-shop/plan-stock.md`, § 4.8). */
export const SUPPLIER_RETURN_PROVIDERS: readonly Provider[] = [
  { provide: SupplierReturnRepository, useClass: PrismaSupplierReturnRepository },
  { provide: SupplierReturnReader, useClass: PrismaSupplierReturnReader },
  { provide: SupplierReturnValueReader, useClass: PrismaSupplierReturnValueReader },
  { provide: CreditNumberHolders, useClass: PrismaCreditNumberHolders },
  { provide: SupplierOpenReturns, useClass: PrismaSupplierOpenReturns },
  DraftSupplierReturnHandler,
  SetSupplierReturnLineHandler,
  RemoveSupplierReturnLineHandler,
  ShipSupplierReturnHandler,
  CreditSupplierReturnHandler,
  RefuseSupplierReturnHandler,
  CancelSupplierReturnHandler,
  ListSupplierReturnsHandler,
  GetSupplierReturnHandler,
  GetSupplierReturnValueHandler,
];
