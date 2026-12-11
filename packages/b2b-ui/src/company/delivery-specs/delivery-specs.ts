import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { AddressWindowMode, DeliveryContact, DeliverySlot, WindowMode } from '@lfd/contracts';
import {
  FoldCheckboxComponent,
  FoldFieldsetComponent,
  FoldInputComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import {
  buildDeadlines,
  contactIssueOf,
  type DeliveryDraft,
  type DraftDayDeadlines,
  type DraftDaySlots,
  withNoContact,
} from '../delivery-draft.model';
import {
  DeadlineListField,
  type DeadlineListFieldLabels,
} from '../deadline-list-field/deadline-list-field';
import { exactTimeRows, formatDeliveryContact, WEEKDAYS } from '../delivery-format';
import { SlotListField, type SlotListFieldLabels } from '../slot-list-field/slot-list-field';
import { withKnownContact } from '../delivery-address-form/delivery-address-form.model';
import {
  DELIVERY_SPECS_LABELS_FR,
  type DeliverySpecsLabels,
  EXACT_TIMES_ENTRY_FR,
  signatureOptionsOf,
  windowModeOptionsOf,
} from './delivery-specs.labels';

/**
 * Les **consignes de livraison** d'une adresse : quand on vient, à qui on
 * remet, et si la remise se signe.
 *
 * Fragment pur — le lieu lui-même est saisi par `lfd-address-form`, qui ne
 * connaît que la poste. Ne reste sous ce toit que ce qui est propre à LFC.
 * Les messages d'erreur *de forme* sont calculés ici ; la validité globale est
 * au panneau.
 */
@Component({
  selector: 'lfd-delivery-specs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SlotListField,
    DeadlineListField,
    FoldInputComponent,
    FoldCheckboxComponent,
    FoldFieldsetComponent,
    FoldListboxComponent,
  ],
  templateUrl: './delivery-specs.html',
  styleUrl: './delivery-specs.scss',
})
export class DeliverySpecs {
  /** Le brouillon de livraison (two-way). */
  readonly value = model.required<DeliveryDraft>();

  /**
   * Le socle de signature de la SOCIÉTÉ — ce dont cette adresse hérite quand
   * elle ne déroge pas.
   *
   * Il entre ici pour être AFFICHÉ, jamais pour être écrit : sans lui, l'option
   * « comme la société » ne dirait pas ce qu'elle vaut, et choisir entre hériter
   * et déroger demanderait d'aller voir ailleurs.
   */
  readonly signatureFloor = input.required<boolean>();

  /** Contacts connus de l'entreprise, proposés pour préremplir le contact sur place. */
  readonly knownContacts = input.required<readonly DeliveryContact[]>();

  /**
   * Les mots du fragment. Le défaut est le français d'avant l'entrée : le
   * back-office ne passe rien et ne change pas ; l'app cliente passe sa langue.
   */
  readonly labels = input<DeliverySpecsLabels>(DELIVERY_SPECS_LABELS_FR);

  /**
   * Le réglage général « créneau ou échéance » (CA-D2) — ce dont l'adresse
   * hérite quand elle ne déroge pas. Entre pour être AFFICHÉ et pour choisir
   * la saisie à montrer, jamais pour être écrit. `deadline` par défaut : c'est le
   * défaut du commerce tant que personne ne l'a réglé.
   */
  readonly globalWindowMode = input<WindowMode>('deadline');

  /**
   * L'heure précise se pose-t-elle ici ? Faux par défaut : c'est un réglage de
   * l'équipe (Hugo, 2026-12-11), et le serveur refuse le client qui y touche.
   * Le client voit alors ses heures, sans le choix du mode.
   */
  readonly offersExact = input(false);

  /** L'adresse est à heure précise, et celui qui regarde ne la règle pas. */
  protected readonly exactReserved = computed(
    () => !this.offersExact() && this.value().windowMode === 'exact',
  );

  /** Les heures précises à lire, par jour — montrées quand elles ne s'éditent pas. */
  protected readonly exactRows = computed(() =>
    exactTimeRows(buildDeadlines(this.value()), this.labels()).filter((row) => row.text !== ''),
  );

  protected readonly exactEntry = computed(() => this.effectiveWindowMode() === 'exact');

  protected readonly windowModeHint = computed(() =>
    this.offersExact() ? EXACT_TIMES_ENTRY_FR.hint : this.labels().windowModeHint,
  );

  /** Les mots de la liste d'heures : échéances, ou heures précises. */
  protected readonly timesText = computed(() => {
    const labels = this.labels();
    return this.exactEntry()
      ? {
          legend: labels.exactTimesLegend,
          same: EXACT_TIMES_ENTRY_FR.sameEveryDay,
          sameHint: EXACT_TIMES_ENTRY_FR.sameEveryDayHint,
        }
      : {
          legend: labels.deadlinesLegend,
          same: labels.sameDeadlinesEveryDay,
          sameHint: labels.sameDeadlinesEveryDayHint,
        };
  });

