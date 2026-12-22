# Plan — le paiement au compte, en procédure et sans moyen par défaut

> ✅ **En production depuis le 2026-12-22 (L1, L2, L3)**, le refus d'un accord sans
> moyen étant déployé après l'écran ; plan validé par
> Hugo le même jour (D1, D2 et D3 comme proposé). Demandé par Hugo : accorder d'abord,
> choisir ensuite le moyen et la périodicité, puis remplir ce que ce moyen
> demande ; plus aucun moyen par défaut. Les affirmations sur l'existant ont été
> lues dans le code le 2026-12-22, puis contredites par
> `vitruve` le même jour : ses deux objections bloquantes et ses sept sérieuses
> sont intégrées ci-dessous.

# Partie 1 — L'idée, simplement

Aujourd'hui, la fiche client demande le RIB, puis le mandat, et **seulement à la
fin** si l'on accorde le paiement au compte. Et tant que personne n'a choisi, le
client est au prélèvement sans que quiconque l'ait dit.

Demain :

```mermaid
flowchart TD
  A["Paiement au compte<br/>non accordé"] -->|Accorder| B["Un panneau, rien de coché :<br/>quel moyen ? quelle périodicité ?"]
  B --> P["Prélèvement SEPA"]
  B --> V["Virement bancaire"]
  B --> L["Carte par lien"]
  P --> P2["Onglets : Coordonnées bancaires, Mandat"]
  V --> V2["Nos coordonnées, l'échéance,<br/>les factures à régler"]
  L --> L2["Rien à remplir"]
  P2 --> D{"RIB et mandat actif ?"}
  D -- non --> T["Accordé, à compléter"]
  D -- oui --> R["Accordé, prêt"]
```

- **Accorder, c'est choisir.** Le bouton « Accorder » ouvre un panneau ; il ne
  s'enregistre qu'avec un moyen. On ne peut donc plus accorder sans choisir.
- **Accorder ne bloque pas la vente.** Le client commande au compte tout de
  suite ; si le RIB ou le mandat manque, la fiche dit « Accordé, à compléter ».
- **Les clients déjà au compte sans moyen choisi** s'affichent « Moyen à
  confirmer ». Leur facturation ne change pas d'un centime.

## Ce que Hugo a décidé (2026-12-22)

| #   | La question                                                                                         | La décision                                                                                                                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Qui choisit le moyen **en accordant** ? Changer de moyen est réservé à un droit de la comptabilité. | Celui qui accorde, **si le client n'a jamais commandé au compte et n'a aucun mandat actif**. Sinon la comptabilité choisit le moyen, puis on accorde. Sans cette limite, un commercial pourrait retirer l'accord d'un client prélevé et le rendre au virement |
| D2  | Un client sans choix, mais avec un **mandat signé et actif** : à confirmer ou pas ?                 | Pas à confirmer : il a signé. L'écran dit « Prélèvement SEPA, mandat signé »                                                                                                                                                                                  |
| D3  | Que devient le défaut « prélèvement » dans les factures ?                                           | Il reste, pour lire le **passé** : des factures ont été émises avec lui. Un nouvel accord ne pourra plus s'appuyer dessus ; les cas restants se voient « à confirmer » (§ 4)                                                                                  |

# Partie 2 — La technique

## 1. Ce qui existe

- **L'accord** : `PATCH /admin/companies/:companyId/granted-terms` →
  `GrantTermsHandler` → `Company.grantTerms`. Il ne dit rien du moyen.
- **Le moyen** : `payer_collection_means`, un historique en ajout seul par payeur
  **et par entité émettrice**. Aucun segment = prélèvement
  (`DEFAULT_COLLECTION_MEANS`).
- 🔴 **Choisir le prélèvement n'écrit rien.** `PayerCollectionMeansHistory.change`
  compare au moyen en vigueur : sans segment, celui-ci est déjà le prélèvement,
  et le geste rend `null`. Un choix explicite du prélèvement est aujourd'hui
  **impossible à enregistrer**, donc indiscernable d'une absence de choix.
- **L'absence de choix se lit déjà** : `PayerCollectionMeansView.since === null`
  et `scheduled === null`.
