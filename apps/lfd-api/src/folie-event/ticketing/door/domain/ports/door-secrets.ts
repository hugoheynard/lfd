/**
 * **Le hasard et les empreintes de la porte** (`plan-e3.md`, § 6.1 et § 7.2).
 * Un port : l'aléa n'entre pas dans le domaine, et seules les empreintes
 * SHA-256 se gardent — ni le code d'ouverture, ni le secret de l'appareil.
 */
export abstract class DoorSecrets {
  /** Un code d'ouverture, 128 bits au hasard. */
  abstract openingCode(): string;

  /** Un secret d'appareil, 256 bits au hasard. */
  abstract deviceSecret(): string;

  /** L'empreinte SHA-256 d'un code ou d'un secret, en hexadécimal. */
  abstract fingerprint(value: string): string;

  /** Le secret correspond-il à l'empreinte ? En temps constant. */
  abstract matches(value: string, fingerprint: string): boolean;
}
