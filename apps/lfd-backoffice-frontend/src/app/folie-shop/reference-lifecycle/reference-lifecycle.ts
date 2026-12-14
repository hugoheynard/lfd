import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { FolieShopListedStatus } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

/**
 * **Archiver, restaurer, supprimer** un élément du référentiel de la Folie
 * Shop — la grammaire du § 5.7 du plan, sans l'étape « en ligne ».
 *
 * En service, on archive (réversible). Archivé, on restaure, ou l'on supprime :
 * la suppression ne se propose QUE depuis l'archive, et sa confirmation fait
 * retaper le nom. Archiver ou restaurer deux fois ne fait rien côté serveur.
 */
@Component({
  selector: 'app-reference-lifecycle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './reference-lifecycle.html',
  styleUrl: './reference-lifecycle.scss',
})
export class ReferenceLifecycle {
  readonly status = input.required<FolieShopListedStatus>();
  /** Le nom français : la phrase à retaper pour supprimer. */
  readonly name = input.required<string>();
  /** Ce qu'archiver veut dire pour CET élément, en une phrase. */
  readonly archiveMessage = input.required<string>();
  /** Ce que restaurer rend ; un produit, lui, revient en brouillon (§ 5.7). */
  readonly restoreMessage = input('Il revient en service, et redevient proposé à la saisie.');
  readonly busy = input(false);

  readonly archive = output();
  readonly restore = output();
  readonly remove = output();
}
