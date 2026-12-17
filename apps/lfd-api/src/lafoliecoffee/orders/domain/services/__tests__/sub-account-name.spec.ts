import { subAccountNameOf } from "../sub-account-name.js";

const named = (enseigne: string, raisonSociale = "") => ({ enseigne, raisonSociale });

describe("subAccountNameOf", () => {
  it("dit « principal - sous-compte », chacun sous son enseigne, sinon sa raison sociale", () => {
    const parentCompany = named("", "SA Groupe des Cimes");
    expect(subAccountNameOf({ ...named("Chalet Edelweiss"), parentCompany })).toBe(
      "SA Groupe des Cimes - Chalet Edelweiss",
    );
  });

  it("ne répète pas le principal que le sous-compte nomme déjà, sans regarder la casse", () => {
    const parentCompany = named("Club Med");
    expect(subAccountNameOf({ ...named("CLUB MED Tignes"), parentCompany })).toBe(
      "CLUB MED Tignes",
    );
    expect(subAccountNameOf({ ...named("Club Med"), parentCompany })).toBe("Club Med");
  });

  it("un début de mot n'est pas le nom du principal", () => {
    expect(subAccountNameOf({ ...named("Clubhouse"), parentCompany: named("Club") })).toBe(
      "Club - Clubhouse",
    );
  });

  it("`null` hors d'un sous-compte", () => {
    expect(subAccountNameOf(null)).toBeNull();
    expect(subAccountNameOf({ ...named("Hôtel"), parentCompany: null })).toBeNull();
  });
});
