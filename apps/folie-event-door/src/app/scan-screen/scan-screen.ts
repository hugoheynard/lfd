import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldIconComponent } from 'fold-ng';

import { Door, UNDO_MS } from '../data/door';
import { DoorDesk } from '../data/door-desk';
import { DoorSync } from '../data/door-sync';
import { levelOf, type Verdict } from '../data/judge';
import { DeviceSignals } from '../device/signals';
import { DoorMenu } from '../door-menu/door-menu';
import { guestOf } from '../labels';
import { LinkPills } from '../link-pills/link-pills';
import { NameSearch } from '../name-search/name-search';
import { PresenceGauge } from '../presence-gauge/presence-gauge';
import { QrCamera } from '../qr-camera/qr-camera';
import { RecentPassages } from '../recent-passages/recent-passages';
import { GREEN_MS, VerdictScreen } from '../verdict-screen/verdict-screen';
import { Words } from '../words/words';

const NOTE_MS = 2_500;

/** Ce que la barre dit d'un geste ; `undo` : le passage qu'elle peut encore annuler. */
interface Note {
  readonly text: string;
  readonly undo: string | null;
}

/** **Scanner** : la caméra, le verdict, et les gestes de la porte. */
@Component({
  selector: 'app-scan-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DoorMenu,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    LinkPills,
    NameSearch,
    PresenceGauge,
    QrCamera,
    RecentPassages,
    VerdictScreen,
  ],
  templateUrl: './scan-screen.html',
  styleUrl: './scan-screen.scss',
  host: { '(document:visibilitychange)': 'signals.stayAwake()' },
})
export class ScanScreen {
  /** Retour à l'écran « prêt ». */
  readonly paused = output();

  private readonly door = inject(Door);
  private readonly words = inject(Words);
  private readonly menu = viewChild.required(DoorMenu);
  protected readonly t = this.words.t;
  protected readonly signals = inject(DeviceSignals);
  protected readonly desk = inject(DoorDesk);
  protected readonly sync = inject(DoorSync);

  protected readonly verdict = signal<Verdict | null>(null);
  /** En liste d'un seul : un verdict neuf refait tout l'écran, son décompte et son focus compris. */
  protected readonly shown = computed(() => {
    const verdict = this.verdict();
    return verdict === null ? [] : [verdict];
  });
  protected readonly searching = signal(false);
  /** « Sortie comptée » : le geste se voit, sans fenêtre à fermer. */
  protected readonly note = signal<Note | null>(null);
  /** Un billet absent de la liste se cherche en ligne : jusqu'à trois secondes. */
  protected readonly checking = signal(false);
  protected readonly reloading = signal(false);
  protected readonly reloadFailed = signal(false);
  private green: ReturnType<typeof setTimeout> | undefined;
  private noteEnd: ReturnType<typeof setTimeout> | undefined;

  protected readonly title = computed(() => {
    const session = this.desk.session();
    return session === null ? '' : this.words.of(session.session.title);
  });
  protected readonly full = computed(() => {
    const max = this.desk.session()?.session.maxAttendance ?? null;
    const present = this.desk.presence()?.present ?? 0;
    return max !== null && present >= max ? max : null;
  });
  protected readonly reports = computed(() => {
    const { scan } = this.t();
    const tickets = this.desk.tickets();
    return this.desk.reported().map(({ clientId, ticketId, deviceAt, outcome }) => {
      const ticket = ticketId === null ? undefined : tickets.get(ticketId);
      const who = ticket === undefined ? scan.aTicket : guestOf(ticket);
      const what = (outcome === null ? undefined : scan.reports[outcome]) ?? scan.toCheck;
      return { clientId, text: scan.report(this.words.time(deviceAt), who, what) };
    });
  });

  constructor() {
    void this.signals.stayAwake();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.green);
      clearTimeout(this.noteEnd);
      void this.signals.mayRest();
    });
  }

  protected async scan(text: string): Promise<void> {
    if (
      this.checking() ||
      this.searching() ||
      this.menu().opened() ||
      (this.verdict() !== null && !this.isGreen())
    ) {
      return;
    }
    this.checking.set(true);
    try {
      this.dismiss();
      await this.show(await this.door.read(text));
    } finally {
      this.checking.set(false);
    }
  }

  protected async found(ticketId: string): Promise<void> {
    this.searching.set(false);
    await this.show(this.door.find(ticketId));
  }

  /** Le vert est lu, ou la personne n'entre pas. */
  protected next(verdict: Verdict): void {
    this.dismiss();
    void this.door.refuse(verdict);
  }

  /** « À vérifier » : on cherche la personne, ce n'est pas encore un refus. */
  protected searchInstead(): void {
    this.dismiss();
    this.searching.set(true);
  }

  protected async reload(verdict: Verdict): Promise<void> {
    this.reloading.set(true);
    this.reloadFailed.set(false);
    const again = await this.door.reread(verdict);
    this.reloading.set(false);
    // La porte n'attend pas : on a pu refuser, ou faire entrer, pendant le rechargement.
    if (this.verdict() !== verdict) {
      return;
    }
    if (again === null) {
      this.reloadFailed.set(true);
    } else {
      await this.show(again);
    }
  }

  /** « Faire entrer quand même » : l'équipe le verra dans la gestion. */
  protected async force(verdict: Verdict): Promise<void> {
    await this.door.letIn(verdict);
    this.dismiss();
    const { scan } = this.t();
    this.say(verdict.kind === 'not_a_ticket' ? scan.walkInCounted : scan.entryCounted);
  }

  protected async count(kind: 'walk_in' | 'exit'): Promise<void> {
    const undo = await this.door.count(kind);
    const { scan } = this.t();
    this.say(kind === 'exit' ? scan.exitCounted : scan.walkInCounted, undo);
  }

  protected async undo(clientId: string): Promise<void> {
    const undone = await this.door.undo(clientId);
    const { scan } = this.t();
    this.say(undone ? scan.undone : scan.tooLate);
  }

  protected retryAside(): void {
    void this.door.retryAside();
  }

  protected stop(): void {
    this.menu().close();
    this.paused.emit();
  }

  private dismiss(): void {
    clearTimeout(this.green);
    this.reloadFailed.set(false);
    this.verdict.set(null);
  }

  private isGreen(): boolean {
    return this.verdict()?.kind === 'enter';
  }

  private async show(verdict: Verdict): Promise<void> {
    const level = levelOf(verdict.kind);
    if (level === 'enter') {
      // Écrit d'abord : un téléphone qui s'éteint sur le vert n'a rien perdu.
      await this.door.letIn(verdict);
    }
    this.verdict.set(verdict);
    this.signals.say(level);
    if (level === 'enter') {
      clearTimeout(this.green);
      this.green = setTimeout(() => this.dismiss(), GREEN_MS);
    }
  }

  private say(text: string, undo: string | null = null): void {
    clearTimeout(this.noteEnd);
    this.note.set({ text, undo });
    this.noteEnd = setTimeout(() => this.note.set(null), undo === null ? NOTE_MS : UNDO_MS);
  }
}
