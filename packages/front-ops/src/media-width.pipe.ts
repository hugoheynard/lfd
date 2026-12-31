import { Pipe, type PipeTransform } from "@angular/core";

import { sizedMedia, type SHEET_WIDTHS, type TILE_WIDTHS } from "./media-source.js";

/** Les largeurs communes, et elles seules : chaque largeur de plus se facture par image. */
export type MediaWidth = (typeof TILE_WIDTHS)[number] | (typeof SHEET_WIDTHS)[number];

/**
 * La même image à la largeur où on l'affiche, **dans la balise** :
 * `[src]="image.url | mediaWidth: 360"`.
 *
 * C'est la forme que la porte `light-images` reconnaît : la réduction se lit à
 * l'endroit où l'image se demande. Viser le double de la largeur affichée, pour
 * les écrans à forte densité. Une image de l'application, un SVG et une URL
 * locale (`blob:`) passent inchangés.
 *
 * ⚠️ Pas pour une URL signée : la réduction en perd les paramètres.
 */
@Pipe({ name: "mediaWidth" })
export class MediaWidthPipe implements PipeTransform {
  transform(url: string, width: MediaWidth): string {
    return sizedMedia(url, width);
  }
}
