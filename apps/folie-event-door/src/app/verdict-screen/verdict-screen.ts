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
import { FoldButtonComponent } from 'fold-ng';

import { DoorDesk } from '../data/door-desk';
import { levelOf, type Verdict } from '../data/judge';
import { HoldButton } from '../hold-button/hold-button';
import { guestOf, hostOf } from '../labels';
import { Words } from '../words/words';

/** Le vert s'efface seul ; le reste attend un geste. */
export const GREEN_MS = 1_600;

/**
 * **Le verdict, plein écran** : une icône, un mot, puis la raison. Il se
 * comprend sans la couleur, sans le son et sans la vibration. Ses teintes sont
 * les mêmes dans les deux thèmes : on les lit de loin.
 */
@Component({
  selector: 'app-verdict-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, HoldButton],
  templateUrl: './verdict-screen.html',
  styleUrl: './verdict-screen.scss',
})
export class VerdictScreen {
  private readonly desk = inject(DoorDesk);
  private readonly words = inject(Words);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  protected readonly t = this.words.t;

  readonly verdict = input.required<Verdict>();
  readonly reloading = input(false);
  readonly reloadFailed = input(false);
  /** Le vert est lu, ou la personne n'entre pas. */
  readonly dismissed = output();
  /** La personne entre malgré le refus. */
  readonly forced = output();
  /** « À vérifier » : chercher son nom, ou relire la liste. */
  readonly searched = output();
  readonly reloaded = output();

  protected readonly greenMs = `${String(GREEN_MS)}ms`;
  protected readonly level = computed(() => levelOf(this.verdict().kind));
  protected readonly text = computed(() => this.t().verdict.words[this.verdict().kind]);
  protected readonly guest = computed(() => {
    const { ticket } = this.verdict();
    if (ticket === null) {
      return null;
    }
    const { verdict } = this.t();
    const type = this.desk.session()?.ticketTypes.find(({ id }) => id === ticket.ticketTypeId);
    const seat = this.desk.seats().get(ticket.id);
    const host = hostOf(ticket);
    return {
      name: guestOf(ticket),
      host: host === null ? null : verdict.guestOf(host),
      type: type === undefined ? '' : this.words.of(type.name),
      seat: seat === undefined ? null : verdict.seat(seat.tableNumber, seat.seatNumber),
    };
  });
  /** « 23:12 · Porte A » ; `null` : ce billet n'est pas déjà entré. */
  protected readonly firstEntry = computed(() => {
    const { kind, earlier } = this.verdict();
    if (kind !== 'already_in') {
      return null;
    }
    const { here, anotherDoor, usedBefore } = this.t().verdict;
    return earlier === null
      ? usedBefore
      : `${this.words.time(earlier.at)} · ${earlier.here ? here : (earlier.door ?? anotherDoor)}`;
  });

  constructor() {
    afterNextRender(() => this.box().nativeElement.focus());
  }

  /** Toucher n'importe où passe au suivant, sur le vert seulement. */
  protected touch(): void {
    if (this.level() === 'enter') {
      this.dismissed.emit();
    }
  }
}
