import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  output,
  signal,
} from '@angular/core';
import { FoldBadgeComponent, FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { Door } from '../data/door';
import { DoorDesk } from '../data/door-desk';
import { DoorSync } from '../data/door-sync';
import type { Verdict } from '../data/judge';
import { DeviceSignals } from '../device/signals';
import { clockLabel, enteredLabel, guestOf, passagesLabel } from '../labels';
import { NameSearch } from '../name-search/name-search';
import { QrCamera } from '../qr-camera/qr-camera';
import { VerdictScreen } from '../verdict-screen/verdict-screen';

/** Le vert s'efface seul ; le rouge attend un geste. */
const GREEN_MS = 1_600;
const COUNTED_MS = 2_500;

/** Ce qu'un signalement du serveur veut dire, en mots. */
const REPORTS: Readonly<Record<string, string>> = {
  duplicate: 'déjà entré par une autre porte',
  cancelled: 'billet annulé',
  foreign: 'billet d’une autre soirée',
  unknown: 'billet inconnu',
};

/** **Scanner** : la caméra, le verdict, et les gestes de la porte. */
@Component({
  selector: 'app-scan-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    NameSearch,
    QrCamera,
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
  protected readonly signals = inject(DeviceSignals);
  protected readonly desk = inject(DoorDesk);
  protected readonly sync = inject(DoorSync);

  protected readonly verdict = signal<Verdict | null>(null);
  protected readonly searching = signal(false);
  /** « Sortie comptée » : le geste se voit, sans fenêtre à fermer. */
  protected readonly counted = signal('');
  /** Un billet absent de la liste se cherche en ligne : jusqu'à trois secondes. */
  protected readonly checking = signal(false);
  private green: ReturnType<typeof setTimeout> | undefined;
  private note: ReturnType<typeof setTimeout> | undefined;

  protected readonly full = computed(() => {
    const max = this.desk.session()?.session.maxAttendance ?? null;
    const present = this.desk.presence()?.present ?? 0;
    return max !== null && present >= max ? max : null;
  });
  protected readonly entered = computed(() => {
    const here = this.desk.entriesHere();
    let entered = 0;
    let expected = 0;
    for (const { id, state } of this.desk.tickets().values()) {
      const isIn = state === 'used' || here.has(id);
      entered += isIn ? 1 : 0;
      expected += isIn || state === 'valid' ? 1 : 0;
    }
    return enteredLabel(entered, expected);
  });
  protected readonly link = computed(() => {
    const waiting = this.desk.waiting().length;
    return this.sync.online() === false
      ? {
          variant: 'warning' as const,
          text: waiting === 0 ? 'Sans réseau' : `Sans réseau · ${passagesLabel(waiting)} à envoyer`,
        }
      : {
          variant: 'neutral' as const,
          text: waiting === 0 ? 'À jour' : `${passagesLabel(waiting)} à envoyer`,
        };
  });
  protected readonly reports = computed(() => {
    const tickets = this.desk.tickets();
    return this.desk.reported().map(({ clientId, ticketId, deviceAt, outcome }) => {
      const ticket = ticketId === null ? undefined : tickets.get(ticketId);
      const who = ticket === undefined ? 'Un billet' : guestOf(ticket);
      return {
        clientId,
        text: `${clockLabel(deviceAt)} · ${who} : ${REPORTS[outcome ?? ''] ?? 'à vérifier'}`,
      };
    });
  });
  protected readonly aside = computed(() => passagesLabel(this.desk.setAside().length));

  constructor() {
    void this.signals.stayAwake();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.green);
      clearTimeout(this.note);
      void this.signals.mayRest();
    });
  }

  protected async scan(text: string): Promise<void> {
    if (this.checking() || this.searching() || (this.verdict() !== null && !this.isGreen())) {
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

  /** « Faire entrer quand même » : l'équipe le verra dans la gestion. */
  protected async force(verdict: Verdict): Promise<void> {
    await this.door.letIn(verdict);
    this.dismiss();
    this.say(verdict.kind === 'not_a_ticket' ? 'Entrée sans billet comptée' : 'Entrée comptée');
  }

  protected async count(kind: 'walk_in' | 'exit'): Promise<void> {
    await this.door.count(kind);
    this.say(kind === 'exit' ? 'Sortie comptée' : 'Entrée sans billet comptée');
  }

  protected dismiss(): void {
    clearTimeout(this.green);
    this.verdict.set(null);
  }

  protected retryAside(): void {
    void this.door.retryAside();
  }

  private isGreen(): boolean {
    return this.verdict()?.kind === 'enter';
  }

  private async show(verdict: Verdict): Promise<void> {
    const enters = verdict.kind === 'enter';
    if (enters) {
      // Écrit d'abord : un téléphone qui s'éteint sur le vert n'a rien perdu.
      await this.door.letIn(verdict);
    }
    this.verdict.set(verdict);
    this.signals.say(enters ? 'enter' : 'refuse');
    if (enters) {
      this.green = setTimeout(() => this.dismiss(), GREEN_MS);
    }
  }

  private say(text: string): void {
    clearTimeout(this.note);
    this.counted.set(text);
    this.note = setTimeout(() => this.counted.set(''), COUNTED_MS);
  }
}
