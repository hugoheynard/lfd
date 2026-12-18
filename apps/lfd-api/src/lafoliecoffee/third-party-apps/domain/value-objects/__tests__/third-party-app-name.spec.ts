import { InvalidThirdPartyAppListNameError } from "../../errors/third-party-app-errors.js";
import { ThirdPartyAppName, normalizedAppNameKey } from "../third-party-app-name.js";

describe("ThirdPartyAppName", () => {
  it("rogne le nom, et sa clé ignore casse et espaces", () => {
    const name = ThirdPartyAppName.of("  Uber Eats ");

    expect(name.value).toBe("Uber Eats");
    expect(name.key).toBe("uber eats");
    expect(normalizedAppNameKey(" UBER EATS")).toBe(name.key);
  });

  it("accepte 60 caractères, refuse 61", () => {
    expect(ThirdPartyAppName.of("a".repeat(60)).value).toHaveLength(60);
    expect(() => ThirdPartyAppName.of("a".repeat(61))).toThrow(InvalidThirdPartyAppListNameError);
  });

  it("refuse un nom blanc", () => {
    expect(() => ThirdPartyAppName.of("   ")).toThrow(/nom vide/u);
  });
});
