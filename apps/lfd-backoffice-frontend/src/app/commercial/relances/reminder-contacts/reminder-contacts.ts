import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ReminderPersonView } from '@lfd/backoffice-contracts';

import { contactRoleLabel } from '../order-reminders.model';

/** Tous les contacts d'un client, avec leur rôle : qui appeler si le premier ne répond pas. */
@Component({
  selector: 'app-reminder-contacts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reminder-contacts.html',
  styleUrl: './reminder-contacts.scss',
})
export class ReminderContacts {
  readonly contacts = input.required<readonly ReminderPersonView[]>();
  protected readonly roleLabel = contactRoleLabel;
}
