# Plan — l'export comptable sans doublon

> **Plan, 2026-12-17, rien de bâti.** Demandé par Hugo le 2026-12-17 : aucun
> doublon dans l'export comptable, les fichiers exportés sont gardés, ce qui a
> déjà été exporté est exclu du suivant, un seul bouton « Export comptable » et,
> à côté, un bouton pour voir les fichiers générés. Un compte client ne dépasse
> pas `C` et 12 caractères. L'état d'aujourd'hui est dans
> [`export-comptable-ve3.md`](export-comptable-ve3.md).
>
> Contredit par `vitruve` le 2026-12-17 ; ses six bloquants et ses sérieux sont
> corrigés ici, ou posés au § 8.

## Partie 1 — en simple

**Aujourd'hui**, le bouton recalcule le fichier du mois à chaque clic. Rien ne
retient ce qui est parti. Exporter novembre deux fois donne deux fois les mêmes
pièces, et c'est au cabinet de s'en apercevoir.

**Demain**, une pièce ne part qu'une fois :

```mermaid
flowchart LR
  B["Export comptable"] --> Q["Les pièces jamais exportées"]
  Q --> F["Un fichier gardé<br/>avec la liste de ses pièces"]
  F -->|"donné au cabinet"| T["Transmis<br/>ne s'annule plus"]
  F -->|"faux, pas encore donné"| A["Annulé<br/>ne se télécharge plus"]
  A -->|"ses pièces repartent"| Q
```

- **« Export comptable »** prend toutes les factures et tous les avoirs jamais
  exportés. Avant de confirmer, l'écran dit combien de pièces, de quelle date à
  quelle date, et le total. Il n'y a plus de mois à choisir.
- **« Fichiers générés »** liste les exports : date, auteur, nombre de pièces,
  total, état. Retélécharger rend **le même fichier**, à l'octet près.
- **« Marquer transmis »** se fait quand le fichier est donné au cabinet. À
  partir de là, l'export ne s'annule plus.
- **Un fichier faux, pas encore transmis,** s'annule avec un motif. Il reste dans
  la liste mais ne se télécharge plus, et ses pièces repartent dans le suivant.
- **Une facture émise après coup** part dans l'export suivant.
- **Un fichier jamais téléchargé** est signalé avant tout nouvel export : sinon
  ses pièces ne partiraient jamais, sans que personne le voie.

Ce que le système ne peut pas empêcher : que le cabinet importe deux fois le
même fichier, ou qu'on annule un fichier déjà donné sans l'avoir marqué
transmis. La confirmation de l'annulation pose la question.

## Partie 2 — la technique

### 1. Le modèle

Trois tables neuves, écrites par `lafoliecoffee/accounting/` :

- **`ledger_export`** : `id`, `reference` unique (`VE3-2026-0001`, une suite pour
  toutes les sociétés, tenue par son propre compteur), `legal_entity_id`,
  `issuing_application`, auteur et instant, `piece_count`, totaux, `csv` (le texte
  exact), `last_downloaded_at`, puis transmis (instant, auteur) **ou** annulé
  (instant, auteur, motif). Un CHECK interdit les deux ensemble, comme
  `account_bank_export_closed_once`.
- **`ledger_export_piece`** : `export_id`, `invoice_id` (opaque, sans clé
  étrangère : la facture est au bloc `invoicing`), `invoice_number`,
  `released_at`.
- **`ledger_export_start`** : la reprise (§ 4), une ligne par société et
  application, et les pièces déclarées déjà transmises.

**L'interdit est en base** : index unique partiel sur `invoice_id` où
`released_at IS NULL`. Des déclencheurs refusent tout `DELETE`, toute
modification du `csv` et des pièces, et n'admettent `released_at` qu'une fois, sur
un export annulé.

**Le nom du fichier** (Hugo, 2026-12-17) : le numéro unique, la première pièce,
la dernière, dans l'ordre des rangs —
`VE3-2026-0001_FA-CRZ-2026-000030_FA-CRZ-2026-000041.csv`. Il est figé avec
l'export. Les bornes situent le fichier ; elles ne promettent pas que toutes les
pièces entre les deux y sont (une pièce repartie après annulation peut manquer à
la suite) : la liste des pièces fait foi.

Le CSV vit en base, pas au stockage : il est petit, et s'écrit dans la même
transaction que ses pièces, sans appel réseau.

### 2. Les gestes

Tous en `company_finance:write`, avec une clé d'intention (`runSealed`) et un
fait au journal dans la même transaction. La commande rend un identifiant.

- **Générer** porte le nombre et le total affichés à la confirmation ; s'ils ont
  changé, 409 et l'écran relit. En une transaction : un verrou par société, pris
  avant toute lecture ; les pièces jamais exportées ; les écritures et le CSV par
  les services purs d'aujourd'hui (`ledgerDocuments`, `ledgerEntries`,
  `ledgerCsv`) ; l'export et ses pièces. Aucune pièce : 409 qui le dit.
- **Télécharger** est un `POST` : il garde l'instant. Refusé sur un export annulé,
  comme `AccountBankExport.assertDownloadable`.
- **Marquer transmis** demande un téléchargement préalable.
- **Annuler** prend le même verrou, et refuse un export transmis.

`invoicing` publie une lecture neuve à côté d'`EntityMonthLedger` : les
identifiants des pièces d'une société et d'une application, puis les pièces par
identifiants. Le commerce soustrait ce qu'il a exporté. Aucune jointure ne
traverse les deux propriétaires. Le suivi se fait par identifiant, jamais par
date : une pièce tardive ne se perd pas. Les identifiants relus grossissent avec
les années : à borner au bâti, et à mesurer.

