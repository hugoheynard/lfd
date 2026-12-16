import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type {
  FolieShopArticleForecastView,
  FolieShopLocationForecastView,
  FolieShopVelocityWindow,
} from '@lfd/backoffice-contracts';
import { FoldDataTableComponent, type FoldTableColumn } from 'fold-ng';

import { velocityLabel, weeksLabel } from '../data/planning-words';

type Location = FolieShopLocationForecastView;

function velocityOn(window: FolieShopVelocityWindow): FoldTableColumn<Location> {
  return {
    key: `velocity-${String(window)}`,
    label: `Par semaine, sur ${String(window)} semaines`,
    numeric: true,
    value: ({ velocities }) =>
      velocityLabel(velocities.find((one) => one.window === window)?.piecesPerWeek ?? null),
  };
}

const COLUMNS: readonly FoldTableColumn<Location>[] = [
  { key: 'location', label: 'Point de vente', value: (row) => row.locationName },
  velocityOn(4),
  velocityOn(12),
  velocityOn(52),
  { key: 'available', label: 'En stock', numeric: true, value: (row) => row.available },
  {
    key: 'coverage',
    label: 'Tient encore',
    value: ({ coverageWeeks }) => (coverageWeeks === null ? '—' : weeksLabel(coverageWeeks)),
  },
  { key: 'reliability', label: 'Fiabilité', value: (row) => row.reliability.note },
];

/**
 * **Les prévisions d'un article, point de vente par point de vente**
 * (`plan-stock.md`, § 10.3). Une semaine de rupture ne compte pas : elle
 * ferait croire qu'on vend moins. Aucun appel.
 */
@Component({
  selector: 'app-location-forecasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldDataTableComponent],
  templateUrl: './location-forecasts.html',
  styleUrl: './location-forecasts.scss',
})
export class LocationForecasts {
  readonly forecast = input.required<FolieShopArticleForecastView>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Location): string => row.locationId;
}
