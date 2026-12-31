import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { FolieEventPublicPartnerView } from '@lfd/folie-event-contracts';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';

/** **Les partenaires de la soirée** : un logo, ou un nom, qui mène à leur site s'ils en ont un. */
@Component({
  selector: 'app-partner-logos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MediaWidthPipe],
  templateUrl: './partner-logos.html',
  styleUrl: './partner-logos.scss',
})
export class PartnerLogos {
  readonly partners = input.required<readonly FolieEventPublicPartnerView[]>();
}
