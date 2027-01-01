import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type {
  FolieEventCompanyView,
  FolieEventThemeDetails,
  FolieEventThemeView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDangerZoneComponent,
  FoldInputComponent,
  FoldListboxComponent,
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
import { EMPTY_TEXT, optionalTextOf, type TextDraft, textDraftOf } from '../data/text-draft';
import { PosterColorField } from '../poster-color-field/poster-color-field';
import { PosterField } from '../poster-field/poster-field';
import { TextFields } from '../text-fields/text-fields';

export interface ThemePanelData {
  /** `null` : une fiche neuve. */
  readonly held: FolieEventThemeView | null;
  readonly companies: readonly FolieEventCompanyView[];
  readonly canWrite: boolean;
}

export interface ThemeDraft {
  readonly legalEntityId: string | null;
  readonly name: string;
  readonly posterUrl: string | null;
  readonly posterColor: string | null;
  readonly text: TextDraft;
}

/**
 * **Un thème** : créer, corriger, archiver, restaurer. Archivé, il se lit et se
 * restaure. Un refus du serveur reste dans le panneau, la saisie avec. Ferme sur
 * `true` quand quelque chose a changé.
 */
@Component({
  selector: 'app-fe-theme-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDangerZoneComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    PosterColorField,
    PosterField,
    TextFields,
  ],
  templateUrl: './theme-panel.html',
  styleUrl: './theme-panel.scss',
})
export class ThemePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly data = input.required<ThemePanelData>();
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

  set(change: Partial<ThemeDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const details = payloadOf(this.draft());
    const { legalEntityId } = this.draft();
    if (!this.canSubmit() || details === null || legalEntityId === null) {
      return;
    }
    const held = this.held();
    await this.play('Thème enregistré.', async () => {
      if (held === null) {
        await this.api.declareTheme(
          { legalEntityId, ...details },
          this.intents.keyFor('declare-theme'),
        );
      } else {
        await this.api.correctTheme(held.id, { version: held.version, ...details });
      }
    });
  }

  async move(to: 'archive' | 'restore'): Promise<void> {
    const held = this.held();
    if (held !== null) {
      await this.play(to === 'archive' ? 'Thème archivé.' : 'Thème remis en service.', () =>
        this.api.moveTheme(held.id, to, held.version),
      );
    }
  }

  /** Les autres sociétés où copier ce thème. */
  protected readonly elsewhere = computed(() =>
    this.companies().filter(({ value }) => value !== this.held()?.legalEntityId),
  );
  readonly copyTo = signal<string | null>(null);

  async copy(): Promise<void> {
    const [held, to] = [this.held(), this.copyTo()];
    if (held !== null && to !== null) {
      await this.play('Thème copié.', async () => {
        await this.api.duplicateTheme(held.id, to, this.intents.keyFor(`copy-theme-${to}`));
      });
    }
  }

  private async play(success: string, send: () => Promise<void>): Promise<void> {
    if (await this.gesture.run('L’enregistrement n’a pas abouti : réessayez.', send)) {
      this.notify.success(success);
      this.ref.close(true);
    }
  }
}

function draftOf({ held, companies }: ThemePanelData): ThemeDraft {
  return held === null
    ? {
        legalEntityId: onlyCompany(companies),
        name: '',
        posterUrl: null,
        posterColor: null,
        text: EMPTY_TEXT,
      }
    : {
        legalEntityId: held.legalEntityId,
        name: held.name,
        posterUrl: held.posterUrl,
        posterColor: held.posterColor,
        text: textDraftOf(held.text),
      };
}

/** `null` : il manque quelque chose. Les règles de fond sont à l'API. */
function payloadOf({
  legalEntityId,
  name,
  posterUrl,
  posterColor,
  text,
}: ThemeDraft): FolieEventThemeDetails | null {
  return legalEntityId === null || name.trim() === ''
    ? null
    : { name: name.trim(), posterUrl, posterColor, text: optionalTextOf(text) };
}

/** La seule société où l'on peut créer se choisit d'elle-même. */
function onlyCompany(companies: readonly FolieEventCompanyView[]): string | null {
  const [first, ...others] = companyOptions(companies);
  return others.length === 0 ? (first?.value ?? null) : null;
}