- **Deux ouvertures posent déjà leur moyen dans leur transaction** : le comptoir
  (`CounterPayerOpening`) et l'organisme public (`PublicPayerOpening`), tous deux
  au virement, par un port que `account` déclare et que la comptabilité
  implémente.
- **Le mode de facturation a vécu le même passage** : premier choix sans rien de
  coché, `chooseFirst`, « Mode non choisi », « N clients sans mode choisi »
  ([`le-mode-de-facturation-d-un-client.md`](facturation/le-mode-de-facturation-d-un-client.md),
  § 2.3). Ce plan reprend sa forme.

## 2. Accorder avec un moyen (L1, API)

**Domaine** — `PayerCollectionMeansHistory.chooseFirst(means, gesture, closures, standing)` :

| État du payeur chez l'entité                                       | Ce que fait le geste                                              |
| ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| aucun segment vivant, **prélèvement** choisi                       | écrit un segment daté de la **dernière clôture passée**           |
| aucun segment vivant, autre moyen, **jamais commandé au compte**   | immédiat, daté de la dernière clôture passée                      |
| aucun segment vivant, autre moyen, a déjà commandé ou mandat actif | refus : la comptabilité choisit (D1)                              |
| un segment vivant, le même moyen                                   | rien                                                              |
| un segment vivant, un autre moyen, **jamais commandé au compte**   | **correction** : le segment est annulé, le nouveau prend sa place |
| un segment vivant, un autre moyen, a déjà commandé                 | refus : « déjà choisi », et renvoi au changement de moyen         |

- **Confirmer le prélèvement** se date du passé sans rien changer : la période en
  cours se lisait déjà ainsi.
- **La correction** existe parce que la confirmation, elle, laisse une trace : sans
  elle, un « prélèvement » coché par erreur chez un client neuf repousserait le
  virement à la prochaine clôture (`isQuietSince`), alors qu'il est immédiat
  aujourd'hui. Annuler un segment déjà en vigueur puis en écrire un autre est ce que
  fait `openAsPublicPayer` ; le déclencheur en base l'admet.
- **Un mode programmé ne refuse pas un premier choix.** Un client qui a déjà
  commandé sans avoir choisi son mode voit ce mode **programmé** ; la règle K1
  refuserait alors tout moyen, et l'accord avec. Ce cas ne se présente que pour le
  geste de la comptabilité (dernière ligne de D1) : son moyen prend effet **à la
  même clôture que le mode**, qui est une frontière des deux rythmes. Une période
  n'a toujours qu'un moyen.

**Le droit** — l'accord reste sous le droit sociétés. « Jamais commandé au compte »
(`hasEverOrdered`) et « aucun mandat actif » se jugent **au serveur, sous le verrou
du payeur**. Le geste de la comptabilité est la route existante
(`PUT …/payers/:companyId/collection-means`, `b2b_collection_means:write`), qui
appelle `chooseFirst` quand rien n'est choisi : sans quoi le prélèvement y resterait
impossible à enregistrer.

**Port** — `account` déclare `AccountPaymentOpening.open(payer, means, at, staffUserId)`,
la comptabilité l'implémente. Le motif, obligatoire en base, est écrit par le
système : « Choisi en accordant le paiement au compte. »

- **Plusieurs entités** : le moyen se pose chez les entités en service **sans
  segment**. Une entité qui en porte déjà un autre fait refuser l'accord, en la
  nommant : deux moyens différents feraient échouer la lecture de l'espace client
  (`SeveralClientCollectionMeansError`).
- **Aucune entité en service** : refus, l'accord ne s'écrit pas.
- **Site facturé chez son principal** : il n'a pas de moyen à lui. Le port n'écrit
  rien et l'accord passe, comme aujourd'hui.

