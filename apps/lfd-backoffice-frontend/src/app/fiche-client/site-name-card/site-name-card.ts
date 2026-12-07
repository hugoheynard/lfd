import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldIconComponent,
} from 'fold-ng';

/**
 * **Le nom d'un site**, et le geste pour le corriger. Il vit à part de
 * l'identité légale, qui est celle du principal et ne se saisit pas ici : le
 * nom, lui, est propre au site — c'est son enseigne.
 */
@Component({
  selector: 'app-site-name-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldElementTitleComponent, FoldButtonComponent, FoldIconComponent],
  templateUrl: './site-name-card.html',
})
export class SiteNameCard {
  readonly name = input.required<string>();
  readonly canManage = input(false);
  readonly rename = output();
}
