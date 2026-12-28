import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type {
  FolieEventCompanyView,
  FolieEventVenueDetails,
  FolieEventVenueView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { companyName, companyOptions } from '../data/labels';
import { ProgrammeService } from '../data/programme.service';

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
 * **La fiche d'un lieu** : créer, corriger, remettre en service. Archivé, il se lit et se
 * restaure. Un refus du serveur reste sur la carte, la saisie avec.
 */
@Component({
  selector: 'app-fe-venue-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './venue-card.html',
  styleUrl: './venue-card.scss',
})
export class VenueCard {
  private readonly api = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  /** `null` : un lieu neuf. */
  readonly held = input<FolieEventVenueView | null>(null);
  readonly companies = input<readonly FolieEventCompanyView[]>([]);
  readonly canWrite = input(false);
  /** Enregistré : l'identifiant du lieu, neuf ou corrigé. */
  readonly saved = output<string>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly draft = linkedSignal(() => draftOf(this.held(), this.companies()));

  protected readonly archived = computed(() => this.held()?.status === 'archived');
  protected readonly editable = computed(() => this.canWrite() && !this.archived());
  protected readonly options = computed(() => companyOptions(this.companies()));
  protected readonly company = computed(() =>
    companyName(this.companies(), this.draft().legalEntityId ?? ''),
  );
  /** Tous ses espaces ont une jauge : leur somme remplace le nombre saisi. */
  protected readonly summed = computed(() => {
    const held = this.held();
    return held !== null && held.spaceCount > 0 && held.spacesWithoutLimit === 0;
  });
  protected readonly attendanceHint = computed(() => {
    const held = this.held();
    if (this.summed()) {
      return 'La somme des jauges de ses espaces. Elle se règle sur chaque espace.';
    }
    const missing = held?.spacesWithoutLimit ?? 0;
    const wait =
      missing === 0
        ? ''
        : ` ${missing > 1 ? `${missing} espaces n’ont` : '1 espace n’a'} pas encore de jauge : une fois toutes saisies, leur somme prendra le relais.`;
    return `Le maximum autorisé en même temps. Vendre plus de places reste possible, et vous sera signalé.${wait}`;
  });
  /** Une saisie attend d'être enregistrée : la page retient la sortie. */
  readonly dirty = computed(
    () =>
      this.editable() &&
      JSON.stringify(this.draft()) !== JSON.stringify(draftOf(this.held(), this.companies())),
  );
  readonly canSubmit = computed(
    () => this.dirty() && !this.gesture.busy() && payloadOf(this.draft()) !== null,
  );

  set(change: Partial<VenueDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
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
        const { id } = await this.api.declareVenue(
          { legalEntityId, ...details },
          this.intents.keyFor('declare-venue'),
        );
        return id;
      }
      await this.api.correctVenue(held.id, { version: held.version, ...details });
      return held.id;
    });
  }

  async restore(): Promise<void> {
    const held = this.held();
    if (held !== null) {
      await this.play('Lieu remis en service.', async () => {
        await this.api.moveVenue(held.id, 'restore', held.version);
        return held.id;
      });
    }
  }

  private async play(success: string, send: () => Promise<string>): Promise<void> {
    let id = '';
    const done = await this.gesture.run(
      'L’enregistrement n’a pas abouti : réessayez.',
      async () => {
        id = await send();
      },
    );
    if (done) {
      this.notify.success(success);
      this.saved.emit(id);
    }
  }
}

function draftOf(
  held: FolieEventVenueView | null,
  companies: readonly FolieEventCompanyView[],
): VenueDraft {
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
        maxAttendance: held.enteredMaxAttendance,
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
