import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { CounterParticularCard } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent } from 'fold-ng';

import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { contactLineOf, hasEmailOf } from '../particular-contact';
import { ParticularEmailAdd } from '../particular-email-add/particular-email-add';

/** La personne servie, et les gestes qui portent sur elle : son brouillon, en changer. */
@Component({
  selector: 'app-particular-person-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    NgTemplateOutlet,
    ParticularEmailAdd,
  ],
  templateUrl: './particular-person-card.html',
  styleUrl: './particular-person-card.scss',
})
export class ParticularPersonCard {
  readonly person = input.required<CounterParticularCard>();
  /** Le brouillon est-il proposé ? Une commande née d'un bon n'en a pas : le bon la garde. */
  readonly draftOffered = input.required<boolean>();
  readonly draftDisabled = input.required<boolean>();
  readonly draftSaving = input.required<boolean>();

  readonly saveDraft = output();
  readonly changePerson = output();
  /** Sa fiche relue, l'e-mail ajouté. */
  readonly emailAdded = output<CounterParticularCard>();

  /** Au téléphone, les gestes de la personne passent sous son nom. */
  protected readonly phone = narrowViewport();
  protected readonly contactLineOf = contactLineOf;
  protected readonly hasEmailOf = hasEmailOf;
}
