# La recherche globale du back-office

**État : ✅ en production depuis le 2026-12-22** (demandée par Hugo le même jour).
Les statistiques d'un produit 🟦 sont sur dev depuis le 2026-12-24, pas encore en production.

## 1. En simple

Dans l'en-tête, un champ **« Client, commande, produit, montant… »**. On tape, des
propositions paraissent, on choisit, la page s'ouvre.

| On tape…                                                        | On ouvre                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------- |
| un numéro de commande, ou la référence que le client lui donne  | la commande                                              |
| une enseigne, une raison sociale, une référence `C-…`, un SIRET | la fiche du client                                       |
| le nom, l'e-mail ou le téléphone d'un interlocuteur             | la fiche du client, onglet de ses interlocuteurs         |
| le nom d'un client ou d'un particulier                          | aussi ses commandes les plus récentes                    |
| le nom ou la référence d'un produit, le nom d'une catégorie     | sa fiche au référentiel                                  |
| le nom ou la référence d'un produit, « Statistiques » 🟦        | ses ventes sur 90 jours, même s'il a quitté le catalogue |
| un morceau de numéro de facture ou d'avoir                      | la pièce                                                 |
| un montant : `49,09` ou `49 €`                                  | les commandes et factures de ce total TTC exact          |

- **Un montant** se reconnaît à ses centimes ou à son « € » : `1209` reste un
  numéro. Il se compare au total TTC, au centime.
- Les accents et les majuscules ne comptent pas, sauf les accents pour les
  commandes.
- Plusieurs mots se cumulent : « martin léa » trouve Léa Martin.
- Deux caractères au moins ; un SIRET ou un téléphone se cherche à partir de
  quatre chiffres.
- **Ctrl+K** ou **⌘K** y mène au clavier. Au téléphone, une loupe ouvre le champ.
- Chacun ne trouve que ce qu'il a le droit de lire.

## 2. Technique

Cinq lectures en parallèle, parce qu'elles n'ont pas le même droit :

| Lecture                                                     | Droit                 | Au plus                  | Requêtes en base                                  |
| ----------------------------------------------------------- | --------------------- | ------------------------ | ------------------------------------------------- |
| `GET /admin/companies/search?q=`                            | `b2b_companies:read`  | 6 clients, 6 personnes   | 2                                                 |
| `GET /admin/orders?q=` ou `?totalCents=`                    | `b2b_orders:read`     | 5 commandes              | la page et son total                              |
| `GET /admin/accounting/invoice-search?q=` ou `?totalCents=` | `b2b_accounting:read` | 5 pièces                 | 1                                                 |
| `GET /admin/growth/products/search?q=` 🟦                   | `b2b_growth:read`     | 5 produits               | 1                                                 |
| `GET /pim/catalogue/search?q=`                              | `pim_catalog:read`    | 5 produits, 3 catégories | l'index n'est relu que si le référentiel a changé |

- Rien ne part à chaque lettre : l'écran attend 300 ms sans frappe. Un montant
  n'interroge que les commandes et les factures.
- Chaque lecture vit chez le propriétaire de ses tables : `lafoliecoffee/account`,
  `lafoliecoffee/orders`, `invoicing/invoice`, `pim/catalogue/search`. Aucun bloc
  n'en lit un autre ; c'est l'écran qui les réunit.
- Un compte supprimé n'est pas proposé, une fiche produit supprimée non plus ;
  une archivée l'est, et le dit. Une personne inscrite à plusieurs titres dans une
  société ne sort qu'une fois.
- Clients et factures se cherchent par `strpos`, jamais par `ILIKE` : un `_` tapé
  reste un `_`.
- L'écran (`shared/global-search/`) jette une réponse dépassée et **dit** une
  lecture en échec : « aucun résultat » ne paraît que si l'on a vraiment cherché.

## 3. Ce qui n'y est pas

- Les particuliers sans commande : ils n'ont pas de fiche où aller.
- Le nom du client pour les factures : elles se lisent sur sa fiche.
- Un montant approché, un montant HT, les virements reçus, les pages du menu.
- Le coût réel en production n'a pas été mesuré.
