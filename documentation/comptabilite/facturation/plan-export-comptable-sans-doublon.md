# Plan — l'export comptable sans doublon

> **Plan, 2026-12-17, rien de bâti.** Demandé par Hugo le 2026-12-17 : aucun
> doublon dans l'export comptable ; un seul bouton ; **aucune validation** : une
> fois créé, le fichier va dans un historique d'où on le retélécharge. Un compte
> client ne dépasse pas `C` et 12 caractères. L'état d'aujourd'hui est dans
> [`export-comptable-ve3.md`](export-comptable-ve3.md).
>
> `vitruve` a contredit une première version, qui avait une annulation et un état
> « transmis ». Les deux sont retirés, et avec eux les objections qui les
> visaient. Cette version simplifiée n'a pas été recontredite.

## Partie 1 — en simple

```mermaid
flowchart LR
  B["Export comptable"] --> Q["Les pièces jamais exportées"]
  Q --> F["Un fichier, téléchargé aussitôt"]
  F --> H["L'historique<br/>retélécharger le même"]
  Q -->|"ne peut pas s'écrire"| R["Reste à exporter<br/>avec sa raison"]
  R -->|"une fois corrigée"| Q
```

- **« Export comptable »** dit à côté combien de pièces attendent. Un clic prend
  toutes les factures et tous les avoirs jamais exportés, et télécharge le
  fichier. Pas de mois à choisir, pas de confirmation.
- **« Fichiers générés »** est l'historique : date, auteur, première et dernière
  pièce, nombre, total. Retélécharger rend **le même fichier**, à l'octet près.
- **Rien ne s'annule.** Une pièce exportée ne repart jamais dans un autre fichier.
  Les factures émises ne changent pas, donc le fichier non plus. Une erreur de
  compte se corrige avec le cabinet.
- **Une pièce qui ne peut pas s'écrire** (client sans code, taux sans compte) ne
  bloque pas les autres : elle reste à exporter, nommée à l'écran avec sa raison,
  et part dans le premier export après correction.
- **Rien à exporter** : le bouton est éteint et le dit.

Ce que le système ne peut pas empêcher : que le cabinet importe deux fois le même
fichier. Son numéro unique le rend reconnaissable.

## Partie 2 — la technique

### 1. Le modèle

Deux tables neuves, écrites par `lafoliecoffee/accounting/` :

- **`ledger_export`** : `id`, `reference` unique (`VE3-2026-0001`, une suite pour
  toutes les sociétés, tenue par son propre compteur), `file_name`,
  `legal_entity_id`, `issuing_application`, auteur et instant, nombre, totaux,
  `csv` (le texte
  exact ; nul pour la seule ligne de reprise, § 4).
- **`ledger_export_piece`** : `invoice_id` **clé primaire** (opaque, sans clé
  étrangère : la facture est au bloc `invoicing`), `invoice_number`, `export_id`.

**L'interdit est en base** : `invoice_id` en clé primaire, une pièce n'a qu'un
export, pour toujours. Des déclencheurs refusent `UPDATE` et `DELETE` sur les deux
tables. Le CSV est petit : il s'écrit en base, dans la même transaction que ses
pièces, sans appel réseau.

**Le nom du fichier** (Hugo, 2026-12-17) : le numéro unique, la première pièce, la
dernière, dans l'ordre des rangs —
`VE3-2026-0001_FA-CRZ-2026-000030_FA-CRZ-2026-000041.csv`. Une pièce restée à
exporter peut manquer entre les deux.

### 2. Le geste

`POST admin/accounting/ledger-exports` (`company_finance:write`), avec une clé
d'intention (`runSealed`) : un double clic rend l'export déjà créé. La commande
rend un identifiant et pose un fait au journal. En une transaction : un verrou par
société, pris avant toute lecture ; les pièces jamais exportées ; celles qui
s'écrivent, par les services purs d'aujourd'hui (`ledgerDocuments`,
`ledgerEntries`, `ledgerCsv`) ; l'export et ses pièces. L'écran télécharge
ensuite ; si ce téléchargement échoue, le fichier est déjà dans l'historique.
Aucune pièce écrivable : 409 qui le dit.

Les services d'aujourd'hui refusent tout le lot pour une pièce : il faut les
appeler pièce par pièce, ou trier avant. Une pièce **illisible ou déséquilibrée**
reste, elle, une panne à signaler à l'équipe technique, en plus de rester à
exporter.

`invoicing` publie une lecture neuve à côté d'`EntityMonthLedger` : les
identifiants des pièces d'une société et d'une application, puis les pièces par
identifiants. Le commerce soustrait ce qu'il a exporté. Aucune jointure ne
traverse les deux propriétaires. Le suivi se fait par identifiant, jamais par
date : une pièce tardive ne se perd pas. La lecture des identifiants grossit avec
les années : à borner au bâti.

### 3. Les lectures et l'écran

- `GET ledger-exports/pending` : pour **chaque société**, le nombre de pièces
  prêtes, et celles qui ne peuvent pas partir, avec leur raison.
- `GET ledger-exports` (l'historique) et `GET ledger-exports/:id/file`.
- La barre du récap perd son champ « Mois », qui se lit à tort comme un filtre de
  la liste. Le choix de société ne paraît que s'il y en a plusieurs.
- L'ancienne route `GET ledger-export` refuse **dès que la nouvelle est servie**
  (409 « recharger l'écran ») : un onglet resté ouvert sortirait sinon un mois
  entier, pièces déjà parties comprises. Elle disparaît au déploiement suivant.

### 4. La reprise : ce qui est déjà parti

Le cabinet a importé jusqu'à `FA-CRZ-2026-000029` comprise (Hugo, 2026-12-17). La
migration crée un **export de reprise** (Hugo, 2026-12-17), `VE3-2026-0000`, qui
porte ces pièces : première ligne de l'historique, « Déjà importé par le cabinet,
jusqu'à FA-CRZ-2026-000029 ». Il n'a pas de fichier à télécharger : le
reconstituer donnerait un fichier qui n'est pas celui que le cabinet a reçu, et
qu'on pourrait lui renvoyer. Aucun geste à l'écran. Elle compare la société et le rang, pas la date. Le premier
fichier commence donc à la pièce suivante. Après le déploiement, et **avant le
premier clic**, on vérifie que 29 pièces sont inscrites et que la première en
attente est bien la suivante.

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

E2e : deux exports de suite, deux simultanés, deux sociétés, une pièce tardive,
l'avoir d'une facture déjà exportée, une facture libre, une pièce qui ne peut pas
s'écrire puis qui part après correction, retélécharger à l'identique, la reprise,
l'ancienne route. La migration des codes s'éprouve sur un suffixe, une collision
avec un code court, et des codes figés au même instant.

### 7. Les lots

1. Les codes neufs à 13 caractères.
2. La migration des codes figés, au déploiement suivant.
3. Les tables, la reprise, le geste, l'historique, l'ancienne route qui refuse.
4. L'écran, dans le même déploiement que 3.
5. Au déploiement suivant : retrait de l'ancienne route.

### 8. Reste à confirmer

- **Necoh** : un fichier qui couvre deux mois leur convient-il ? Le mois en cours
  part aussi.
- **Les autres sociétés** : s'il en existe, rien n'est tenu pour déjà transmis, et
  leur premier fichier prend tout.
