import { Component, input, model } from '@angular/core';
import { FoldButtonComponent, FoldFieldsetComponent } from 'fold-ng';

export interface Choice<K extends string> {
  readonly key: K;
  readonly label: string;
}

/**
 * **Une réponse parmi quelques-unes, et aucune au départ.** `fold-choice-group`
 * choisit la première carte tout seul : « aucune allergie » serait répondu à la
 * place de la personne.
 */
@Component({
  selector: 'app-choice-list',
  imports: [FoldButtonComponent, FoldFieldsetComponent],
  templateUrl: './choice-list.html',
  styleUrl: './choice-list.scss',
})
export class ChoiceList<K extends string> {
  readonly label = input.required<string>();
  readonly choices = input.required<readonly Choice<K>[]>();
  readonly value = model<K | null>(null);
}