**Commande** — `grantTermsPayloadSchema` gagne `collectionMeans`, **facultatif**
dans ce lot, refusé avec un retrait ou sur un compte déjà accordé (l'agrégat sort
avant d'écrire quand rien ne change : le moyen serait ignoré en silence).
`GrantTermsCommand` gagne l'auteur, et le handler l'horloge. Dans une même
transaction : enregistrer l'accord, prendre le verrou, **puis** lire la situation du
payeur et juger le moyen — lue avant, elle refuserait la carte par lien, permise au
seul client au compte.

**Lire et confirmer** — sous le droit sociétés, sur le modèle de
`…/billing-mode/initial` :

- `GET /admin/companies/:companyId/collection-means/initial` : le moyen déjà posé, les
  moyens permis, « à confirmer » ou non, et qui peut choisir. L'écran d'aujourd'hui
  lit le moyen sous `b2b_accounting:read`, que le commercial n'a pas dans la graine
  des rôles.
- `PUT` sur la même adresse : confirmer un compte **déjà** accordé, par `chooseFirst`.

**Comptoir** : un compte ouvert au comptoir naît au virement, et le garde après sa
conversion. Le passer au prélèvement est un changement de moyen ; le panneau
montre le moyen déjà posé et le dit avant l'envoi.

**Journal** : confirmer le prélèvement donne un fait dont l'avant et l'après sont
égaux ; il lui faut sa phrase, « Moyen choisi : prélèvement SEPA ».

## 3. L'écran (L2, back-office)

`paiement-section` (≈ 750 lignes) se découpe ; il ne grossit pas.

1. **Non accordé** : une ligne et un bouton « Accorder le paiement au compte » ;
   la demande du client s'y lit, s'il en a fait une. Rien d'autre.
2. **Le panneau** `grant-account-panel/` : le moyen, rien de coché, puis la
   périodicité — dite si elle est déjà choisie, à choisir sinon. Un moyen déjà posé
   se lit « dernier moyen ». Le bouton éteint dit ce qui manque, ou que la
   comptabilité doit choisir d'abord.
3. **Accordé** : une phrase, « Prélèvement SEPA · mensuel », et un badge
   « à compléter » ou « prêt ». Puis :
   - prélèvement : `fold-tabs` « Coordonnées bancaires » et « Mandat », un point
     sur l'onglet incomplet, ouvert sur le premier qui manque ;
   - virement : la carte actuelle (`bank-transfer-means`) ;
   - carte par lien : la phrase actuelle.
4. **Changer de moyen** : le geste actuel, avec son motif et sa date d'effet,
   derrière un bouton. Le retrait reste dans l'onglet Zone de danger.

La périodicité a sa propre route et s'enregistre **avant** l'accord. Si l'accord
échoue ensuite, le mode reste choisi : il rythme aussi les factures d'un client
qui paie à la commande, et l'écran le dit au lieu de parler d'échec complet.

Les étapes « RIB du client » et « Mandat » de l'encart « Dossier incomplet »
continuent d'ouvrir le bon onglet (`reveal`).

## 4. Fermer la porte, puis confirmer l'existant (L3)

- **Le refus** : une fois L2 en production, un **nouvel** accord à un compte **qui
  se facture lui-même** est refusé sans `collectionMeans`, en disant quoi choisir.
  Un site facturé chez son principal, un accord inchangé et un retrait passent.
- **Les appelants à passer d'abord** : trois semis (`client.seed.ts`,
  `neighbour-clients.seed.ts`, `invoice-payers.seed.ts`) et l'e2e des pièces du
  compte ; les autres e2e posent l'accord en base.
- **« Moyen à confirmer »**, par entité : un payeur au compte, facturé en son nom,
  sans segment vivant chez elle **et** sans mandat actif chez elle (D2). Compté et
  listé sur la page de l'entité, comme « sans mode choisi » ; dit sur la fiche, avec
  un bouton « Confirmer ».
- **Il restera des comptes à confirmer**, et ce compte est là pour les montrer : un
  site au compte qui se détache de son principal, et tous les payeurs d'une entité
  mise en service plus tard.
- **Pas de migration de données.** Écrire des choix à la place de l'équipe
  fabriquerait une décision que personne n'a prise.
- 🔴 **`DEFAULT_COLLECTION_MEANS` reste** (D3). `collectionMeansAt` relit des
  périodes closes : rendre « rien » pour un payeur sans segment changerait le
  moyen de bons déjà arrêtés, et une facture ne peut pas partir sans qu'on sache
  comment elle se règle. Le défaut devient une règle de lecture ; son commentaire
  le dit.

