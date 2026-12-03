import "reflect-metadata";

import { Injectable, Module } from "@nestjs/common";

import { AccountingModule } from "../../../accounting.module.js";
import { Invoices } from "../../../../../invoicing/channels/requests/invoices.js";
import { OrderInvoiceRequests } from "../order-invoice-requests.js";

/**
 * **La porte unique des demandes** (`plan-bloc-invoicing.md`, § 3.3) : une
 * seule classe de l'application dépend du canal des demandes (`Invoices`),
 * `OrderInvoiceRequests`.
 * Une autre qui l'injecterait demanderait une pièce sans passer par les
 * gardes typées des bons, ni par la traduction des refus de l'avoir.
 *
 * Le test parcourt les fournisseurs du module de la comptabilité et de tous
 * ceux qu'il importe, et lit ce que chaque classe reçoit au constructeur —
 * par son type comme par un jeton `@Inject`.
 */

type Constructor = abstract new (...args: never[]) => unknown;

function isConstructor(value: unknown): value is Constructor {
  return typeof value === "function";
}

/** Les classes fournies par un module et par ceux qu'il importe, sans doublon. */
function providedClasses(root: Constructor): ReadonlySet<Constructor> {
  const seen = new Set<unknown>();
  const classes = new Set<Constructor>();
  const visit = (module: unknown): void => {
    if (seen.has(module) || !isConstructor(module)) {
      return;
    }
    seen.add(module);
    const providers: unknown = Reflect.getMetadata("providers", module);
    const listed: readonly unknown[] = Array.isArray(providers) ? providers : [];
    for (const provider of listed) {
      const useClass: unknown =
        typeof provider === "object" && provider !== null && "useClass" in provider
          ? provider.useClass
          : provider;
      if (isConstructor(useClass)) {
        classes.add(useClass);
      }
    }
    const imports: unknown = Reflect.getMetadata("imports", module);
    const importedModules: readonly unknown[] = Array.isArray(imports) ? imports : [];
    for (const imported of importedModules) {
      visit(imported);
    }
  };
  visit(root);
  return classes;
}

/** Ce que la classe reçoit : les types du constructeur, et les jetons `@Inject`. */
function injectedInto(type: Constructor): readonly unknown[] {
  const params: unknown = Reflect.getMetadata("design:paramtypes", type);
  const tokens: unknown = Reflect.getMetadata("self:paramtypes", type);
  const tokenEntries: readonly unknown[] = Array.isArray(tokens) ? tokens : [];
  const byType: readonly unknown[] = Array.isArray(params) ? params : [];
  const byToken = tokenEntries.map((entry) =>
    typeof entry === "object" && entry !== null && "param" in entry ? entry.param : entry,
  );
  return [...byType, ...byToken];
}

function dependentsOf(root: Constructor, token: Constructor): readonly string[] {
  return [...providedClasses(root)]
    .filter((type) => injectedInto(type).includes(token))
    .map((type) => type.name)
    .sort();
}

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
