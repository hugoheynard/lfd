import { ClientSearchTerm } from "../client-search-term.js";

describe("ClientSearchTerm", () => {
  it("coupe en mots, sans casse ni accent", () => {
    expect(ClientSearchTerm.of("  Léa   MARTIN ").words).toEqual(["lea", "martin"]);
  });

  it("un SIRET dicté par groupes garde ses chiffres", () => {
    expect(ClientSearchTerm.of("812 456 789").digits).toBe("812456789");
  });

  it("un téléphone international rejoint sa forme nationale", () => {
    expect(ClientSearchTerm.of("+33 6 12 34").phoneKey).toBe("061234");
  });

  it("trop peu de chiffres, ou des lettres : pas un numéro", () => {
    expect(ClientSearchTerm.of("812").digits).toBeNull();
    expect(ClientSearchTerm.of("C-83M26Z").phoneKey).toBeNull();
  });
});
