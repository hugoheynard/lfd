import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SeatingTableFurniture } from "@lfd/backoffice-contracts";

import { CHAIR_CM, CHAIR_REACH_CM, localChairsOf } from "../model/geometry";
import { metresOf } from "../model/room-draft";

const MARGIN_CM = 8;
/** Le cadre ne descend pas en dessous : une petite table y paraît petite. */
const MIN_VIEW_CM = 300;

const METRES = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** **La table et ses chaises, à l'échelle**, pendant qu'on la décrit. */
@Component({
  selector: "lfd-table-preview",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./table-preview.html",
  styleUrl: "./table-preview.scss",
})
export class TablePreview {
  readonly furniture = input.required<SeatingTableFurniture>();

  protected readonly chairRadius = CHAIR_CM / 2;
  protected readonly chairs = computed(() => localChairsOf(this.furniture()));
  protected readonly viewBox = computed(() => {
    const { widthCm, lengthCm } = this.furniture();
    const around = 2 * (CHAIR_REACH_CM + MARGIN_CM);
    const width = Math.max(widthCm + around, MIN_VIEW_CM);
    const height = lengthCm + around;
    return `${-width / 2} ${-height / 2} ${width} ${height}`;
  });
  protected readonly label = computed(() => {
    const { shape, widthCm, lengthCm, seats, arrangement } = this.furniture();
    const width = METRES.format(metresOf(widthCm));
    const size =
      shape === "round"
        ? `ronde de ${width} mètre`
        : `rectangulaire de ${width} sur ${METRES.format(metresOf(lengthCm))} mètre`;
    const chairs = arrangement === "facing" ? "face à face" : "tout autour";
    return `Aperçu : table ${size}, ${seats} places ${chairs}`;
  });
}
