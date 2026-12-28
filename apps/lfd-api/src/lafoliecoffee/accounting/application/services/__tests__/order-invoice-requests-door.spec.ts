import "reflect-metadata";

import { Injectable, Module } from "@nestjs/common";

import { AccountingModule } from "../../../accounting.module.js";
import { Invoices } from "../../../../../invoicing/channels/requests/invoices.js";
import { dependentsOf } from "../../../../../platform/shared/__tests__/module-injections.js";
import { OrderInvoiceRequests } from "../order-invoice-requests.js";

/**
 * **La porte unique des demandes, par application** (`le-bloc-invoicing.md`,
 * § 2.2) : dans La Folie Coffee, une seule classe dépend du canal des
 * demandes (`Invoices`), `OrderInvoiceRequests`. Une autre qui l'injecterait
 * demanderait une pièce sans passer par les gardes typées des bons, ni par
 * la traduction des refus de l'avoir.
 *
 * Le test parcourt les fournisseurs du module de la comptabilité et de tous
 * ceux qu'il importe : il est borné au commerce. Une autre application a sa
 * propre porte et son propre test (Folie Event : `EventInvoiceRequests`).
 */

@Injectable()
class SideDoor {
  constructor(readonly issuer: Invoices) {}
}

@Module({ imports: [AccountingModule], providers: [SideDoor] })
class ModuleWithASideDoor {}

describe("la porte unique des demandes de pièce", () => {
  it("🔴 seule OrderInvoiceRequests dépend du canal des demandes", () => {
    expect(dependentsOf(AccountingModule, Invoices)).toEqual([OrderInvoiceRequests.name]);
  });

  it("une classe de plus qui injecte le canal des demandes est vue", () => {
    expect(dependentsOf(ModuleWithASideDoor, Invoices)).toEqual([
      OrderInvoiceRequests.name,
      SideDoor.name,
    ]);
  });
});
