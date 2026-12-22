import { TestBed } from '@angular/core/testing';

import { ORDER_NOTE_MAX, OrderNote } from './order-note.service';

describe('OrderNote (boutique)', () => {
  let note: OrderNote;

  beforeEach(() => {
    TestBed.resetTestingModule();
    note = TestBed.inject(OrderNote);
  });

  /**
   * Régression : le panier n'avait aucun champ, et la passation envoyait
   * toujours une note vide — le mot d'une cliente n'arrivait jamais à l'équipe.
   */
  it('part avec la passation, sans ses blancs de bord', () => {
    note.set('  Sonner deux fois  ');

    expect(note.payload()).toBe('Sonner deux fois');
  });

  it('sans saisie, rien ne part', () => {
    expect(note.payload()).toBe('');
  });

  it('trop longue au-delà de la borne, pas à la borne', () => {
    note.set('x'.repeat(ORDER_NOTE_MAX));
    expect(note.tooLong()).toBe(false);

    note.set('x'.repeat(ORDER_NOTE_MAX + 1));
    expect(note.tooLong()).toBe(true);
  });

  it('la commande passée, la suivante repart sans note', () => {
    note.set('La porte du fond');
    note.forget();

    expect(note.value()).toBe('');
  });
});
