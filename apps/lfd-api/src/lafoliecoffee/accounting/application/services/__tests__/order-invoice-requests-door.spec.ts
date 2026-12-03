import "reflect-metadata";

import { Injectable, Module } from "@nestjs/common";

import { AccountingModule } from "../../../accounting.module.js";
import { InvoiceIssuer } from "../../../../../invoicing/invoice/application/invoice-issuer.js";
import { OrderInvoiceRequests } from "../order-invoice-requests.js";

/**
 * **La porte unique des demandes** (`plan-bloc-invoicing.md`, § 3.3) : une
 * seule classe de l'application dépend de l'émetteur, `OrderInvoiceRequests`.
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
  constructor(readonly issuer: InvoiceIssuer) {}
}

@Module({ imports: [AccountingModule], providers: [SideDoor] })
class ModuleWithASideDoor {}

describe("la porte unique des demandes de pièce", () => {
  it("🔴 seule OrderInvoiceRequests dépend de l'émetteur", () => {
    expect(dependentsOf(AccountingModule, InvoiceIssuer)).toEqual([OrderInvoiceRequests.name]);
  });

  it("une classe de plus qui injecte l'émetteur est vue", () => {
    expect(dependentsOf(ModuleWithASideDoor, InvoiceIssuer)).toEqual([
      OrderInvoiceRequests.name,
      SideDoor.name,
    ]);
  });
});
