import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { FolieEventDoorAccessView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  type FoldBadgeVariant,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { DoorService } from '../data/door.service';
import {
  DOOR_ACCESS_STATE_BADGES,
  DOOR_ACCESS_STATE_LABELS,
  passageTimeLabel,
} from '../data/door-labels';
import { Gesture } from '../data/gesture';
import {
  OpenDoorAccessPanel,
  type OpenDoorAccessPanelData,
} from '../open-door-access-panel/open-door-access-panel';

type LoadState = 'loading' | 'error' | 'ready';

/** Un accès à l'écran. */
export interface DoorAccessRow {
  readonly access: FolieEventDoorAccessView;
  readonly state: string;
  readonly badge: FoldBadgeVariant;
  readonly detail: string;
  /** En attente ou ouvert : il reste quelque chose à couper. */
  readonly revocable: boolean;
}

/**
 * **Les téléphones de porte d'une séance** : leur état (en attente, ouvert,
 * expiré, coupé). Avec le droit d'écrire : en ouvrir un (le code s'affiche une
 * fois, dans le panneau), en couper un, après confirmation.
 */
@Component({
  selector: 'app-fe-door-accesses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './door-accesses.html',
  styleUrl: './door-accesses.scss',
})
export class DoorAccesses {
  private readonly api = inject(DoorService);
  private readonly panels = inject(FoldPanelHostService);

  readonly sessionId = input.required<string>();
  readonly sessionLabel = input.required<string>();
  /** Ouvrir et couper : le droit d'écrire de la porte. */
  readonly canWrite = input(false);
  /** L'événement est en ligne ou suspendu : un accès peut s'ouvrir. */
  readonly openable = input(false);

  protected readonly state = signal<LoadState>('loading');
  private readonly accesses = signal<readonly FolieEventDoorAccessView[] | null>(null);
  protected readonly revoking = new Gesture();
  protected readonly pending = signal<string | null>(null);

  readonly rows = computed((): readonly DoorAccessRow[] =>
    (this.accesses() ?? []).map((access) => rowOf(access, this.canWrite())),
  );

  constructor() {
    effect(() => {
      const id = this.sessionId();
      untracked(() => {
        this.accesses.set(null);
        void this.load(id);
      });
    });
  }

  async load(id = this.sessionId()): Promise<void> {
    if (this.accesses() === null) {
      this.state.set('loading');
    }
    try {
      this.accesses.set(await this.api.accesses(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async open(): Promise<void> {
    const { closed } = this.panels.open<OpenDoorAccessPanelData, true>(OpenDoorAccessPanel, {
      data: { sessionId: this.sessionId(), sessionLabel: this.sessionLabel() },
    });
    if ((await closed) === true) {
      await this.load();
    }
  }

  async revoke(access: FolieEventDoorAccessView): Promise<void> {
    this.pending.set(access.id);
    const done = await this.revoking.run(`« ${access.label} » n’a pas pu être coupé.`, () =>
      this.api.revoke(access.id),
    );
    this.pending.set(null);
    if (done) {
      await this.load();
    }
  }
}

export function rowOf(access: FolieEventDoorAccessView, canWrite: boolean): DoorAccessRow {
  return {
    access,
    state: DOOR_ACCESS_STATE_LABELS[access.state],
    badge: DOOR_ACCESS_STATE_BADGES[access.state],
    detail: detailOf(access),
    revocable: canWrite && (access.state === 'pending' || access.state === 'opened'),
  };
}

function detailOf(access: FolieEventDoorAccessView): string {
  switch (access.state) {
    case 'pending':
      return `Code valable jusqu’au ${passageTimeLabel(access.openingExpiresAt)}`;
    case 'opened':
      return `Ouvert le ${passageTimeLabel(access.openedAt ?? access.createdAt)} · scanne jusqu’au ${passageTimeLabel(access.scanUntil)}`;
    case 'revoked':
      return `Coupé le ${passageTimeLabel(access.revokedAt ?? access.createdAt)}`;
    case 'expired':
      return `Créé le ${passageTimeLabel(access.createdAt)}`;
  }
}
