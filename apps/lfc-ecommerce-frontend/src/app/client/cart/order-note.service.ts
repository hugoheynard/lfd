import { computed, Injectable, signal } from '@angular/core';

/**
 * La longueur d'une note au panier. Le contrat ne borne pas la note
 * (`orderContentShape.note`) : la borne est celle de l'écran, assez longue pour
 * « sonner deux fois, la porte du fond », assez courte pour tenir sur la feuille
 * de tournée.
 */
export const ORDER_NOTE_MAX = 500;

/**
 * **Le mot du client sur sa commande**, saisi au panier.
 *
 * La note part avec la passation (`note` du contrat) et l'équipe la lit sur la
 * commande, les bons et la feuille de tournée. Elle vit le temps d'un panier :
 * la commande passée, la suivante repart sans note.
 *
 * Elle n'est pas rangée par espace : seul l'espace affiché passe commande, et
 * la note se voit au-dessus du bouton qui l'envoie.
 */
@Injectable({ providedIn: 'root' })
export class OrderNote {
  private readonly draft = signal('');

  /** La note telle que saisie. */
  readonly value = this.draft.asReadonly();

  /** Trop longue : le panier le dit et retient le bouton. */
  readonly tooLong = computed(() => this.draft().trim().length > ORDER_NOTE_MAX);

  set(value: string): void {
    this.draft.set(value);
  }

  /** Ce qui part avec la passation : la note sans ses blancs de bord. */
  payload(): string {
    return this.draft().trim();
  }

  /** La commande est passée : la suivante repart sans note. */
  forget(): void {
    this.draft.set('');
  }
}
