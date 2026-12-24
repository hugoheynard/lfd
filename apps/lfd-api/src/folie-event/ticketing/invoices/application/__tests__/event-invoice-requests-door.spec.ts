import "reflect-metadata";

import { Injectable, Module } from "@nestjs/common";

import {
  Invoices,
  StandaloneCreditNotes,
} from "../../../../../invoicing/channels/requests/index.js";
import { dependentsOf } from "../../../../../platform/shared/__tests__/module-injections.js";
import { FolieEventModule } from "../../../../folie-event.module.js";
import { EventInvoiceRequests } from "../event-invoice-requests.js";

/**
 * **La porte unique de Folie Event vers la facture** (`plan-e5.md`, § 12.5 ;
 * `le-bloc-invoicing.md`, § 2.2) : dans toute l'application, une seule classe
 * injecte `Invoices` et `StandaloneCreditNotes`. Une autre demanderait une
 * pièce sans l'application émettrice `folie-event`, ou sans passer par la
 * facture d'une commande.
 */

@Injectable()
class SideDoor {
  constructor(readonly credits: StandaloneCreditNotes) {}
}

@Module({ imports: [FolieEventModule], providers: [SideDoor] })
class ModuleWithASideDoor {}

describe("la porte unique de Folie Events vers la facture", () => {
  it("🔴 seule EventInvoiceRequests dépend du canal des demandes", () => {
    expect(dependentsOf(FolieEventModule, Invoices)).toEqual([EventInvoiceRequests.name]);
  });

  it("🔴 seule EventInvoiceRequests demande un avoir", () => {
    expect(dependentsOf(FolieEventModule, StandaloneCreditNotes)).toEqual([
      EventInvoiceRequests.name,
    ]);
  });

  it("une classe de plus qui demande un avoir est vue", () => {
    expect(dependentsOf(ModuleWithASideDoor, StandaloneCreditNotes)).toEqual([
      EventInvoiceRequests.name,
      SideDoor.name,
    ]);
  });
});
