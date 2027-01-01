# Plan — le récap des factures, une liste lisible pour le comptable (2026-12-07)

> ⚠️ **Remplacé en partie le 2027-01-01** : la page s'ouvre sur un mois, la liste continue est
> « Tous les mois ». Voir [la refonte](refonte-recap-des-factures/README.md).

📐 Plan, doc-first. Demandé par Hugo le 2026-12-07 : « une seule liste en
infinite scroll, load more, où la date devient un filtre, le moyen de
paiement aussi ; par défaut carte bancaire ne peut pas être impayée » — « un
tracking le plus lisible possible pour le comptable ».

## Partie 1 — l'explication simple

Aujourd'hui, Comptabilité › Récap des factures montre **un mois à la fois**
(flèches mois précédent / suivant) et une seule case « impayées seulement ».
Pour retrouver une pièce, le comptable doit deviner son mois.

Demain :

- **Une seule liste**, la plus récente en haut, qui se charge par 50 à mesure
  qu'on descend (et un bouton « Charger plus » en secours).
- **Des filtres** au-dessus : la période (du … au …), le moyen de paiement,
  l'état (payées / impayées), le client. Ils s'écrivent dans l'adresse : une
  vue filtrée se partage par un lien.
- **Des totaux qui suivent les filtres** : nombre de pièces, net TTC, impayé.
- **Une facture payée par carte est payée**, toujours : elle a été encaissée à
  la commande. Elle ne se déclare pas impayée — ni à l'écran, ni par l'API.

## Partie 2 — la technique

### 2.1 La lecture

`GET admin/accounting/invoice-recap` gagne des paramètres, tous facultatifs :
`from`, `to` (`AAAA-MM-JJ`, bornes incluses, jour d'émission), `means`
(`sepa_debit` | `card` | `bank_transfer` | `none` | `credit_note`, plusieurs
séparés par des virgules), `state` (`unpaid` | `paid`), `q` (enseigne ou
raison sociale, sans casse), `cursor`, `limit` (50 par défaut, 200 au plus).

Réponse : `{ rows, nextCursor, totals: { count, netTtcCents, unpaidTtcCents } }`
— `rows` triées par jour d'émission décroissant, puis numéro décroissant ;
`nextCursor` opaque, `null` à la fin ; `totals` sur **tout** le filtre, pas sur
la page.

- L'ancien paramètre `month` reste servi tel quel (contrat en service, CLAUDE.md
  § 0) ; l'écran neuf ne l'envoie plus.
- **La période se lit en SQL** (`InvoiceRecapReader.issuedBetween`, la lecture
  du propriétaire). Sans `from`, la lecture part du plancher de facturation.
- **Le moyen, l'état et le client se filtrent après la composition des
  lignes** : l'état est calculé (déclarations, rejets bancaires), il n'existe
  dans aucune colonne. C'est assumé tant que le volume est de quelques
  centaines de pièces par mois ; le jour où il grossit, le moyen et le client
  descendent en SQL.
- La page se découpe après le tri, au curseur `(issuedOn, number)`.

### 2.2 La carte bancaire est toujours payée

- **Le bloc de la facture refuse** : `DeclareInvoicePaymentHandler` (bloc
  `invoicing`) refuse `unpaid` sur une facture dont le moyen est la carte
  (`BANK_CARD`) — une `BusinessError` nommée, message pour le personnel :
  « Cette facture a été payée par carte à la commande : elle ne peut pas être
  déclarée impayée. Pour un remboursement, passez par la commande. »
- **Le récap le dit** : `settlementOf` rend `paid` pour une facture carte, quel
  que soit un geste ancien ; l'historique des gestes reste lisible.
- À vérifier en base avant le déploiement : une facture carte déjà déclarée
  impayée (lecture seule).

### 2.3 L'écran

`comptabilite/recap-des-factures/` :

