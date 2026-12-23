import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { FoldButtonComponent, FoldIconComponent } from 'fold-ng';

import { DoorDesk } from '../data/door-desk';
import type { Verdict } from '../data/judge';
import { guestOf, hostOf, textOf, verdictText } from '../labels';

/**
 * **Le verdict, plein écran** : une icône, un mot, puis la raison. Il se
 * comprend sans la couleur, sans le son et sans la vibration.
 */
@Component({
  selector: 'app-verdict-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldIconComponent],
  templateUrl: './verdict-screen.html',
  styleUrl: './verdict-screen.scss',
})
export class VerdictScreen {
  private readonly desk = inject(DoorDesk);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  readonly verdict = input.required<Verdict>();
  readonly dismissed = output();
  /** La personne entre malgré le refus. */
  readonly forced = output();

  protected readonly enters = computed(() => this.verdict().kind === 'enter');
  protected readonly text = computed(() => verdictText(this.verdict()));
  protected readonly guest = computed(() => {
    const { ticket } = this.verdict();
    if (ticket === null) {
      return null;
    }
    const type = this.desk.session()?.ticketTypes.find(({ id }) => id === ticket.ticketTypeId);
    const seat = this.desk.seats().get(ticket.id);
    return {
      name: guestOf(ticket),
      host: hostOf(ticket),
      type: type === undefined ? '' : textOf(type.name),
      seat:
        seat === undefined
          ? null
          : `Table ${String(seat.tableNumber)}, place ${String(seat.seatNumber)}`,
    };
  });

  constructor() {
    afterNextRender(() => this.box().nativeElement.focus());
  }
}
