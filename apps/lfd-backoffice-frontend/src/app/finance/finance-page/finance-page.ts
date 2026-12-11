import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * **L'hôte de l'espace Comptabilité** (la société, adresses `/finance`) : il
 * rend la vue. Pas de rail secondaire : depuis que l'Admin a son espace, les
 * vues sont au menu principal (décidé par Hugo le 2026-12-11). Pas de
 * `fold-page-layout` ici : chaque vue porte le sien.
 */
@Component({
  selector: 'app-finance-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  templateUrl: './finance-page.html',
})
export class FinancePage {}
