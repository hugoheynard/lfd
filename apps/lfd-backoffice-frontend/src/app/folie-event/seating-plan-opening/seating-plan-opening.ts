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
import { centimetresOf, openSeatCount, seatCountLabel } from '@lfd/seating-ui';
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
/** Le choix « ouvrir sans aucune table ». */
const NO_SETUP = 'none';
/** La taille proposée pour une salle vide, à corriger. */
const EMPTY_SIZE = { width: 15, length: 10 } as const;

/** **Ouvrir le plan d'une soirée** : quel espace, sa mise en place, et quels tarifs s'assoient. */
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
  private readonly room = computed(
    () => this.rooms().find(({ id }) => id === this.roomId()) ?? null,
  );
  /** La seule de l'espace se propose ; à plusieurs, `null` : l'équipe choisit. */
  readonly setupId = linkedSignal<string | null>(() => {
    const [first, ...others] = this.room()?.setups ?? [];
    return others.length > 0 ? null : (first?.id ?? NO_SETUP);
  });
  readonly width = signal<number | null>(EMPTY_SIZE.width);
  readonly length = signal<number | null>(EMPTY_SIZE.length);
  readonly categoryIds = signal<readonly string[]>([]);

  protected readonly roomOptions = computed(() => [
    ...this.rooms().map(({ id, name }) => ({ value: id, label: name })),
    { value: EMPTY_ROOM, label: 'Un espace vide' },
  ]);
  protected readonly setupOptions = computed(() => [
    ...(this.room()?.setups ?? []).map(({ id, name, tables }) => ({
      value: id,
      label: `${name} — ${seatCountLabel(openSeatCount(tables))}`,
    })),
    { value: NO_SETUP, label: 'Sans table' },
  ]);
  protected readonly startsEmpty = computed(() => this.roomId() === EMPTY_ROOM);

  private readonly payload = computed<OpenSeatingPlanPayload | null>(() => {
    const seatedCategoryIds = this.categoryIds();
    const room = this.room();
    const setupId = this.setupId();
    const widthCm = room?.widthCm ?? centimetresOf(this.width());
    const lengthCm = room?.lengthCm ?? centimetresOf(this.length());
    return seatedCategoryIds.length === 0 ||
      widthCm === null ||
      lengthCm === null ||
      setupId === null
      ? null
      : {
          roomId: room?.id ?? null,
          setupId: setupId === NO_SETUP ? null : setupId,
          widthCm,
          lengthCm,
          seatedCategoryIds,
        };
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
