import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FoldIconComponent } from 'fold-ng';

/**
 * **Le SIRET dans une cellule de table** — chiffres de largeur fixe, un
 * tiret quand il manque.
 *
 * Un sous-compte qui suit la facturation de son principal n'a pas de SIRET à
 * fournir (sous-comptes §2.1 bis) : la case prend le rond barré « non
 * concerné » (décidé par Hugo le 2026-12-10), pour qu'un vide ne se lise pas
 * comme un oubli à relancer.
 */
@Component({
  selector: 'app-siret-cell',
  imports: [FoldIconComponent],
  templateUrl: './siret-cell.html',
  styleUrl: './siret-cell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SiretCell {
  /** Le SIRET tel que stocké — `""` quand la société n'en a pas. */
  readonly siret = input.required<string>();
  /** Vrai quand l'identité légale est portée par le compte principal. */
  readonly carried = input(false);

  protected readonly value = computed(() => this.siret().trim());
}
