import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FoldPageLayoutComponent } from 'fold-ng';

import { VenueSpaces } from '../venue-spaces/venue-spaces';

/**
 * **Les espaces d'un lieu**, seuls : pour qui place les clients sans tenir le programme, et
 * n'a donc pas accès à la page du lieu.
 */
@Component({
  selector: 'app-fe-seating-rooms-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldPageLayoutComponent, VenueSpaces],
  templateUrl: './seating-rooms-page.html',
})
export class SeatingRoomsPage {
  /** Le segment `:id` de la route : le lieu. */
  readonly id = input.required<string>();
}
