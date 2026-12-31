import { labelsMatching } from "../label-search.js";

const LABELS = ["Éclair café", "Mini-croissant", "Croissant beurre", "Pain", "IMG_2031", ""];

describe("labelsMatching", () => {
  it.each([
    ["une autre casse", "CROISSANT BEURRE", ["Croissant beurre"]],
    ["sans accent", "eclair cafe", ["Éclair café"]],
    ["un accent décomposé", "éclair".normalize("NFD"), ["Éclair café"]],
    ["une lettre oubliée", "croisant", ["Mini-croissant", "Croissant beurre"]],
    ["deux lettres inversées", "éclari", ["Éclair café"]],
    ["une lettre en trop", "eclairr", ["Éclair café"]],
    ["une lettre remplacée", "eclaur", ["Éclair café"]],
    ["le début d'un mot, avec une faute", "crosi", ["Mini-croissant", "Croissant beurre"]],
    ["les mots dans le désordre", "beurre crois", ["Croissant beurre"]],
    ["une sous-chaîne au milieu d'un mot", "issant", ["Mini-croissant", "Croissant beurre"]],
    ["un nom d'appareil", "img_2031", ["IMG_2031"]],
    ["de la ponctuation seule", "_", ["IMG_2031"]],
  ])("trouve avec %s", (_case, typed, expected) => {
    expect(labelsMatching(LABELS, typed)).toEqual(expected);
  });

  it("ne rend les approchées que si rien ne répond exactement", () => {
    expect(labelsMatching(["Tarte", "Carte"], "tarte")).toEqual(["Tarte"]);
    expect(labelsMatching(["Carte"], "tarte")).toEqual(["Carte"]);
  });

  it("ne tolère aucune faute sur un mot de trois lettres", () => {
    expect(labelsMatching(["Thé"], "tha")).toEqual([]);
  });

  it("n'approche jamais un numéro : une photo voisine est une autre photo", () => {
    expect(labelsMatching(["IMG_2032"], "2031")).toEqual([]);
  });

  it("exige chaque mot tapé", () => {
    expect(labelsMatching(LABELS, "croissant chocolat")).toEqual([]);
  });
});
