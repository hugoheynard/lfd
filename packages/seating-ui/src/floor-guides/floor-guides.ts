import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

import { type Guide, type Measure, measureLabel } from "../model/alignment";

/** La largeur d'un signe, pour le fond de l'étiquette. */
const GLYPH_EM = 0.58;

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
  /** La hauteur des chiffres, en centimètres du plan. */
  readonly labelSize = input.required<number>();

  protected readonly labels = computed(() => {
    const size = this.labelSize();
    return this.measures().map((held) => {
      const text = measureLabel(held.cm);
      const width = text.length * size * GLYPH_EM + size * 0.6;
      const xCm = (held.from.xCm + held.to.xCm) / 2;
      const yCm = (held.from.yCm + held.to.yCm) / 2;
      return { ...held, text, width, height: size * 1.4, transform: `translate(${xCm} ${yCm})` };
    });
  });
}
