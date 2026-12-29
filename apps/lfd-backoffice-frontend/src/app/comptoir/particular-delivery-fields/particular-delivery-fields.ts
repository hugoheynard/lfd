import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { AddressWindowMode, WindowMode } from '@lfd/contracts';
import {
  FoldInputComponent,
  FoldTimeComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import {
  EMPTY_ADDRESS,
  EMPTY_WINDOW,
  type DictatedAddress,
  type TypedWindow,
} from '../particular-offer-draft';

/**
 * **L'adresse dictée et la tranche d'une livraison à un particulier**
 * (`la-commande-offerte.md`, § 2.5). Un particulier n'a pas de carnet chez
 * l'équipe : l'adresse se tape, et ne s'enregistre nulle part ailleurs que
 * sur la commande. La desserte et l'ouverture aux particuliers sont jugées
 * par le serveur, qui les dit dans le devis.
 */
@Component({
  selector: 'app-particular-delivery-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FoldTimeComponent, FoldViewToggleComponent],
  templateUrl: './particular-delivery-fields.html',
  styleUrl: './particular-delivery-fields.scss',
})
export class ParticularDeliveryFields {
  readonly address = model<DictatedAddress>(EMPTY_ADDRESS);
  readonly window = model<TypedWindow>(EMPTY_WINDOW);
  /** Le mode du réglage, tant que l'équipe n'en choisit pas un autre. */
  readonly windowMode = input<WindowMode>('slot');

  /** Le mode choisi, sinon celui du réglage. */
  protected readonly mode = computed<AddressWindowMode>(
    () => this.window().mode ?? this.windowMode(),
  );
  protected readonly modes: readonly FoldViewToggleOption[] = [
    { value: 'deadline', label: 'Échéance' },
    { value: 'slot', label: 'Créneau' },
    { value: 'exact', label: 'Heure fixe' },
  ];

  /** Un autre mode change ce que l'heure veut dire : elle se retape. */
  protected onMode(value: string): void {
    if (value === 'deadline' || value === 'slot' || value === 'exact') {
      this.window.set({ ...EMPTY_WINDOW, mode: value });
    }
  }

  protected onField(field: keyof DictatedAddress, value: string): void {
    this.address.update((address) => ({ ...address, [field]: value }));
  }

  protected onBound(bound: keyof TypedWindow, value: string): void {
    this.window.update((window) => ({ ...window, [bound]: value }));
  }
}
