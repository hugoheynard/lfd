import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { BasketTrendView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';

import { Chart, type ChartOption } from '../../../../shared/chart/chart';
import { familySparkOption, familyValues, type FamilyMeasure } from '../basket-charts';
import { familyKeyOf } from '../basket-format';

interface FamilyTile {
  readonly key: string;
  readonly name: string;
  readonly value: string;
  readonly gap: string;
  readonly chart: ChartOption;
}

const TENTHS = 10;
const CENTS = 100;

/**
 * **Une vignette par famille** : une petite famille qui grimpe se perd dans un
 * empilement, pas ici. Toutes partagent la même échelle, sinon une famille à
 * dix centimes paraîtrait aussi haute que la première. Un clic ouvre ses articles.
 */
@Component({
  selector: 'app-basket-families',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Chart],
  templateUrl: './basket-families.html',
  styleUrl: './basket-families.scss',
})
export class BasketFamilies {
  readonly view = input.required<BasketTrendView>();
  readonly measure = input.required<FamilyMeasure>();
  readonly colors = input.required<ReadonlyMap<string, string>>();
  /** La famille dont les articles sont ouverts. */
  readonly selected = input<string | null>(null);
  readonly picked = output<string>();

  protected readonly tiles = computed<readonly FamilyTile[]>(() => {
    const view = this.view();
    const measure = this.measure();
    const series = view.families.map((_, rank) => familyValues(view, rank, measure));
    const max = Math.max(1, ...series.flat().map((value) => value ?? 0));
    return view.families.map((family, rank) => {
      const key = familyKeyOf(family.familyId);
      const known = (series[rank] ?? []).filter((value) => value !== null);
      const last = known.at(-1) ?? 0;
      return {
        key,
        name: family.name,
        value: wordsOf(last, measure),
        gap: gapOf(last - (known[0] ?? 0), measure),
        chart: familySparkOption(view, rank, measure, max, this.colors().get(key) ?? ''),
      };
    });
  });
}

function wordsOf(value: number, measure: FamilyMeasure): string {
  return measure === 'euros'
    ? formatCents(Math.round(value * CENTS))
    : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
}

/** L'écart depuis le premier pas qui a vendu ; une part se compare en points. */
function gapOf(gap: number, measure: FamilyMeasure): string {
  const scale = measure === 'euros' ? CENTS : TENTHS;
  const rounded = Math.round(gap * scale) / scale;
  if (rounded === 0) {
    return 'Stable';
  }
  const sign = rounded > 0 ? '+' : '−';
  const size = Math.abs(rounded);
  return measure === 'euros'
    ? `${sign}${formatCents(Math.round(size * CENTS))}`
    : `${sign}${size.toLocaleString('fr-FR')} ${size >= 2 ? 'points' : 'point'}`;
}
