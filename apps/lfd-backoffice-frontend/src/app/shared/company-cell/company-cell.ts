import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FoldIconComponent } from 'fold-ng';

/**
 * **La société dans une cellule de table** — l'enseigne en gras, la raison
 * sociale dessous, et la fiche client derrière une flèche ronde, à droite,
 * centrée sur les deux lignes (décidé par Hugo le 2026-12-10).
 *
 * Toujours deux lignes : sans enseigne, la raison sociale prend la première
 * en gras et se répète dessous (décidé par Hugo le 2026-11-30). Les rangées
 * gardent ainsi la même hauteur, et l'œil trouve la raison sociale au même
 * endroit sur chacune.
 *
 * La flèche est un vrai lien (`href`, clic molette, Cmd+clic) : un bouton qui
 * navigue perdrait l'ouverture dans un onglet. Elle arrête la propagation pour
 * ne pas déclencher aussi le clic de la rangée qui la porte. Sans `companyId`,
 * pas de flèche. Le contenu projeté (un badge, un mode de règlement) se range
 * sous les deux lignes.
 */
@Component({
  selector: 'app-company-cell',
  imports: [RouterLink, FoldIconComponent],
  templateUrl: './company-cell.html',
  styleUrl: './company-cell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanyCell {
  /** L'enseigne — vide ou `null` quand la société n'en déclare pas. */
  readonly tradeName = input<string | null | undefined>(null);
  readonly legalName = input.required<string>();
  /** La société dont on ouvre la fiche ; sans elle, pas de flèche. */
  readonly companyId = input<string | null | undefined>(null);

  protected readonly displayName = computed(() => {
    const trade = this.tradeName()?.trim() ?? '';
    return trade === '' ? this.legalName() : trade;
  });

  protected readonly sheetLabel = computed(() => `Voir la fiche de ${this.displayName()}`);
}
