import { Component, computed, input, output } from '@angular/core';
import type { AnswerFolieEventAllergiesPayload } from '@lfd/folie-event-contracts';
import { FoldCheckboxComponent, FoldDisclosureComponent } from 'fold-ng';

export type AllergyChoice = AnswerFolieEventAllergiesPayload['choices'][number];

export interface AllergenFamilyView {
  readonly key: string;
  readonly label: string;
  readonly entries: readonly { readonly code: string; readonly label: string }[];
}

export const choiceKey = ({ kind, key }: AllergyChoice): string => `${kind}:${key}`;

/**
 * Une famille d'allergènes : la cocher entière, ou l'ouvrir pour un seul
 * élément. Cochée entière, ses éléments ne se cochent plus : ils y sont tous.
 */
@Component({
  selector: 'app-allergen-family',
  imports: [FoldCheckboxComponent, FoldDisclosureComponent],
  templateUrl: './allergen-family.html',
  styleUrl: './allergen-family.scss',
})
export class AllergenFamily {
  readonly family = input.required<AllergenFamilyView>();
  /** Les clés cochées, toutes familles confondues (`choiceKey`). */
  readonly chosen = input.required<ReadonlySet<string>>();
  readonly toggled = output<AllergyChoice>();

  protected readonly whole = computed(() =>
    this.chosen().has(choiceKey({ kind: 'category', key: this.family().key })),
  );
  /** Une famille d'un seul élément du même nom n'a rien à préciser. */
  protected readonly detailed = computed(() => {
    const { label, entries } = this.family();
    return entries.length > 1 || (entries.length === 1 && entries[0]?.label !== label);
  });

  protected isChosen(code: string): boolean {
    return this.chosen().has(choiceKey({ kind: 'entry', key: code }));
  }
}
