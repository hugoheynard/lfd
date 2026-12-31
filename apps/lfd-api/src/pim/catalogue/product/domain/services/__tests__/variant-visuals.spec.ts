import { photo } from "../../ports/__tests__/fixed-variant-visuals.js";
import { NO_OWN_VISUALS, visualsSeenByVariant } from "../variant-visuals.js";

const HERO = photo("hero", "fiche-ouverture");
const TILE = photo("thumbnail", "fiche-vignette");
const GALLERY = photo("gallery", "fiche-galerie");
const FICHE = [GALLERY, HERO, TILE];
const OWN_HERO = photo("hero", "part-ouverture");
const OWN_TILE = photo("thumbnail", "part-vignette");

describe("visualsSeenByVariant", () => {
  it("sans photo propre, rend les visuels de la fiche tels quels", () => {
    expect(visualsSeenByVariant(FICHE, undefined)).toBe(FICHE);
    expect(visualsSeenByVariant(FICHE, NO_OWN_VISUALS)).toBe(FICHE);
  });

  it("remplace usage par usage : l'autre reste celui de la fiche", () => {
    expect(visualsSeenByVariant(FICHE, { hero: OWN_HERO, thumbnail: null })).toEqual([
      GALLERY,
      OWN_HERO,
      TILE,
    ]);
    expect(visualsSeenByVariant(FICHE, { hero: null, thumbnail: OWN_TILE })).toEqual([
      GALLERY,
      HERO,
      OWN_TILE,
    ]);
  });

  it("ajoute l'usage que la fiche ne porte pas", () => {
    expect(visualsSeenByVariant([], { hero: OWN_HERO, thumbnail: OWN_TILE })).toEqual([
      OWN_HERO,
      OWN_TILE,
    ]);
  });
});