## 5. Analytics suit (L3)

La répartition par mode de paiement
([`le-chiffre-d-affaires.md`](../commandes/le-chiffre-d-affaires.md)) range les
comptes jamais choisis au prélèvement. Elle gagne une part « Moyen à confirmer »,
avec la règle du § 4 : dès qu'un choix existe, ses commandes passées se lisent
comme aujourd'hui. Sa lecture SQL mêle les entités ; elle devra n'en lire qu'une,
celle en service, avant que des confirmations s'écrivent chez plusieurs.

## 6. Ce qui prouve que rien ne bouge

1. **Neutralité des lectures** : pour un payeur sans segment,
   `chooseFirst("sepa_debit")` laisse `collectionMeansAt` et `latest` identiques à
   tout instant, un mode programmé compris.
2. **Neutralité des gestes** : client neuf, prélèvement coché par erreur puis
   virement → immédiat, comme aujourd'hui.
3. **E2e** : deux payeurs identiques, l'un confirmé au prélèvement, l'autre non :
   mêmes factures de période et même lot.
4. **E2e du droit** : client prélevé, accord retiré puis rendu au virement sans le
   droit comptable → refus, **et l'accord n'est pas écrit**.
5. **E2e** : client qui a déjà commandé, sans mode choisi, mis au virement par la
   comptabilité → le mode et le moyen prennent effet à la même clôture.
6. **E2e** : accorder avec la carte par lien en un geste ; organisme public au
   prélèvement → refus ; deux entités en désaccord → refus qui nomme l'entité.
7. **E2e** : rejouer l'accord n'écrit ni second segment ni second fait.
8. **Écran** : rien de coché ; le bouton éteint dit pourquoi ; un RIB saisi fait
   passer le point d'un onglet à l'autre.

## 7. Les lots

| Lot | Contenu                                                                             | Dépend de            | Retour arrière                                                |
| --- | ----------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------- |
| L1  | `chooseFirst`, le port, la lecture et la confirmation, `collectionMeans` facultatif | D1                   | l'ancien écran ne l'envoie pas : rien ne change               |
| L2  | la procédure et ses onglets                                                         | L1 en production     | revenir à l'écran d'avant ; les segments écrits restent vrais |
| L3  | le refus sans moyen, « à confirmer », Analytics                                     | L2 en production, D2 | retirer le refus                                              |

Aucune migration de schéma : la table, ses contraintes et ses déclencheurs
suffisent.

## 8. L'ordre de mise en production

🔴 **L'API d'abord, l'écran ensuite, le refus en dernier.** L'ancien écran accorde
sans moyen : le refus (`CollectionMeansRequiredError`) lui rendrait un 400 tant que
la page n'est pas rechargée. Le message le dit (« rechargez la page »), et rien
d'autre ne casse : les champs neufs sont facultatifs.

## 9. Ce que le bâti a précisé

- **Un seul bouton, quel que soit le droit.** La carte « Moyen de paiement »
  (`fiche-client/collection-means-card/`), jumelle de celle du mode, dit l'état et
  n'offre qu'un geste : « Choisir » tant que personne ne l'a fait, « Changer »
  ensuite. Avec le droit de la comptabilité, le panneau offre aussi les moyens que
  l'accord seul refuserait, contre un motif.
- **La périodicité n'est demandée qu'avec le premier moyen.** Un moyen déjà posé
  peut être programmé, et bloque alors tout changement de mode (K1) : l'exiger
  aurait bloqué l'accord.
- **Un accord inchangé qui porte un moyen** repasse par le même jugement : un rejeu
  n'écrit rien, un moyen différent est jugé. Il n'est pas refusé d'office, sans quoi
  un double clic rendrait une erreur.
- **Confirmer un moyen ne demande pas la périodicité** : la fiche la règle juste en
  dessous.

**À mesurer en production avant L1** (lecture seule, non fait) : combien de comptes
sont au compte sans moyen choisi, combien ont déjà commandé, combien ont un mandat
actif, combien n'ont pas choisi leur mode. C'est la taille du travail de
confirmation, et le nombre de clients que D1 renvoie à la comptabilité.
