# L'export CSV des comptes clients

> État : en production depuis le 2026-12-17. Bouton « Exporter le CSV » de la page « Comptes
> clients ».

## En bref

Un fichier, une ligne par compte (les comptes supprimés n'y sont pas). Il dit :

- **qui est le client** : identité, statut, interlocuteur, téléphone du
  détenteur, sous-compte ou non, et de quel compte principal ;
- **ce qu'il commande** : nombre de commandes, retraits, livraisons, part saisie
  par l'équipe, chiffre d'affaires HT et TTC ;
- **comment il est livré** : créneau, échéance ou heure fixe, et les heures ;
- **son Kbis** : absent, à vérifier ou vérifié, sa date et son âge ;
- **s'il est facturable** : oui ou non, ce qui manque, son mode de règlement, son
  RIB, son mandat édité ou signé.

## Comment lire les colonnes

| Colonne               | Ce qu'elle compte                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Nombre de commandes   | Les commandes passées, au compte ou payées. Ni annulée, ni carte en attente ou refusée. Les offertes y sont.                   |
| % prises par l'équipe | Les commandes saisies au back-office, sur ce nombre. Vide si le client n'a jamais commandé.                                    |
| CA total              | Le périmètre du cockpit : sans les offertes, frais de livraison compris, remboursements partiels non déduits.                  |
| Mode de livraison     | « (réglage général) » : l'adresse n'a pas son propre réglage. Plusieurs adresses se nomment, séparées par une barre.           |
| Âge du Kbis           | Compté depuis la date de délivrance saisie à la vérification.                                                                  |
| Facturable            | Le verdict de l'émission, pour le client qui reçoit la facture (« Facturé à »). Un restaurant maison n'est jamais facturable.  |
| Mandat                | « Édité, non signé », « Signé » ou « Aucun ». Un mandat révoqué ne compte pas. Un site sans mandat montre celui de son payeur. |

Les commandes d'un sous-compte comptent à lui seul, jamais à son principal : les
colonnes se somment sans rien compter deux fois.

**Facturable n'est pas prélevable.** Un client peut recevoir sa facture sans
mandat signé ; c'est son encaissement qui attendra.

**Ce que le fichier ne dit pas** : si le contenu du Kbis correspond à la fiche.
Le back-office ne lit pas les PDF ; la personne qui vérifie l'extrait le compare.

Le fichier porte un nom, un e-mail et le téléphone du détenteur par société
(celui de son compte, celui de la fiche à défaut). Ni rue, ni IBAN, ni référence
de mandat.

## Partie technique

`GET /admin/companies/export.csv` → `ExportCustomersCsvHandler`
(`apps/lfd-api/src/lafoliecoffee/account/application/queries/`), qui réunit cinq
lectures et les passe à une fonction pure, `customersCsv`.

| Lecture                                       | Publiée par                                              |
| --------------------------------------------- | -------------------------------------------------------- |
| `AdminCompanyReader`, `DeliveryTimingsReader` | les comptes                                              |
| `CompanyOrderActivityReader`                  | les commandes, trois regroupements SQL                   |
| `CustomerBillingReadinessReader`              | la comptabilité ; le verdict est `payerIssuanceBlockers` |
| `MandateStandingsReader`                      | déclarée par la comptabilité, implémentée par `payments` |
| `DeliveryAvailabilityReader`                  | le réglage général de livraison                          |

`appBootstrap/wiring/lafoliecoffee/customers-export.module.ts` relie celles qui feraient un cycle. Le
nombre de requêtes ne dépend pas du nombre de comptes.
