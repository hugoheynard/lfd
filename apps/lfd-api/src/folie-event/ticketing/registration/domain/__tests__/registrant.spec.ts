import { Registrant } from "../registrant.js";
import { InvalidRegistrationError } from "../registration-errors.js";

describe("Registrant — qui s'inscrit", () => {
  it("range l'adresse en minuscules, sans toucher aux alias", () => {
    const who = Registrant.of({
      email: " Ana+Soiree@Example.FR ",
      name: "  Ana   Lopez ",
      language: "en",
    });
    expect(who).toMatchObject({
      email: "ana+soiree@example.fr",
      name: "Ana Lopez",
      language: "en",
    });
  });

  it.each([
    ["une adresse illisible", { email: "ana-at-example.fr", name: "Ana" }],
    ["un nom vide", { email: "ana@example.fr", name: "   " }],
    ["un nom trop long", { email: "ana@example.fr", name: "a".repeat(121) }],
  ])("refuse %s", (_case, input) => {
    expect(() => Registrant.of({ ...input, language: "fr" })).toThrow(InvalidRegistrationError);
  });
});
