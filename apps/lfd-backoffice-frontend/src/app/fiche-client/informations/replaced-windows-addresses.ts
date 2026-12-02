import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { DeliveryAddressView } from '@lfd/contracts';

import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';

/**
 * **Les adresses d'un client dont la zone génère les fenêtres** (plan
 * `plan-fenetres-par-zone.md`, § 3.5) : leurs fenêtres du commercial ne sont
 * plus proposées, et la fiche les grise.
 *
 * Lu par la route publique de la boutique (`GET /delivery-zones/windows`),
 * la seule qui résout la zone d'un code postal par la règle des frais — la
 * passation lit la même. La source ne dépend pas du jour ; la route en
 * demande un, on lui passe aujourd'hui. Un code postal lu une fois par jeu
 * d'adresses : une société a rarement plus d'une poignée de codes.
 *
 * ⚠️ Un échec se tait : la fiche montre alors les fenêtres telles quelles,
 * comme avant le chantier. Ce n'est qu'une mention — la passation juge.
 */
@Injectable()
export class ReplacedWindowsAddresses {
  private readonly zones = inject(DeliveryZonesService);

  /** Les identifiants des adresses en zone générée. */
  readonly ids = signal<ReadonlySet<string>>(new Set<string>());

  private generation = 0;

  /** Suit les adresses que la fiche affiche, et relit à chaque changement. */
  follow(deliveries: () => readonly DeliveryAddressView[]): void {
    effect(() => {
      const addresses = deliveries();
      untracked(() => void this.read(addresses));
    });
  }

  private async read(addresses: readonly DeliveryAddressView[]): Promise<void> {
    const generation = ++this.generation;
    const day = new Date().toLocaleDateString('sv-SE');
    const codes = [...new Set(addresses.map((address) => address.codePostal.trim()))].filter(
      (code) => code !== '',
    );
    const generated = new Set<string>();
    await Promise.all(
      codes.map(async (code) => {
        try {
          const view = await this.zones.dayWindows(code, day);
          if (view.source === 'generated') {
            generated.add(code);
          }
        } catch {
          // Une lecture perdue laisse l'adresse telle quelle (cf. JSDoc).
        }
      }),
    );
    if (generation === this.generation) {
      this.ids.set(
        new Set(
          addresses
            .filter((address) => generated.has(address.codePostal.trim()))
            .map((address) => address.id),
        ),
      );
    }
  }
}
