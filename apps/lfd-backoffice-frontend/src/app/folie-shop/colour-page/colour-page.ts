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
import { Router } from '@angular/router';
import type { FolieShopColourView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { ColoursService } from '../data/colours.service';
import { normalizedHex, previewHex } from '../data/hex-colour';
import {
  draftOf,
  EMPTY_LOCALIZED_DRAFT,
  inputOf,
  sameDraft,
  type LocalizedDraft,
} from '../data/localized-draft';
import { LocalizedTextFields } from '../localized-text-fields/localized-text-fields';
import { ReferenceLifecycle } from '../reference-lifecycle/reference-lifecycle';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Une couleur** (`plan-catalogue.md`, § 5.2, § 5.7) : son nom (unique, dans
 * les trois langues), sa pastille, et son cycle de vie. Une couleur archivée
 * ne se modifie plus à l'écran : on la restaure d'abord.
 *
 * À l'ouverture : **1 appel** (la couleur). Chaque geste la relit : un appel
 * de plus.
 */
@Component({
  selector: 'app-colour-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    LocalizedTextFields,
    ReferenceLifecycle,
  ],
  templateUrl: './colour-page.html',
  styleUrl: './colour-page.scss',
})
export class ColourPage {
  private readonly api = inject(ColoursService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly colour = signal<FolieShopColourView | null>(null);
  /** Les saisies — publiques pour que la spec joue les gestes sans le DOM de fold. */
  readonly draftName = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly draftHex = signal('');
  protected readonly busy = signal(false);

  protected readonly archived = computed(() => this.colour()?.status === 'archived');
  protected readonly canManage = computed(() => this.permissions.can('folie_shop_catalogue:write'));
  protected readonly editable = computed(() => this.canManage() && !this.archived());
  protected readonly title = computed(() => this.colour()?.name.fr ?? 'Couleur');
  protected readonly preview = computed(() => previewHex(this.draftHex()));
  protected readonly nameChanged = computed(() => {
    const colour = this.colour();
    return colour !== null && !sameDraft(draftOf(colour.name), this.draftName());
  });
  protected readonly hexChanged = computed(() => {
    const colour = this.colour();
    const hex = normalizedHex(this.draftHex());
    return colour !== null && hex !== '' && hex.toUpperCase() !== colour.hex;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  async rename(): Promise<void> {
    await this.run('Nom enregistré.', 'Le nom n’a pas pu être enregistré.', () =>
      this.api.rename(this.id(), inputOf(this.draftName())),
    );
  }

  async changeHex(): Promise<void> {
    await this.run('Pastille enregistrée.', 'La pastille n’a pas pu être enregistrée.', () =>
      this.api.changeHex(this.id(), normalizedHex(this.draftHex())),
    );
  }

  async archive(): Promise<void> {
    await this.run('Couleur archivée.', 'La couleur n’a pas pu être archivée.', () =>
      this.api.archive(this.id()),
    );
  }

  async restore(): Promise<void> {
    await this.run('Couleur restaurée.', 'La couleur n’a pas pu être restaurée.', () =>
      this.api.restore(this.id()),
    );
  }

  async remove(): Promise<void> {
    try {
      await this.api.remove(this.id());
      this.notify.success('Couleur supprimée.');
      await this.router.navigate(['/folie-shop/couleurs']);
    } catch (error) {
      this.notify.refused(error, 'La couleur n’a pas pu être supprimée.');
    }
  }

  /** Un geste, puis la couleur relue ; le refus de l'API est montré tel quel. */
  private async run(
    success: string,
    fallback: string,
    gesture: () => Promise<void>,
  ): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await gesture();
      this.notify.success(success);
      await this.refresh();
    } catch (error) {
      this.notify.refused(error, fallback);
    } finally {
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.apply(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'La couleur n’a pas pu être relue.');
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.apply(await this.api.one(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private apply(colour: FolieShopColourView): void {
    this.colour.set(colour);
    this.draftName.set(draftOf(colour.name));
    this.draftHex.set(colour.hex);
  }
}
