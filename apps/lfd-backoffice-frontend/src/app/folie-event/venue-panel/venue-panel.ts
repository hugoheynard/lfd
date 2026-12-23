import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieEventCompanyView,
  FolieEventVenueDetails,
  FolieEventVenueView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDangerZoneComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { companyName, companyOptions } from '../data/labels';
import { ProgrammeService } from '../data/programme.service';

export interface VenuePanelData {
  /** `null` : une fiche neuve. */
  readonly held: FolieEventVenueView | null;
  readonly companies: readonly FolieEventCompanyView[];
  readonly canWrite: boolean;
  /** Les salles du lieu : `seating_plans:read`. Sans lui, l'accès n'apparaît pas. */
  readonly canReadRooms?: boolean;
}

export interface VenueDraft {
  readonly legalEntityId: string | null;
  readonly name: string;
  readonly line1: string;
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
  readonly maxAttendance: number | null;
}

/**
 * **Un lieu** : créer, corriger, archiver, restaurer. Archivé, il se lit et se
 * restaure. Un refus du serveur reste dans le panneau, la saisie avec. Ferme sur
 * `true` quand quelque chose a changé.
 */
@Component({
  selector: 'app-fe-venue-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDangerZoneComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './venue-panel.html',
  styleUrl: './venue-panel.scss',
})
export class VenuePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly data = input.required<VenuePanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly draft = linkedSignal(() => draftOf(this.data()));

  protected readonly held = computed(() => this.data().held);
  protected readonly archived = computed(() => this.held()?.status === 'archived');
  protected readonly editable = computed(() => this.data().canWrite && !this.archived());
  protected readonly companies = computed(() => companyOptions(this.data().companies));
  protected readonly company = computed(() =>
    companyName(this.data().companies, this.draft().legalEntityId ?? ''),
  );
  readonly canSubmit = computed(() => {
    const draft = this.draft();
    const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(this.data()));
    return this.editable() && changed && !this.gesture.busy() && payloadOf(draft) !== null;
  });

  set(change: Partial<VenueDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected close(): void {
    this.ref.close();
  }

  async showRooms(venueId: string): Promise<void> {
    this.ref.close();
    await this.router.navigate(['/folie-event/lieux', venueId, 'salles']);
  }

  async submit(): Promise<void> {
    const details = payloadOf(this.draft());
    const { legalEntityId } = this.draft();
    if (!this.canSubmit() || details === null || legalEntityId === null) {
      return;
    }
    const held = this.held();
    await this.play('Lieu enregistré.', async () => {
      if (held === null) {
        await this.api.declareVenue(
          { legalEntityId, ...details },
          this.intents.keyFor('declare-venue'),
        );
      } else {
        await this.api.correctVenue(held.id, { version: held.version, ...details });
      }
    });
  }

  async move(to: 'archive' | 'restore'): Promise<void> {
    const held = this.held();
    if (held !== null) {
      await this.play(to === 'archive' ? 'Lieu archivé.' : 'Lieu remis en service.', () =>
        this.api.moveVenue(held.id, to, held.version),
      );
    }
  }

  private async play(success: string, send: () => Promise<void>): Promise<void> {
    if (await this.gesture.run('L’enregistrement n’a pas abouti : réessayez.', send)) {
      this.notify.success(success);
      this.ref.close(true);
    }
  }
}

function draftOf({ held, companies }: VenuePanelData): VenueDraft {
  return held === null
    ? {
        legalEntityId: onlyCompany(companies),
        name: '',
        line1: '',
        line2: '',
        postalCode: '',
        city: '',
        countryCode: 'FR',
        maxAttendance: null,
      }
    : {
        legalEntityId: held.legalEntityId,
        name: held.name,
        ...held.address,
        maxAttendance: held.maxAttendance,
      };
}

/** `null` : il manque quelque chose. Les règles de fond sont à l'API. */
function payloadOf({
  legalEntityId,
  name,
  maxAttendance,
  ...address
}: VenueDraft): FolieEventVenueDetails | null {
  const { line1, postalCode, city, countryCode } = address;
  const filled = [name, line1, postalCode, city, countryCode].every((text) => text.trim() !== '');
  return legalEntityId === null || !filled || maxAttendance === null
    ? null
    : { name: name.trim(), address, maxAttendance };
}

/** La seule société où l'on peut créer se choisit d'elle-même. */
function onlyCompany(companies: readonly FolieEventCompanyView[]): string | null {
  const [first, ...others] = companyOptions(companies);
  return others.length === 0 ? (first?.value ?? null) : null;
}