**Les refus d'aujourd'hui** (client sans code, taux sans compte, pièce illisible)
nomment toutes les pièces en cause d'un coup et n'écrivent rien. Ils bloquent
désormais **tout** l'export suivant, et non un seul mois (§ 8).

### 3. Les lectures et l'écran

- `GET ledger-exports/pending` rend **chaque société**, avec le nombre de
  pièces, le total et la date de la plus ancienne : une société oubliée se voit.
- `GET ledger-exports` pour « Fichiers générés ».
- La barre du récap perd son champ « Mois », qui se lit à tort comme un filtre de
  la liste. Le choix de société ne paraît que s'il y en a plusieurs.
- L'ancienne route `GET ledger-export` refuse **dès le premier lot** une société
  qui a sa reprise : 409 « recharger l'écran ». Sinon un onglet resté ouvert
  sortirait un mois entier, pièces déjà parties comprises. Elle disparaît au
  déploiement suivant.

### 4. La reprise : ce qui est déjà parti

Aucune trace ne dit quels fichiers le cabinet a reçus. Avant le premier export
d'une société, un geste unique : **« Rien n'a été transmis »**, ou la liste des
pièces, où l'on désigne la **dernière pièce transmise par son numéro** et où l'on
décoche les absentes, total affiché. Une date ne suffirait pas : une pièce émise
l'après-midi d'un fichier du matin ne partirait jamais.

**Le point de départ, dit par Hugo le 2026-12-17** : le cabinet a importé jusqu'à
`FA-CRZ-2026-000029` comprise. La reprise de cette société part donc de là, et le
premier export gardé commence à la pièce suivante. Elle se confirme à l'écran,
liste sous les yeux.

Sans ce geste, l'export est refusé. La reprise ne se défait plus après le premier
fichier, et ne passe pas par le calcul des écritures : un client sans code ne la
bloque pas.

### 5. Le compte client : `C` et 12 caractères au plus (Hugo, 2026-12-17)

Un compte client fait **13 caractères au plus**, `C` compris, et le suffixe d'un
homonyme compte dedans : `CLAFOLIEDOUCE` tient, `CCOMMUNEDEMEGEVE` devient
`CCOMMUNEDEMEG`, son homonyme `CCOMMUNEDEM-2`. Le libellé de l'écriture garde la
raison sociale entière.

**En deux déploiements**, parce que la migration passe avant le nouveau code et
qu'un acheteur ponctuel fige son code pendant l'émission de sa facture
(`manual-invoice-buyers.ts`, `registerOwnCode`) :

1. Le code propose et admet les codes **neufs** à 13, et relit encore les codes
   figés jusqu'à 32.
2. La migration raccourcit les codes trop longs, garde l'ancien dans
   `previous_code`, et pose le CHECK de longueur. Elle suspend le déclencheur
   d'immuabilité le temps du geste, comme
   `20261211190000_le_code_comptable_sans_tiret`.

**Les noms trop longs ont été coupés chez Necoh** (Hugo, 2026-12-17). La migration
doit donc retomber sur ce que le cabinet a déjà : les **13 premiers caractères**.
Un code de 13 caractères ou moins ne bouge jamais. Les longs se coupent ensuite un
par un (`assigned_at`, puis `payer_company_id`).

**Aucun homonyme parmi les clients déjà importés** (Hugo, 2026-12-17). Le contrôle
qui suit reste dans la migration, pour les codes figés depuis.

Un cas ne se décide pas seul : deux clients dont les codes deviennent **identiques**
une fois coupés, ou un homonyme qui perd son `-2`. S'ils sont tous deux déjà
importés, le cabinet les a mêlés dans un même compte. La migration s'arrête
alors en les nommant ; la liste des codes concernés se lit avant de l'écrire, et
leurs codes se fixent avec Necoh.

Le compte « clients divers » prend la même borne, et le registre le compte parmi
les codes pris : un client nommé « Divers » ne doit pas le partager. La
correspondance des codes se renvoie au cabinet s'il l'a déjà reçue.

**Ce lot passe avant le premier export gardé** : un fichier gardé ne se réécrit
pas.

### 6. Les tests

E2e : deux exports de suite, deux simultanés, deux sociétés, une pièce émise
entre la confirmation et le geste, une pièce tardive, l'avoir d'une facture déjà
exportée, une facture libre, annuler puis réexporter, annuler pendant un export,
annuler un transmis, télécharger un annulé, retélécharger à l'identique, la
reprise, l'ancienne route. La migration des codes s'éprouve sur un suffixe, une
collision avec un code court, et des codes figés au même instant.

### 7. Les lots

1. Les codes neufs à 13 caractères.
2. La migration des codes figés, au déploiement suivant.
3. Les tables, les gestes, la reprise, l'ancienne route qui refuse.
4. L'écran : bouton, confirmation, « Fichiers générés ».
5. Au déploiement suivant : retrait de l'ancienne route.

### 8. À trancher par Hugo

- **Le mois en cours part-il aussi ?** Proposé : oui. Un fichier peut alors
  couvrir deux mois : à confirmer avec Necoh.
- **Une pièce qui ne peut pas s'écrire** bloque toutes les autres. Proposé : la
  mettre à l'écart avec un motif, toujours visible à l'écran jusqu'à ce qu'elle
  parte.
