import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';
import type {
  ActivityFamiliesView,
  ReplaceActivityFamiliesPayload,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ActivityFamiliesService } from '../../../commercial/activity-families/activity-families.service';
import { serverMessageOf } from '../../../production/server-message';

/** Une famille telle qu'on l'édite : `key` suit la ligne, `id` absent = famille neuve. */
interface FamilyDraft {
  readonly key: string;
  readonly id: string | null;
  readonly label: string;
  readonly prefixes: readonly string[];
  /** Le début de code en cours de saisie, avant « Ajouter ». */
  readonly pending: string;
}

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les familles d'activité** : les regroupements de codes NAF par lesquels le
 * CA et les audiences se lisent. On édite la liste entière, et « Enregistrer »
 * l'envoie d'un coup : le serveur vérifie l'ensemble (un code dans une seule
 * famille) et son refus s'affiche tel qu'il est écrit.
 */
@Component({
  selector: 'app-familles-d-activite-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './familles-d-activite-page.html',
  styleUrl: './familles-d-activite-page.scss',
})
export class FamillesDActivitePage {
  private readonly api = inject(ActivityFamiliesService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly canWrite = computed(() => this.permissions.can('b2b_growth:write'));
  protected readonly state = signal<LoadState>('loading');
  protected readonly families = signal<readonly FamilyDraft[]>([]);
  protected readonly busy = signal(false);
  /** Le refus du dernier enregistrement, tel que le serveur l'a écrit. */
  protected readonly refusal = signal<string | null>(null);
  protected readonly saved = signal(false);

  private nextKey = 0;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.apply(await this.api.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected add(): void {
    this.families.update((list) => [
      ...list,
      { key: this.freshKey(), id: null, label: '', prefixes: [], pending: '' },
    ]);
    this.touch();
  }

  protected remove(key: string): void {
    this.families.update((list) => list.filter((family) => family.key !== key));
    this.touch();
  }

  /** Échange une famille avec sa voisine ; aux bords, ne fait rien. */
  protected move(key: string, step: -1 | 1): void {
    this.families.update((list) => {
      const from = list.findIndex((family) => family.key === key);
      const moving = list[from];
      const neighbour = list[from + step];
      if (moving === undefined || neighbour === undefined) {
        return list;
      }
      const next = [...list];
      next[from] = neighbour;
      next[from + step] = moving;
      return next;
    });
    this.touch();
  }

  protected rename(key: string, label: string): void {
    this.patch(key, () => ({ label }));
  }

  protected typePrefix(key: string, pending: string): void {
    this.patch(key, () => ({ pending }));
  }

  /** Ajoute le début saisi ; vide ou déjà présent, il est simplement effacé. */
  protected addPrefix(key: string): void {
    this.patch(key, (family) => {
      const prefix = family.pending.trim();
      const known = prefix === '' || family.prefixes.includes(prefix);
      return { prefixes: known ? family.prefixes : [...family.prefixes, prefix], pending: '' };
    });
  }

  protected removePrefix(key: string, prefix: string): void {
    this.patch(key, (family) => ({ prefixes: family.prefixes.filter((p) => p !== prefix) }));
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.refusal.set(null);
    this.saved.set(false);
    try {
      this.apply(await this.api.replace(this.payload()));
      this.saved.set(true);
    } catch (error: unknown) {
      // Rien n'est appliqué : la saisie reste à l'écran pour être corrigée.
      this.refusal.set(serverMessageOf(error));
    } finally {
      this.busy.set(false);
    }
  }

  private payload(): ReplaceActivityFamiliesPayload {
    return {
      families: this.families().map((family) => ({
        ...(family.id === null ? {} : { id: family.id }),
        label: family.label.trim(),
        prefixes: [...family.prefixes],
      })),
    };
  }

  private apply(view: ActivityFamiliesView): void {
    this.families.set(
      view.families.map((family) => ({
        key: family.id,
        id: family.id,
        label: family.label,
        prefixes: family.prefixes,
        pending: '',
      })),
    );
  }

  private patch(key: string, change: (family: FamilyDraft) => Partial<FamilyDraft>): void {
    this.families.update((list) =>
      list.map((family) => (family.key === key ? { ...family, ...change(family) } : family)),
    );
    this.touch();
  }

  /** Une modification rend caduc le « enregistré » comme le refus précédent. */
  private touch(): void {
    this.saved.set(false);
  }

  private freshKey(): string {
    this.nextKey += 1;
    return `new-${String(this.nextKey)}`;
  }
}
