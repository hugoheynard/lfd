import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";

import { type Guide, type Measure, measureLabel } from "../model/alignment";
import type { FloorPoint } from "../model/geometry";
import { FloorScale } from "./floor-scale";

/** La largeur d'un signe, pour le fond de l'étiquette. */
const GLYPH_EM = 0.56;
/** La hauteur des chiffres, en pixels. */
const TEXT_PX = 11;

/** **Repères et cotes** : ce qui est aligné, et à quelle distance. Rien ne s'y clique. */
@Component({
  // Un groupe SVG, dans le dessin de la salle.
  selector: "g[lfdFloorGuides]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./floor-guides.html",
  styleUrl: "./floor-guides.scss",
  host: { "aria-hidden": "true" },
})
export class FloorGuides {
  readonly guides = input<readonly Guide[]>([]);
  readonly measures = input<readonly Measure[]>([]);
  /** La taille des noms sur le plan : un repli, tant que l'écran n'est pas mesuré. */
  readonly labelSize = input.required<number>();

  private readonly scale = inject(FloorScale, { optional: true });
  /** La hauteur des chiffres : la même à l'écran quel que soit le zoom. */
  protected readonly textSize = computed(() => {
    const cmPerPx = this.scale?.cmPerPx() ?? null;
    return cmPerPx === null ? this.labelSize() * 0.6 : TEXT_PX * cmPerPx;
  });

  protected readonly labels = computed(() => {
    const size = this.textSize();
    return this.measures().map(({ from, to, cm }) => {
      const text = measureLabel(cm);
      const width = (text.length * GLYPH_EM + 0.8) * size;
      const height = size * 1.5;
      const span = Math.hypot(to.xCm - from.xCm, to.yCm - from.yCm);
      const along = span === 0 ? { x: 1, y: 0 } : unit(from, to, span);
      // Trop court pour porter son étiquette, le trait la laisse à côté de lui.
      const lying = Math.abs(along.x) >= Math.abs(along.y);
      const aside = span < (lying ? width : height) * 1.2 ? (lying ? height : width / 2 + size) : 0;
      const at = {
        xCm: (from.xCm + to.xCm) / 2 - along.y * aside,
        yCm: (from.yCm + to.yCm) / 2 + along.x * aside,
      };
      const cap = size * 0.35;
      return {
        text,
        width,
        height,
        path: [from, to]
          .map(
            ({ xCm, yCm }) =>
              `M${xCm - along.y * cap} ${yCm + along.x * cap}L${xCm + along.y * cap} ${yCm - along.x * cap}`,
          )
          .concat(`M${from.xCm} ${from.yCm}L${to.xCm} ${to.yCm}`)
          .join(""),
        transform: `translate(${at.xCm} ${at.yCm})`,
      };
    });
  });
}

function unit(from: FloorPoint, to: FloorPoint, length: number) {
  return { x: (to.xCm - from.xCm) / length, y: (to.yCm - from.yCm) / length };
}
