/**
 * **Ce compte est-il joignable ?** — un numéro sur le détenteur, ou sur
 * n'importe lequel de ses interlocuteurs. Un livreur qui cherche une porte
 * doit pouvoir appeler quelqu'un, peu importe qui.
 *
 * Une seule requête, et lisible dans la transaction de l'appelant : c'est ce
 * qui la distingue de la fiche staff (`AdminCompanyReader`), qui assemble ses
 * lectures en parallèle et ne se lit donc que hors transaction. L'activation
 * d'un site porté se décide sous le verrou de la hiérarchie, dans le geste qui
 * l'a causée : un numéro saisi par ce geste doit y être vu.
 */
export abstract class CompanyReachability {
  /** Un identifiant inconnu n'est pas joignable. */
  abstract isReachable(companyId: string): Promise<boolean>;
}
