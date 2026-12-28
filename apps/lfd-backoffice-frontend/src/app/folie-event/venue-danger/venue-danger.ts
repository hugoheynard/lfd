import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { FolieEventVenueView } from '@lfd/backoffice-contracts';
import { FoldCalloutComponent, FoldDangerZoneComponent } from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { ProgrammeService } from '../data/programme.service';

/** **Retirer un lieu du service.** Il se remet en service depuis sa fiche. */
@Component({
  selector: 'app-fe-venue-danger',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldDangerZoneComponent],
  templateUrl: './venue-danger.html',
})
export class VenueDanger {
  private readonly api = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly venue = input.required<FolieEventVenueView>();
  readonly archived = output();

  async archive(): Promise<void> {
    const { id, version } = this.venue();
    const done = await this.gesture.run('Le lieu n’a pas pu être archivé : réessayez.', () =>
      this.api.moveVenue(id, 'archive', version),
    );
    if (done) {
      this.notify.success('Lieu archivé.');
      this.archived.emit();
    }
  }
}
