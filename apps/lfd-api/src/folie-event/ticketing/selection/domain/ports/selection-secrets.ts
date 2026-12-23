/**
 * **Le secret d'une sélection et les empreintes** (`plan-e4.md`, § 5.8) : le
 * secret, que l'écran de l'acheteur tire, ouvre la sélection (la lire,
 * l'étendre, la payer). Seules les empreintes SHA-256 se gardent — celle du
 * secret, 256 bits au hasard, et celle de l'IP cliente.
 */
export abstract class SelectionSecrets {
  /** L'empreinte SHA-256 d'une valeur, en hexadécimal. */
  abstract fingerprint(value: string): string;

  /** Le secret correspond-il à l'empreinte ? En temps constant. */
  abstract matches(value: string, fingerprint: string): boolean;
}
