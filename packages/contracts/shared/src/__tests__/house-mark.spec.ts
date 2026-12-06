import { HOUSE_MARK_PATH, houseMarkUrl } from "../house-mark.js";

describe("l'adresse du logo de la maison", () => {
  it("est absolue : l'origine de la boutique, puis le chemin du fichier", () => {
    expect(houseMarkUrl("https://shop.example")).toBe("https://shop.example/brand/lfc-mark.png");
  });

  it("ne double pas la barre d'une origine qui en finit par une", () => {
    expect(houseMarkUrl("https://shop.example//")).toBe(`https://shop.example/${HOUSE_MARK_PATH}`);
  });

  it("n'existe pas sans origine", () => {
    expect(houseMarkUrl(null)).toBeNull();
    expect(houseMarkUrl("")).toBeNull();
  });
});
