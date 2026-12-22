import { ClientFinder, type FoundClients } from "../../../domain/ports/client-finder.js";
import type { ClientSearchTerm } from "../../../domain/value-objects/client-search-term.js";
import { SearchClientsHandler } from "../search-clients.handler.js";
import { SearchClientsQuery } from "../search-clients.query.js";

class FakeFinder extends ClientFinder {
  asked: ClientSearchTerm | null = null;

  search(term: ClientSearchTerm): Promise<FoundClients> {
    this.asked = term;
    const company = { companyId: "c1", raisonSociale: "SARL Gîte", enseigne: "" };
    return Promise.resolve({
      companies: [{ ...company, reference: "C-1" }],
      contacts: [{ ...company, firstName: "Rose", lastName: "", email: "rose@gite.test" }],
    });
  }
}

describe("SearchClientsHandler", () => {
  it("nomme la société par sa raison sociale faute d'enseigne, et la personne sans blanc en trop", async () => {
    const finder = new FakeFinder();
    const view = await new SearchClientsHandler(finder).execute(new SearchClientsQuery("Gîte"));

    expect(finder.asked?.words).toEqual(["gite"]);
    expect(view.companies).toEqual([{ companyId: "c1", name: "SARL Gîte", reference: "C-1" }]);
    expect(view.contacts).toEqual([
      { companyId: "c1", companyName: "SARL Gîte", name: "Rose", email: "rose@gite.test" },
    ]);
  });
});
