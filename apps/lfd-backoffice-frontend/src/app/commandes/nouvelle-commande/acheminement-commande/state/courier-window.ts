import type { FulfillmentWindow } from '@lfd/contracts';
import type { JudgedWindow } from '../fulfillment-choice';
import type { AcheminementInputs } from './acheminement-inputs';
import type { CourierDeadline } from './courier-deadline';
import type { CourierSlots } from './courier-slots';
import type { CourierTiming } from './courier-timing';
import type { GeneratedDayWindows } from './zone-day-answer';

function refused(issue: string): JudgedWindow {
  return { window: null, issue };
}

/**
 * **L'heure d'une livraison, jugée** : ce qui part, ou la phrase qui dit pourquoi rien
 * ne part. Une livraison ne part jamais sans heure CHOISIE, même la seule du carnet
 * (Hugo, 2026-10-14).
 */
export class CourierWindow {
  constructor(
    private readonly inputs: Pick<AcheminementInputs, 'draft' | 'addressBook'>,
    private readonly timing: CourierTiming,
    private readonly deadline: CourierDeadline,
    private readonly slots: CourierSlots,
  ) {}

  /** Un autre mode change ce que l'heure veut dire : elle se retape. */
  onTiming(value: string): void {
    if (value !== 'deadline' && value !== 'slot' && value !== 'exact') {
      return;
    }
    this.timing.chosen.set(value);
    this.clearTyped();
    this.inputs.draft().window.set(null);
  }

  /** Oublie les heures en cours de frappe. */
  clearTyped(): void {
    this.deadline.clearTyped();
    this.slots.clearTyped();
  }

  /** Oublie aussi le mode cliqué : la saisie a été remplacée. */
  forget(): void {
    this.clearTyped();
    this.timing.chosen.set(null);
  }

  judged(): JudgedWindow {
    const judged = this.judgedByMode(this.inputs.draft().window());
    return judged.window === null || this.timing.isAhead(judged.window.end)
      ? judged
      : refused(
          `Cette heure de livraison est déjà passée (${judged.window.end}) : choisissez une heure à venir.`,
        );
  }

  private judgedByMode(window: FulfillmentWindow | null): JudgedWindow {
    const mode = this.timing.windowMode();
    const grid = this.timing.zoneGrid();
    if (grid !== null && !this.timing.freeTiming()) {
      return this.inGrid(window, grid);
    }
    const listed =
      mode === 'deadline' ? this.deadline.dayDeadlines().length : this.slots.bookSlots().length;
    if (!this.timing.freeTimeAllowed() && listed === 0) {
      return refused(
        'Plus aucune heure à venir inscrite sur cette adresse aujourd’hui : un client pro n’est livré qu’aux heures de sa fiche.',
      );
    }
    if (mode === 'deadline') {
      return this.asDeadline(window);
    }
    return mode === 'exact' ? this.asExact(window) : this.asSlot(window);
  }

  private asDeadline(window: FulfillmentWindow | null): JudgedWindow {
    if (window !== null && window.start === null) {
      return { window, issue: null };
    }
    return refused(
      this.deadline.deadlineListed()
        ? 'Échéance de livraison à choisir — une de l’adresse, ou une autre heure. Une livraison ne part plus sans heure.'
        : 'Heure limite de livraison à saisir.',
    );
  }

  /** L'heure tapée en saisie libre ; sinon l'une des heures de l'adresse ce jour-là. */
  private asExact(window: FulfillmentWindow | null): JudgedWindow {
    if (this.timing.freeTiming()) {
      return this.slots.typedExact() === ''
        ? refused('Heure fixe de livraison à saisir.')
        : { window, issue: null };
    }
    if (this.slots.bookSlotChoice() !== '') {
      return { window, issue: null };
    }
    return refused(
      this.slots.bookSlots().length > 0
        ? 'Heure de livraison à choisir parmi celles de l’adresse, livrée à heure précise.'
        : 'Cette adresse est livrée à heure précise, et n’a aucune heure ce jour-là — choisissez un autre jour, ou ajoutez l’heure sur la fiche du client.',
    );
  }

  private asSlot(window: FulfillmentWindow | null): JudgedWindow {
    if (this.slots.bookSlots().length > 0) {
      return this.slots.bookSlotChoice() === ''
        ? refused(
            'Créneau de livraison à choisir parmi ceux de l’adresse. Une livraison ne part plus sans heure.',
          )
        : { window, issue: null };
    }
    if (window !== null && window.start !== null) {
      return { window, issue: null };
    }
    return refused(
      this.inputs.addressBook()
        ? 'Créneau de livraison à convenir — l’adresse n’en déclare aucun pour ce jour. Une livraison ne part plus sans heure.'
        : 'Créneau de livraison à saisir : de quelle heure à quelle heure.',
    );
  }

  /**
   * En zone générée, la fenêtre est l'une de la grille du jour, rien d'autre : un
   * créneau repris d'un brouillon ou du carnet est refusé à la passation.
   */
  private inGrid(window: FulfillmentWindow | null, grid: GeneratedDayWindows): JudgedWindow {
    if (this.timing.windowMode() === 'deadline') {
      if (grid.deadlines.length === 0) {
        return refused(
          'La zone ne propose aucune échéance de livraison ce jour-là — choisissez un autre jour.',
        );
      }
      return this.deadline.listedChosen()
        ? { window, issue: null }
        : refused(
            'Échéance de livraison à choisir parmi celles de la zone. Une livraison ne part plus sans heure.',
          );
    }
    if (grid.slots.length === 0) {
      return refused(
        'La zone ne propose aucun créneau de livraison ce jour-là — choisissez un autre jour.',
      );
    }
    return this.slots.bookSlotChoice() === ''
      ? refused(
          'Créneau de livraison à choisir parmi ceux de la zone. Une livraison ne part plus sans heure.',
        )
      : { window, issue: null };
  }
}
