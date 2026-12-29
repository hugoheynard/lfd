import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { deliveryOpenTo, type DeliveryAvailabilityView } from '@lfd/contracts';
import type { DeliveryAvailabilityPatch } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { SettingRow } from '../../../reglages/commandes/setting-row/setting-row';
import { DeliveryAvailabilityService } from '../delivery-availability.service';

/** À qui une ligne ouvre la livraison : une clientèle, ou l'équipe pour un particulier. */
type DeliveryOpeningKey = 'b2b' | 'b2c' | 'b2c-staff';

/** Ce que la carte dit d'une clientèle : fermée, et ce que chaque bascule ferait. */
const WORDS: Readonly<
  Record<
    DeliveryOpeningKey,
    {
      readonly label: string;
      readonly closed: string;
      readonly close: string;
      readonly open: string;
    }
  >
> = {
  b2b: {
    label: 'Pros ④',
    closed: 'Les pros ne peuvent plus choisir la livraison.',
    close:
      'La livraison ne sera plus proposée aux pros. Une commande en livraison pas encore validée sera refusée, même saisie par l’équipe. Les commandes déjà passées ne changent pas.',
    open: 'Les pros pourront de nouveau choisir la livraison.',
  },
  b2c: {
    label: 'Particuliers ④',
    closed: 'Les particuliers ne peuvent plus choisir la livraison.',
    close:
      'La livraison ne sera plus proposée aux particuliers dans la boutique. Une commande en livraison pas encore validée sera refusée. Les commandes déjà passées ne changent pas.',
    open: 'Les particuliers pourront de nouveau choisir la livraison dans la boutique.',
  },
  'b2c-staff': {
    label: 'Équipe, pour un particulier ④',
    closed: 'L’équipe ne peut pas livrer un particulier.',
    close:
      'L’équipe ne pourra plus saisir ni passer en livraison la commande d’un particulier. Les commandes déjà passées ne changent pas.',
    open: 'L’équipe pourra livrer un particulier, sans ouvrir la livraison dans la boutique.',
  },
};

/** Une ligne : une clientèle, son état servi, et ce que la bascule ferait. */
interface AudienceRow {
  readonly audience: DeliveryOpeningKey;
  readonly label: string;
  readonly open: boolean;
  readonly closed: string;
  readonly effect: string;
}

/**
 * **④ — à quelles clientèles la livraison est proposée**, dans l'onglet
 * « Livraison et jour même » de « Qui commande », son seul endroit
 * (`documentation/commandes/passation/qui-commande.md`, § 3) ; la page des
 * zones garde le mode de fenêtre, les marges et les frais.
 *
 * Chaque bascule passe par une confirmation qui dit ce qu'elle retire : un clic
 * de travers retirerait un service à toute une clientèle (Hugo, 2026-09-15).
 * L'équipe a sa propre ligne pour un particulier (Hugo, 2026-12-29). Le serveur
 * refuse ensuite une livraison fermée (409). Après un
 * envoi accepté, la carte relit et rend le réglage (`changed`) ; un refus reste
 * dans la carte, sans rien appliquer.
 */
@Component({
  selector: 'app-delivery-audiences-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    SettingRow,
  ],
  templateUrl: './delivery-audiences-card.html',
  styles: ':host { display: block; }',
})
export class DeliveryAudiencesCard {
  private readonly service = inject(DeliveryAvailabilityService);
  private readonly permissions = inject(PermissionsStore);

  /** Le réglage tel que le serveur le tient. */
  readonly settings = input.required<DeliveryAvailabilityView>();
  /** Le réglage relu après un envoi accepté. */
  readonly changed = output<DeliveryAvailabilityView>();

  protected readonly canWrite = computed(() => this.permissions.can('delivery_availability:write'));
  /** La clientèle dont l'envoi est en vol ; `null` au repos. */
  protected readonly saving = signal<DeliveryOpeningKey | null>(null);
  /** Le dernier refus, en clair ; `null` quand le dernier envoi a abouti. */
  protected readonly failure = signal<string | null>(null);

  protected readonly rows = computed<readonly AudienceRow[]>(() => {
    const settings = this.settings();
    const row = (audience: DeliveryOpeningKey, open: boolean): AudienceRow => {
      const words = WORDS[audience];
      return {
        audience,
        label: words.label,
        open,
        closed: words.closed,
        effect: open ? words.close : words.open,
      };
    };
    return [
      row('b2b', settings.openToB2b),
      row('b2c', settings.openToB2c),
      // Tant que l'équipe n'a pas le sien, elle suit celui des particuliers.
      row('b2c-staff', deliveryOpenTo(settings, 'b2c', 'staff')),
    ];
  });

  /** Bascule une clientèle, relit et rend le réglage. */
  protected async toggle(row: AudienceRow): Promise<void> {
    if (this.saving() !== null) {
      return;
    }
    this.saving.set(row.audience);
    this.failure.set(null);
    try {
      await this.service.update(patchOf(row.audience, !row.open));
      this.changed.emit(await this.service.read());
    } catch (error) {
      this.failure.set(
        httpErrorMessage(error, "Le réglage de livraison n'a pas pu être enregistré."),
      );
    } finally {
      this.saving.set(null);
    }
  }
}

function patchOf(key: DeliveryOpeningKey, open: boolean): DeliveryAvailabilityPatch {
  switch (key) {
    case 'b2b':
      return { openToB2b: open };
    case 'b2c':
      return { openToB2c: open };
    case 'b2c-staff':
      return { openToB2cStaff: open };
  }
}