  /** Le mode qui s'applique à cette adresse : le sien, sinon le général. */
  protected readonly effectiveWindowMode = computed<AddressWindowMode>(
    () => this.value().windowMode ?? this.globalWindowMode(),
  );

  protected readonly windowModeOptions = computed(() =>
    windowModeOptionsOf(this.labels(), this.globalWindowMode(), this.offersExact()),
  );

  protected readonly windowModeChoice = computed(() => this.value().windowMode ?? 'inherit');

  protected setWindowMode(choice: string): void {
    const mode: AddressWindowMode | null =
      choice === 'slot' || choice === 'deadline' || choice === 'exact' ? choice : null;
    this.set('windowMode', mode);
  }

  protected readonly deadlineLabels = computed<DeadlineListFieldLabels>(() => {
    const labels = this.labels();
    if (this.exactEntry()) {
      return {
        before: EXACT_TIMES_ENTRY_FR.at,
        add: labels.deadlineAdd,
        newDeadline: EXACT_TIMES_ENTRY_FR.newTime,
        remove: labels.deadlineRemove,
        none: EXACT_TIMES_ENTRY_FR.none,
      };
    }
    return {
      before: labels.deadlineBefore,
      add: labels.deadlineAdd,
      newDeadline: labels.deadlineNew,
      remove: labels.deadlineRemove,
      none: labels.deadlinesNone,
    };
  });

  /** Les jours, nommés dans la langue de l'app, pour les créneaux et échéances par jour. */
  protected readonly weekdays = computed(() =>
    WEEKDAYS.map((day) => ({ key: day.value, name: this.labels().weekdays[day.value] })),
  );

  protected setDayDeadlines(day: keyof DraftDayDeadlines, times: readonly string[]): void {
    this.value.update((draft) => ({
      ...draft,
      dayDeadlines: { ...draft.dayDeadlines, [day]: times },
    }));
  }

  protected readonly contactIssue = computed(() => contactIssueOf(this.value()));

  protected readonly slotLabels = computed<SlotListFieldLabels>(() => {
    const labels = this.labels();
    return {
      start: labels.slotStart,
      end: labels.slotEnd,
      add: labels.slotAdd,
      remove: labels.slotRemove,
      none: labels.slotsNone,
      overlap: labels.slotOverlap,
    };
  });

  /**
   * Plusieurs créneaux par jour (CA3b) : une adresse commande parfois le
   * matin ET pour une soirée. La commande, elle, n'en choisit qu'un.
   */
  protected setDaySlots(day: keyof DraftDaySlots, slots: readonly DeliverySlot[]): void {
    this.value.update((draft) => ({
      ...draft,
      daySlots: { ...draft.daySlots, [day]: slots },
    }));
  }

  protected set<K extends keyof DeliveryDraft>(key: K, value: DeliveryDraft[K]): void {
    this.value.update((draft) => ({ ...draft, [key]: value }));
  }

  /**
   * Les contacts connus, proposés au listbox. La **position** sert de valeur :
   * deux personnes peuvent porter le même nom, et rien d'autre ici ne les
   * distingue — ces contacts viennent de la fiche, pas d'une table à identité.
   */
  protected readonly knownContactOptions = computed<readonly FoldSelectOption<number>[]>(() =>
    this.knownContacts().map((contact, index) => ({
      value: index,
      label: formatDeliveryContact(contact),
    })),
  );

  /**
   * Les trois réponses possibles à « signe-t-on ici ? ».
   *
   * L'option d'héritage DIT ce dont elle hérite. « Comme la société » tout court
   * obligerait à ouvrir un autre écran pour savoir ce qu'on choisit — et on
   * choisirait donc au hasard.
   */
  protected readonly signatureOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    signatureOptionsOf(this.labels(), this.signatureFloor(), this.value().noContact),
  );

  /** L'aide sous la signature : sans contact sur place, elle dit pourquoi « exigée » a disparu. */
  protected readonly signatureHint = computed(() =>
    this.value().noContact ? this.labels().signatureNoContactHint : this.labels().signatureHint,
  );

  /** « Pas de contact » : cocher fait tomber une signature exigée, posée ou héritée. */
  protected setNoContact(noContact: boolean): void {
    this.value.update((draft) => withNoContact(draft, noContact, this.signatureFloor()));
  }

  protected readonly signatureChoice = computed(() => {
    const own = this.value().signatureRequired;
    return own === null ? 'inherit' : own ? 'yes' : 'no';
  });

  protected setSignature(choice: string): void {
    this.set('signatureRequired', choice === 'inherit' ? null : choice === 'yes');
  }

  /** « Reprendre un contact connu » : recopie ses champs et lève « pas de contact ». */
  protected onPickContact(index: number): void {
    const picked = this.knownContacts()[index];
    if (picked === undefined) {
      return;
    }
    this.value.update((draft) => withKnownContact(draft, picked));
  }
}
