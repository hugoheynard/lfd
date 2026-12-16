import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopStockSourceView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent } from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { documentScreen } from '../data/source-document';

/**
 * **Le document d'une perte ou d'un écart** : un lien vers son écran pour qui
 * a le droit de l'ouvrir, son numéro seul sinon. Aucun appel.
 */
@Component({
  selector: 'app-source-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, RouterLink],
  templateUrl: './source-link.html',
})
export class SourceLink {
  private readonly permissions = inject(PermissionsStore);
  readonly source = input.required<FolieShopStockSourceView>();

  protected readonly screen = computed(() => {
    const { document } = this.source();
    return document === null ? null : documentScreen(document);
  });
  protected readonly opens = computed(() => {
    const screen = this.screen();
    return screen !== null && this.permissions.can(screen.permission);
  });
}
