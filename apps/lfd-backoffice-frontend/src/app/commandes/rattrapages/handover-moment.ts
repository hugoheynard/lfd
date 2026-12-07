import { localToInstant } from '@lfd/contracts';

/** L'heure saisie, lue : inconnue, un instant, ou ce qui l'empêche. */
export type HandoverMomentReading =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'known'; readonly iso: string; readonly day: string }
  | { readonly kind: 'problem'; readonly text: string };

/**
 * Lit le jour et l'heure de Paris d'un « Enregistrer le retrait », unitaire
 * ou en lot : vides tous les deux, l'heure est « non connue » ; l'un sans
 * l'autre, une heure qui n'existe pas à Paris ou une heure future se refusent
 * avant l'envoi, avec la phrase qui le dit. `noun` nomme le geste dans la
 * phrase du futur (« du retrait », « de la livraison »).
 */
export function readHandoverMoment(
  day: string,
  time: string,
  now: Date,
  noun: string,
): HandoverMomentReading {
  if (day === '' && time === '') {
    return { kind: 'unknown' };
  }
  if (day === '' || time === '') {
    return {
      kind: 'problem',
      text: 'Renseignez le jour et l’heure, ou laissez les deux vides : l’heure sera « non connue ».',
    };
  }
  const instant = localToInstant(day, time);
  if (instant === null) {
    return { kind: 'problem', text: 'Cette heure n’existe pas à Paris ce jour-là.' };
  }
  if (instant.getTime() > now.getTime()) {
    return { kind: 'problem', text: `L’heure ${noun} ne peut pas être dans le futur.` };
  }
  return { kind: 'known', iso: instant.toISOString(), day };
}
