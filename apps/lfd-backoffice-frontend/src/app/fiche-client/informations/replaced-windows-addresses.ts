import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { DeliveryAddressView } from '@lfd/contracts';

import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';

/**
 * **Les adresses d'un client dont la zone génère les fenêtres** (plan
 * `plan-fenetres-par-zone.md`, § 3.5) : leurs fenêtres du commercial ne sont
 * plus proposées, et la fiche les grise.
 *
 * Lu par `GET /admin/delivery-zones/window-sources`, en un appel pour tous
 * les codes postaux des adresses : la zone s'y résout par la règle des frais,
 * celle que la passation lit. Ouverte au droit de la fiche client.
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
    const codes = [...new Set(addresses.map((address) => address.codePostal.trim()))].filter(
      (code) => code !== '',
    );
    const generated = new Set<string>();
    if (codes.length > 0) {
      try {
        for (const view of await this.zones.windowSources(codes)) {
          if (view.source === 'generated') {
            generated.add(view.postalCode);
          }
        }
      } catch {
        // Une lecture perdue laisse les adresses telles quelles (cf. JSDoc).
      }
    }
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
