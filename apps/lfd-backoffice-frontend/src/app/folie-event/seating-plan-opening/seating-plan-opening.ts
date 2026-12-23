import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type {
  OpenSeatingPlanPayload,
  SeatingPlanLookupView,
  SeatingRoomView,
} from '@lfd/backoffice-contracts';
import { centimetresOf, seatCountLabel } from '@lfd/seating-ui';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

/** Le choix « partir d'une salle vide », à côté des salles du lieu. */
const EMPTY_ROOM = 'empty';
/** La taille proposée pour une salle vide, à corriger. */
const EMPTY_SIZE = { width: 15, length: 10 } as const;

/** **Ouvrir le plan d'une soirée** : quelle salle, et quels tarifs s'assoient. */
@Component({
  selector: 'app-fe-seating-plan-opening',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './seating-plan-opening.html',
  styleUrl: './seating-plan-opening.scss',
})
export class SeatingPlanOpening {
  readonly lookup = input.required<SeatingPlanLookupView>();
  /** Les salles en service du lieu. */
  readonly rooms = input.required<readonly SeatingRoomView[]>();
  readonly busy = input(false);

  readonly opened = output<OpenSeatingPlanPayload>();

  /** La première salle du lieu, sinon une salle vide. */
  readonly roomId = linkedSignal(() => this.rooms()[0]?.id ?? EMPTY_ROOM);
  readonly width = signal<number | null>(EMPTY_SIZE.width);
  readonly length = signal<number | null>(EMPTY_SIZE.length);
  readonly categoryIds = signal<readonly string[]>([]);

  protected readonly roomOptions = computed(() => [
    ...this.rooms().map(({ id, name, tables }) => ({
      value: id,
      label: `${name} — ${seatCountLabel(tables.reduce((sum, { seats }) => sum + seats, 0))}`,
    })),
    { value: EMPTY_ROOM, label: 'Une salle vide' },
  ]);
  protected readonly startsEmpty = computed(() => this.roomId() === EMPTY_ROOM);

  private readonly payload = computed<OpenSeatingPlanPayload | null>(() => {
    const seatedCategoryIds = this.categoryIds();
    const room = this.rooms().find(({ id }) => id === this.roomId());
    const widthCm = room?.widthCm ?? centimetresOf(this.width());
    const lengthCm = room?.lengthCm ?? centimetresOf(this.length());
    return seatedCategoryIds.length === 0 || widthCm === null || lengthCm === null
      ? null
      : { roomId: room?.id ?? null, widthCm, lengthCm, seatedCategoryIds };
  });
  readonly canOpen = computed(() => !this.busy() && this.payload() !== null);

  toggle(id: string, checked: boolean): void {
    this.categoryIds.update((ids) => {
      const others = ids.filter((held) => held !== id);
      return checked ? [...others, id] : others;
    });
  }

  open(): void {
    const payload = this.payload();
    if (this.canOpen() && payload !== null) {
      this.opened.emit(payload);
    }
  }
}
