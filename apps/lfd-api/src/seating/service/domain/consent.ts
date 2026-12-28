import { RETENTION_DAYS } from "./retention.js";

/**
 * ⚠️ **À VALIDER PAR UN JURISTE** avant la première allergie réelle
 * (`plan-de-table.md`, § 11). Le texte lu au convive et sa version, gardée avec
 * sa réponse : changer le texte demande une version neuve, et une réponse ne
 * s'enregistre que sur le texte en vigueur.
 */
export const CONSENT_VERSION = "draft-1";

export const CONSENT_TEXT =
  "Avec votre accord, nous notons vos allergies pour préparer et servir votre repas. " +
  "Ce sont des données de santé : seules les personnes qui s'occupent de ce repas les lisent. " +
  `Nous les effaçons ${String(RETENTION_DAYS)} jours après la soirée, ou dès que vous le demandez.`;
