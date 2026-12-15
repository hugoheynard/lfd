import type { Provider } from "@nestjs/common";

import { DeparturePlacesReader } from "./channels/departure-places.reader.js";
import { SupplierReturnReferences } from "./channels/supplier-return-references.js";
import { SupplierReturnDesk } from "./channels/supplier-return.desk.js";
import { ActiveDeparturePlacesReader } from "./supplier-return/application/active-departure-places.reader.js";
import { NumberedSupplierReturnReferences } from "./supplier-return/application/numbered-supplier-return-references.js";
import { PostingSupplierReturnDesk } from "./supplier-return/application/posting-supplier-return-desk.js";

/**
 * **Ce que le stock fait d'un retour au fournisseur, câblé**
 * (`documentation/folie-shop/plan-stock.md`, § 4.8) : le document est aux
 * achats, les pièces et leur valeur au stock.
 */
export const SUPPLIER_RETURN_PROVIDERS: readonly Provider[] = [
  { provide: DeparturePlacesReader, useClass: ActiveDeparturePlacesReader },
  { provide: SupplierReturnReferences, useClass: NumberedSupplierReturnReferences },
  { provide: SupplierReturnDesk, useClass: PostingSupplierReturnDesk },
];
