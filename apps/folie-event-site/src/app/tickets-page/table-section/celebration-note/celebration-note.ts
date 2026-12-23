import {
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type {
  FolieEventCelebrationKind,
  FolieEventCelebrationView,
} from '@lfd/folie-event-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldCheckboxComponent,
  FoldSelectComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { type Choice, ChoiceList } from '../../../shared/choice-list/choice-list';
import { Gesture } from '../../../shared/gesture';
import { TableApi } from '../../../shared/table/table-api';

const KINDS: readonly Choice<FolieEventCelebrationKind>[] = [
  { key: 'birthday', label: 'Un anniversaire' },
  { key: 'wedding', label: 'Un mariage' },
  { key: 'other', label: 'Autre chose' },
];

/** Un convive qu'on peut désigner : son nom, ou son billet. */
export interface CelebratedChoice {
  readonly ticketId: string;
  readonly label: string;
}

/**
 * **« On fête quelque chose ? »**, dit par l'acheteur à l'équipe. Une surprise ne
 * se montre qu'ici : la page d'un convive n'en sait rien.
 */
@Component({
  selector: 'app-celebration-note',
  imports: [
    ChoiceList,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldInlineConfirmComponent,
    FoldSelectComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './celebration-note.html',
  styleUrl: './celebration-note.scss',
})
export class CelebrationNote {
  private readonly api = inject(TableApi);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly gesture = new Gesture();
  protected readonly kinds = KINDS;

  readonly token = input.required<string>();
  readonly celebration = input.required<FolieEventCelebrationView | null>();
  readonly guests = input.required<readonly CelebratedChoice[]>();
  readonly open = input.required<boolean>();
  readonly changed = output();

  protected readonly editing = signal(false);
  protected readonly kind = signal<FolieEventCelebrationKind | null>(null);
  protected readonly note = signal('');
  /** Vide : personne n'est désigné. */
  protected readonly ticketId = signal('');
  protected readonly surprise = signal(false);

  protected readonly noted = computed(() => {
    const noted = this.celebration();
    return noted === null
      ? null
      : {
          kind: KINDS.find(({ key }) => key === noted.kind)?.label ?? '',
          note: noted.note,
          person: this.guests().find(({ ticketId }) => ticketId === noted.ticketId)?.label ?? null,
          surprise: noted.surprise,
        };
  });
  protected readonly ready = computed(
    () => this.kind() !== null && (this.kind() !== 'other' || this.note().trim() !== ''),
  );

  protected edit(): void {
    const noted = this.celebration();
    this.kind.set(noted?.kind ?? null);
    this.note.set(noted?.note ?? '');
    this.ticketId.set(noted?.ticketId ?? '');
    this.surprise.set(noted?.surprise ?? false);
    this.editing.set(true);
  }

  protected close(): void {
    this.editing.set(false);
    this.heading().nativeElement.focus();
  }

  protected async save(): Promise<void> {
    const kind = this.kind();
    if (kind === null || !this.ready()) {
      return;
    }
    const ticketId = this.ticketId();
    await this.write(() =>
      this.api.celebrate(this.token(), {
        kind,
        note: this.note().trim(),
        ticketId: ticketId === '' ? null : ticketId,
        surprise: this.surprise(),
      }),
    );
  }

  protected erase(): Promise<void> {
    return this.write(() => this.api.eraseCelebration(this.token()));
  }

  private async write(gesture: () => Promise<void>): Promise<void> {
    if (await this.gesture.run(gesture)) {
      this.close();
      this.changed.emit();
    }
  }
}
