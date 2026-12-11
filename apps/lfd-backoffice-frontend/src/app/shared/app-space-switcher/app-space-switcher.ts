import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldIconComponent,
  FoldPopoverTriggerDirective,
} from 'fold-ng';

import { AppSpaceStore, type OpenAppSpace } from '../app-spaces/app-space.store';
import { APP_SPACES } from '../app-spaces/app-spaces';

/**
 * **Le sélecteur d'espace** — en tête du rail et du lanceur mobile : sa tuile
 * colorée dit l'espace ouvert, un clic liste ceux qu'on peut ouvrir avec ce
 * qu'on y trouve, et chacun mène à son atterrissage.
 *
 * `fold-dropdown-item` ne connaît ni `checked` ni `aria-current` (fold-ng
 * 0.39.1, lu le 2026-12-10) : l'espace ouvert se marque par l'icône `check` et
 * par un libellé lu, « espace ouvert ».
 */
@Component({
  selector: 'app-space-switcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldIconComponent,
    FoldPopoverTriggerDirective,
  ],
  templateUrl: './app-space-switcher.html',
  styleUrl: './app-space-switcher.scss',
})
export class AppSpaceSwitcher {
  private readonly store = inject(AppSpaceStore);
  private readonly router = inject(Router);

  /** Menu déployé : le nom de l'espace suit la tuile. */
  readonly expanded = input(true);
  /** Un espace a été choisi — le lanceur mobile se referme. */
  readonly chosen = output<void>();

  protected readonly open = signal(false);
  protected readonly spaces = this.store.openSpaces;
  protected readonly active = this.store.space;

  protected readonly current = computed(() =>
    APP_SPACES.find((space) => space.key === this.active()),
  );

  protected choose(space: OpenAppSpace): void {
    void this.router.navigateByUrl(space.entry);
    this.chosen.emit();
  }
}
