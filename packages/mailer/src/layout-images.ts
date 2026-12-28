import type { LayoutImage, LayoutInput } from "./layout-input.js";

/** Les images en ligne d'un e-mail, dans l'ordre : `image`, puis `images`. */
export function imagesOf(input: LayoutInput): readonly LayoutImage[] {
  return [...(input.image === undefined ? [] : [input.image]), ...(input.images ?? [])];
}
