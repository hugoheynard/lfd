import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { WeekDay } from '../data/week';

/**
 * **Les traits du défilement**, au téléphone : un par jour, celui qu'on regarde s'allonge.
 * Le même dessin que les incontournables de la boutique ; ici chaque trait porte le nom de
 * son jour et ce qu'il contient, et sa couleur dit s'il s'y passe quelque chose.
 */
@Component({
  selector: 'app-fe-week-marks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './week-marks.html',
  styleUrl: './week-marks.scss',
})
export class WeekMarks {
  readonly days = input.required<readonly WeekDay[]>();
  /** Le rang du jour en tête. */
  readonly shown = input.required<number>();
  readonly picked = output<number>();
}
