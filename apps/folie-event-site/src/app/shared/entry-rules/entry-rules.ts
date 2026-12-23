import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FolieEventPublicText } from '@lfd/folie-event-contracts';

/** **À savoir avant de venir** : l'âge minimum et les conditions d'entrée. Rien à dire : rien à l'écran. */
@Component({
  selector: 'app-entry-rules',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entry-rules.html',
  styleUrl: './entry-rules.scss',
})
export class EntryRules {
  readonly minimumAge = input.required<number | null>();
  readonly conditions = input.required<FolieEventPublicText | null>();
  protected readonly shown = computed(
    () => this.minimumAge() !== null || this.conditions() !== null,
  );
}
