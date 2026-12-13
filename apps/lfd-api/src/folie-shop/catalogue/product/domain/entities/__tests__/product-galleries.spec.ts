import { DuplicateImageError, InvalidImageReferenceError } from "../../errors/media-errors.js";
import { ProductGalleries } from "../product-galleries.js";

const A = "https://media.test/a.webp";
const B = "https://media.test/b.webp";
const C = "https://media.test/c.webp";

describe("ProductGalleries", () => {
  it("pose une galerie ordonnée ; la même renvoyée ne change rien", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([B, A]);

    expect(galleries?.general).toEqual([B, A]);
    expect(galleries?.withGeneral([B, A])).toBeNull();
    expect(galleries?.withGeneral([A, B])?.general).toEqual([A, B]);
  });

  it("refuse une image deux fois dans la même galerie", () => {
    expect(() => ProductGalleries.EMPTY.withGeneral([A, B, A])).toThrow(DuplicateImageError);
    expect(() => ProductGalleries.EMPTY.withColour("colour-Noir", [A, ` ${A}`])).toThrow(
      DuplicateImageError,
    );
  });

  it("refuse une adresse vide ou qui contient un espace", () => {
    expect(() => ProductGalleries.EMPTY.withGeneral([" "])).toThrow(InvalidImageReferenceError);
    expect(() => ProductGalleries.EMPTY.withGeneral(["a b.webp"])).toThrow(
      InvalidImageReferenceError,
    );
  });

  it("permet la même image dans la galerie générale et dans celle d'une couleur", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([A])?.withColour("colour-Noir", [A]);

    expect(galleries?.colour("colour-Noir")).toEqual([A]);
    expect(galleries?.entries).toEqual([
      { colourId: null, urls: [A] },
      { colourId: "colour-Noir", urls: [A] },
    ]);
  });

  it("une liste vide retire la galerie de la couleur", () => {
    const galleries = ProductGalleries.EMPTY.withColour("colour-Noir", [A])?.withColour(
      "colour-Noir",
      [],
    );

    expect(galleries?.colour("colour-Noir")).toEqual([]);
    expect(galleries?.entries).toEqual([]);
  });

  it("repointe à la place, et ne garde la nouvelle image qu'une fois par galerie", () => {
    const galleries = ProductGalleries.rehydrate([
      { colourId: null, urls: [A, B, C] },
      { colourId: "colour-Noir", urls: [C, A] },
    ]);

    const next = galleries.repointed(A, C);

    expect(next?.general).toEqual([C, B]);
    expect(next?.colour("colour-Noir")).toEqual([C]);
    expect(galleries.repointed("https://media.test/absente.webp", C)).toBeNull();
    expect(galleries.repointed(A, A)).toBeNull();
  });

  it("relit ce qu'il range", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([A])?.withColour("colour-Vert", [B, C]);
    const entries = galleries?.entries ?? [];

    expect(ProductGalleries.rehydrate(entries).entries).toEqual(entries);
    expect(galleries?.shows(C)).toBe(true);
    expect(galleries?.shows("https://media.test/z.webp")).toBe(false);
  });

  it("ôte les blancs autour d'une adresse : la même galerie écrite avec des blancs ne change rien", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([A, B]);

    expect(galleries?.withGeneral([` ${A} `, B])).toBeNull();
    expect(galleries?.general).toEqual([A, B]);
  });

  it("une galerie vide sur une galerie absente ne change rien", () => {
    expect(ProductGalleries.EMPTY.withGeneral([])).toBeNull();
    expect(ProductGalleries.EMPTY.withColour("colour-Noir", [])).toBeNull();
  });

  it("vider la générale ne touche pas aux galeries de couleur, et inversement", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([A])?.withColour("colour-Noir", [B]);

    expect(galleries?.withGeneral([])?.colour("colour-Noir")).toEqual([B]);
    expect(galleries?.withColour("colour-Noir", [])?.general).toEqual([A]);
  });

  it("permet la même image dans deux galeries de couleur", () => {
    const galleries = ProductGalleries.EMPTY.withColour("colour-Noir", [A])?.withColour(
      "colour-Vert",
      [A],
    );

    expect(galleries?.colour("colour-Noir")).toEqual([A]);
    expect(galleries?.colour("colour-Vert")).toEqual([A]);
  });

  it("refuse une adresse de 2049 caractères, accepte 2048", () => {
    const base = "https://media.test/";
    const fits = base + "a".repeat(2048 - base.length);

    expect(ProductGalleries.EMPTY.withGeneral([fits])?.general).toEqual([fits]);
    expect(() => ProductGalleries.EMPTY.withGeneral([`${fits}a`])).toThrow(
      InvalidImageReferenceError,
    );
  });

  it("un refus ne modifie pas les galeries : elles sont immuables", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([A]);

    expect(() => galleries?.withGeneral([B, B])).toThrow(DuplicateImageError);
    expect(galleries?.general).toEqual([A]);
  });

  it("repointe une image qui ne paraît que dans une galerie de couleur", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([B])?.withColour("colour-Noir", [A, B]);

    const next = galleries?.repointed(A, C);

    expect(next?.general).toEqual([B]);
    expect(next?.colour("colour-Noir")).toEqual([C, B]);
    expect(galleries?.colour("colour-Noir")).toEqual([A, B]);
  });

  // Doublon que le repointage créerait : `to` est déjà dans la galerie, AVANT `from`.
  // La règle dit « à la place de `from` » : `to` prend la place de `from`, l'ancienne place de `to` se ferme.
  it("repointe à la place de l'ancienne image quand la nouvelle la précédait déjà", () => {
    const galleries = ProductGalleries.EMPTY.withGeneral([C, B, A]);

    expect(galleries?.repointed(A, C)?.general).toEqual([B, C]);
  });

  it("repointe aussi la galerie d'une couleur retirée de l'axe, que la vue ne montre plus", () => {
    const galleries = ProductGalleries.rehydrate([{ colourId: "colour-Retiree", urls: [A] }]);

    expect(galleries.repointed(A, B)?.colour("colour-Retiree")).toEqual([B]);
  });

  it("relire écarte une galerie de couleur vide, et lit une générale absente comme vide", () => {
    const galleries = ProductGalleries.rehydrate([{ colourId: "colour-Noir", urls: [] }]);

    expect(galleries.entries).toEqual([]);
    expect(galleries.general).toEqual([]);
  });

  it("relire ne partage pas les tableaux de l'appelant", () => {
    const urls = [A];
    const galleries = ProductGalleries.rehydrate([{ colourId: null, urls }]);

    urls.push(B);

    expect(galleries.general).toEqual([A]);
  });
});
