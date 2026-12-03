import type { FulfillmentWindow } from "@lfd/contracts";

/**
 * **Les fenêtres qu'une zone impose un jour donné** (plan
 * `documentation/livraisons/plan-fenetres-par-zone.md`, § 3.4).
 *
 * - `commercial` : la zone laisse décider l'adresse — ses fenêtres inscrites
 *   (`delivery_specs`) valent, et seul le pro est jugé ;
 * - `generated` : la grille de la zone remplace les fenêtres de l'adresse, et
 *   tout requérant y est jugé (D2), sauf le panier récurrent (D6). Les deux
 *   rendus de la grille sont servis : le mode — celui de l'adresse, sinon le
 *   global — se résout à la passation.
 */
export type ZoneWindowsOfDay =
  | { readonly source: "commercial" }
  | {
      readonly source: "generated";
      /** Les créneaux générés du jour, triés. */
      readonly slots: readonly FulfillmentWindow[];
      /** Les échéances générées du jour (toutes les bornes), triées. */
      readonly deadlines: readonly string[];
    };

/** Une zone qui laisse les fenêtres au commercial — le défaut de toute zone. */
export const COMMERCIAL_ZONE_WINDOWS: ZoneWindowsOfDay = { source: "commercial" };

/**
 * **« Quelles fenêtres pour cette zone ce jour-là ? »** — déclaré par les
 * commandes, implémenté par les zones de livraison, qui seules savent ce que
 * leur grille veut dire.
 *
 * La clé est la **zone**, pas l'adresse : la passation la connaît déjà, résolue
 * depuis le code postal livré par la règle même des frais (le préfixe le plus
 * long). Un particulier livré n'a pas d'adresse de carnet, et une adresse du
 * carnet pourrait ne pas être celle qui est livrée.
 */
export abstract class ZoneWindowsReader {
  /**
   * @param day le jour servi (`YYYY-MM-DD`) ; `null` = seules les règles
   *   « tous les jours » comptent, comme pour les fenêtres d'une adresse.
   */
  abstract forZone(zoneId: string, day: string | null): Promise<ZoneWindowsOfDay>;
}