- les flèches de mois disparaissent ; la barre de filtres les remplace
  (`fold-input` de type date pour Du / Au, `fold-listbox` pour le moyen et
  l'état, une recherche pour le client) ; les filtres vivent dans les
  paramètres de l'adresse ;
- colonnes, dans l'ordre de lecture du comptable : **Émise le**, Pièce, Client
  (enseigne en gras, raison sociale dessous), Période facturée, Montant TTC,
  Moyen de paiement, **État** (badge, et le geste de déclaration sauf carte et
  avoir), Cycle de prélèvement, Facture (PDF) ;
- la légende de la table dit les totaux du filtre ;
- chargement au défilement (une sentinelle observée), « Charger plus » en
  secours, un `fold-callout` si une page échoue (les lignes déjà là restent) ;
- la sélection et le zip portent sur des identifiants : le zip ne dépend plus
  d'un mois (`factures-<du>-<au>.zip`, ou le jour, sans période).

### 2.4 Tests

- La lecture : tri, curseur, chaque filtre, les totaux sur le filtre entier,
  `month` toujours servi.
- La carte : la déclaration `unpaid` refusée ; le récap dit « Payée ».
- L'écran : filtres dans l'adresse, chargement de la page suivante, la
  déclaration absente sur une carte.

## 3. La contradiction de `vitruve` (2026-12-07), et la mécanique retenue

Le § 2.1 (une lecture paginée au curseur, filtrée au serveur) est **abandonné**.
Il cassait trois choses : les noms de fichier des PDF, numérotés dans leur
mois (`fileNamesOf`), et donc les zips déjà remis ; l'archive, qui relit un
mois et refuse une pièce « inconnue du mois » ; et le coût — chaque page
relisait toute la période, lignes de facture comprises, sur une base facturée
à l'opération. Le contrat servi aurait aussi changé de forme.

**Ce qui est bâti à la place** — le mois reste l'unité de lecture, la liste
devient une :

- l'écran lit le mois en cours avec la lecture d'aujourd'hui
  (`GET admin/accounting/invoice-recap?month=`, **inchangée**), puis le mois
  précédent à chaque « Charger plus » ou quand le bas de la liste paraît, et
  les met bout à bout, la pièce la plus récente en haut ; il s'arrête au mois
  du plancher de facturation, ou au mois du filtre « Du » ;
- **les filtres s'appliquent aux mois chargés**, à l'écran : la période (Du /
  Au, jours inclus, sur le jour d'émission), le moyen de paiement (un avoir est
  son propre choix, lu sur `kind`, et non `none`), l'état, le client (enseigne
  d'aujourd'hui ou raison sociale figée). Un filtre « Du » plus ancien que le
  dernier mois chargé charge les mois qui manquent ;
- **les totaux** disent les pièces affichées : nombre, net TTC, impayé ;
- **le zip** se demande par mois, comme aujourd'hui : une sélection sur deux
  mois télécharge deux zips (`factures-AAMM.zip`) ; les noms de fichier ne
  changent pas ;
- le coût d'un « Charger plus » est celui d'un mois d'aujourd'hui.

**La carte (§ 2.2), resserrée :**

- le bloc de la facture refuse `unpaid` sur une facture **acquittée** — moyen
  carte (`BANK_CARD`) **et** prépayée en entier à l'émission (`prepaidCents`
  égal au TTC), ce que fait la facture d'une commande payée par carte. Une
  facture libre au moyen carte encaissée hors ligne n'est pas acquittée : elle
  se déclare comme les autres. Message : « Cette facture a été payée par carte
  à la commande : elle ne peut pas être déclarée impayée. Un remboursement
  passe par un avoir. » ;
- **le passé n'est pas réécrit** : un geste `unpaid` déjà enregistré sur une
  facture carte compte encore (`settlementOf` ne change pas) ; l'écran n'offre
  simplement plus « Déclarer impayée » sur une pièce acquittée. La règle a une
  seule source : un prédicat du bloc de la facture, lu par le récap
  (`acquitted` sur la ligne, champ ajouté au contrat).
