import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { FolieShopCollectionSchedule } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import {
  instantLabel,
  isoOfLocalInput,
  localInputOf,
  WINDOW_STATE_LABELS,
  windowState,
} from '../data/collection-window';
import { CollectionsService } from '../data/collections.service';
import { playProductGesture } from '../data/product-gesture';

/**
 * **La fenêtre d'affichage d'une collection** (`plan-catalogue.md`, § 5.11) :
 * un début et une fin, chacun facultatif ; la collection se montre entre les
 * deux, lus au `Clock` du serveur. L'écran dit « visible maintenant /
 * programmée / terminée » d'après l'heure du navigateur, **à titre
 * indicatif**. Le domaine refuse une fin avant le début, dans ses mots.
 */
@Component({
  selector: 'app-collection-window-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldDateComponent, FoldElementTitleComponent],
  templateUrl: './collection-window-card.html',
  styleUrl: './collection-window-card.scss',
})
export class CollectionWindowCard {
  private readonly api = inject(CollectionsService);
  private readonly notify = inject(NotifyService);

  readonly collectionId = input.required<string>();
  readonly schedule = input.required<FolieShopCollectionSchedule>();
  readonly archived = input(false);
  readonly editable = input(false);
  /** L'instant de référence, en millisecondes ; la page le pose à chaque lecture. */
  readonly now = input.required<number>();

  readonly changed = output();

  /** Les champs `datetime-local` — publics pour que la spec joue le geste. */
  readonly draftStart = signal('');
  readonly draftEnd = signal('');
  protected readonly busy = signal(false);

  protected readonly stateLabel = computed(() =>
    this.archived()
      ? 'Archivée : elle ne se montre pas'
      : WINDOW_STATE_LABELS[windowState(this.schedule(), this.now())],
  );
  protected readonly summary = computed(() => {
    const start = instantLabel(this.schedule().startsAt);
    const end = instantLabel(this.schedule().endsAt);
    if (start === null && end === null) {
      return 'Sans début ni fin : montrée tant qu’elle est en service.';
    }
    return [start === null ? null : `du ${start}`, end === null ? null : `jusqu’au ${end}`]
      .filter((part): part is string => part !== null)
      .join(' ');
  });
  protected readonly changedDraft = computed(
    () =>
      isoOfLocalInput(this.draftStart()) !== this.schedule().startsAt ||
      isoOfLocalInput(this.draftEnd()) !== this.schedule().endsAt,
  );

  constructor() {
    effect(() => {
      const schedule = this.schedule();
      this.draftStart.set(localInputOf(schedule.startsAt));
      this.draftEnd.set(localInputOf(schedule.endsAt));
    });
  }

  /** Un champ vidé ouvre son bord. */
  save(): Promise<void> {
    const payload = {
      startsAt: isoOfLocalInput(this.draftStart()),
      endsAt: isoOfLocalInput(this.draftEnd()),
    };
    return playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success: 'Fenêtre enregistrée.',
      fallback: 'La fenêtre n’a pas pu être enregistrée.',
      gesture: () => this.api.schedule(this.collectionId(), payload),
      done: () => this.changed.emit(),
    });
  }
}
