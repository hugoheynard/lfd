import { labelFromFileName } from "../label-from-file-name.js";

describe("labelFromFileName", () => {
  it.each([
    ["croissant-beurre.jpg", "croissant beurre"],
    ["Tarte_aux__pommes_02.JPEG", "Tarte aux pommes 02"],
    ["demi-baguette_01.png", "demi-baguette 01"],
    ["Pain de campagne - face.webp", "Pain de campagne - face"],
    ["croissant (2).jpg", "croissant (2)"],
    ["Photo équipe fournil.jpg", "Photo équipe fournil"],
    ["brioche.v2.jpg", "brioche.v2"],
  ])("reprend le nom donné à la main : %s", (fileName, label) => {
    expect(labelFromFileName(fileName)).toBe(label);
  });

  it.each([
    "",
    ".jpg",
    "IMG_4032.JPG",
    "DSC0012.jpg",
    "_DSC0012.jpg",
    "P1010001.jpg",
    "PXL_20261230_101112.jpg",
    "20261230_101112.jpg",
    "image.png",
    "image-1200.png",
    "WhatsApp Image 2026-12-30 at 10.11.12.jpeg",
    "Capture d’écran 2026-12-30 à 10.11.12.png",
    "123e4567-e89b-42d3-a456-426614174000.png",
    `${"deadbeef".repeat(8)}.png`,
  ])("laisse vide un nom que personne n'a écrit : « %s »", (fileName) => {
    expect(labelFromFileName(fileName)).toBe("");
  });

  it("recompose les accents décomposés d'un Mac, sinon la recherche les rate", () => {
    expect(labelFromFileName("éclair.jpg".normalize("NFD"))).toBe("éclair");
  });

  it("ne garde ni dossier, ni caractère invisible", () => {
    expect(labelFromFileName("../../lot 1\\tarte\u202E\u0000 citron.jpg")).toBe("tarte citron");
  });

  it("borne la longueur, sans couper un mot quand il y en a plusieurs", () => {
    const long = labelFromFileName(`${"brioche ".repeat(30)}.jpg`);
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith("brioche")).toBe(true);
    expect(labelFromFileName(`${"z".repeat(300)}.jpg`)).toHaveLength(120);
  });
});
