/** Un jour de service commandé par un compte (une entrée par couple compte × jour). */
export interface OrderedDay {
  readonly companyId: string;
  readonly reference: string;
  readonly name: string;
  /** `AAAA-MM-JJ`. */
  readonly day: string;
}

/**
 * **Le rythme de commande des comptes** : les jours de service commandés dans
 * une fenêtre, et qui a déjà commandé pour un jour. Une commande vivante
 * compte — ni brouillon ni annulée — réglée ou non : un client qui a commandé
 * n'est pas absent parce que sa carte n'est pas encore passée. Les comptes
 * supprimés n'y figurent pas.
 */
export abstract class OrderRhythmReader {
  /** Les jours de service commandés entre `from` et `to`, bornes comprises. */
  abstract orderedDaysBetween(from: string, to: string): Promise<readonly OrderedDay[]>;
  /** Les comptes qui ont une commande vivante pour `day`. */
  abstract companiesOrderedFor(day: string): Promise<ReadonlySet<string>>;
}
