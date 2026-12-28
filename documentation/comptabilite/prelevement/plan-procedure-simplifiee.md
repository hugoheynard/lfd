# Plan — la procédure de prélèvement simplifiée

📐 Plan du 2026-12-15 ; S1 en production, S2 et S3 sur `dev`. Demandé par Hugo le même
jour. Ce qui est bâti se lit dans [`procedure-simplifiee.md`](procedure-simplifiee.md).

## Partie 1 — l'explication simple

**Ce qu'on garde.** La procédure en cinq onglets reste entière : elle servira si
la banque durcit ses règles. Dans les faits, CENET (Caisse d'Épargne) accepte le
fichier de prélèvement seul.

**Ce qu'on ajoute.** Un réglage par société : procédure **complète** (le défaut)
ou **simplifiée**. Simplifiée, un cycle tient sur **une page** :

```mermaid
flowchart LR
  B["Le bilan du cycle<br/>facturé, prélevé,<br/>pas encaissable"] --> F["Les factures<br/>à problème d'abord"]
  F --> E["Émettre<br/>factures, e-mails,<br/>fichier, avis"]
  E --> Z["Télécharger le dossier<br/>= envoyé à la banque"]
  Z --> R["Déposer le retour<br/>pain.002"]
  R --> B
```

**Le bilan** répond à une question : sur ce que j'ai facturé, combien rentre, et
pourquoi pas le reste ? Chaque facture est dans **une seule** case.

| Case                                         | Ce qu'elle contient                                       |
| -------------------------------------------- | --------------------------------------------------------- |
| Au prélèvement                               | dans le fichier, ou qui y entrera                         |
| Par virement                                 | reçu, à recevoir, en retard                               |
| **Pas encaissable**                          | par raison : mandat manquant, mandat ponctuel déjà servi… |
| **Rejeté**                                   | revenu de la banque, pas encore réglé                     |
| **À vérifier**                               | un cas que l'outil ne sait pas ranger, en rouge           |
| Réglé autrement, perdu, annulé, rien à payer | chacun sa ligne, affichée s'il y en a                     |

**Avant d'émettre**, la page montre une **prévision** du même tableau : c'est là
qu'on voit un mandat manquant, tant qu'on peut le faire signer. Les factures
retenues s'affichent à côté, hors du total.

**Le dossier du cycle** (un zip) :

```
PRL-270101-M/
  prelevement-B2B.xml          (et -CORE s'il y en a)
  comptabilite/VE3-PRL-270101-M.csv
  factures/
    Chalet Arolle - FA-LFD-2026-000123.pdf
  MANQUANTS.txt                (seulement s'il manque une pièce)
```

**Une pièce manquante ne bloque jamais le fichier de la banque** : elle est
nommée dans `MANQUANTS.txt`, et le dossier se retélécharge.

## Partie 2 — la technique

### 2.1 Le réglage

`entity_collection_settings.procedure_mode`, texte, `'complete'` par défaut,
`CHECK` sur `complete | simplified`. Migration additive. Il se règle en
tête de la page Procédure de prélèvement, sous
`b2b_accounting:write`, et s'inscrit au journal.

Il **ne change que l'affichage et les gestes proposés** : mêmes lots, mêmes
factures, mêmes retours. Les états des onglets Comptes et Mandats restent
calculés ; ils ne verrouillent déjà pas le fichier (`fileStatus` ne les lit pas,
`collection-procedure.ts`, vérifié le 2026-12-15). Basculer ne perd rien.

Un seul effet côté serveur (§ 2.4) : en simplifié, le fichier d'un lot pas encore
envoyé ne sort plus par l'ancienne route. Une société sans ligne de réglages se lit
« complète ». **On ne bascule pas** tant qu'un lot téléchargé et pas envoyé attend :
le refus le nomme.

### 2.2 La prévision, puis le bilan

Deux lectures pures, au serveur, pour (entité, clôture).

- **Avant l'émission, la prévision** : les factures à venir (`closureInvoiceRows`)
  et le verdict de prélèvement de leurs bons (`readAssembly`, sans verrou).
  L'aperçu d'aujourd'hui ne convient pas : il lit le cycle qui court.
- **Après, le bilan** : les factures (380) émises à cette clôture, TTC figé.
- **Une table ordonnée, première règle gagnante**, sur le modèle de `settlementOf`
  (`invoice-settlement.ts`). Elle lit l'état des bons, le moyen figé **et le
  verdict du jour** : l'état seul ment. Trois cas le prouvent, un test chacun :
  - un payeur passé au virement sans mandat, sorti du prélèvement sans trace :
    → par virement ;
  - un mandat chez une autre société : → pas encaissable ici ;
  - un bon sur deux réglé autrement, la facture ne sera jamais prélevée :
    → à vérifier.
- **Les avoirs** s'affichent à part, sans réduire les cases.
- **Le fichier et le bilan n'ont pas le même total**, et la page le dit :
  « 11 300 € dans le fichier : 10 900 € de ce cycle, 400 € repris d'avant. »
- Un bilan passé peut grossir : le devis d'un organisme public facturé plus tard
  s'inscrit sur sa clôture d'origine.

⚠️ « Σ des cases = total » ne suffit pas comme test : une case fausse garde une
somme juste.

### 2.3 « Émettre »

Trois commandes qui existent, enchaînées par l'écran : les factures, leurs
e-mails, le fichier.

- **Le cycle affiché, et lui seul.** Préparer le lot prend aujourd'hui la dernière
  clôture atteinte, quoi que montre l'écran. La commande reçoit donc la clôture
  attendue et **refuse** si ce n'est pas la dernière. Sur un cycle plus ancien, la
  page dit quel cycle reprendra ses factures.
- **Les étapes restantes se lisent, elles ne se supposent pas** : rejouer une étape
  faite rend un refus. L'écran saute ce qui n'a pas d'objet (aucun e-mail retenu,
  tout au virement).
- **Arrêt avant le fichier si des clients sont bloqués** : leur facture, émise
  après, attendrait le cycle suivant. On corrige, ou on confirme sans eux.
- **Le bouton suit ce qui reste à faire**, jamais les réglages automatiques : ils
  ne tentent qu'une fois, et leur échec se répare ici.
- Offert après minuit : avant la clôture, aucun lot ne se prépare.
- **Une confirmation avant** : factures, total, clients prévenus, et ceux que
  l'avis ne peut pas atteindre (ni contact de facturation, ni détenteur du compte).
  ⚠️ Ces derniers ne se disent aujourd'hui qu'une fois le fichier préparé : **à faire**.

### 2.4 Télécharger vaut envoi

Une commande par (entité, clôture), un `POST`, dans une transaction : tous ses lots
(B2B, CORE) verrouillés dans un ordre fixe, téléchargement inscrit et
`markDeposited`. **Tout ou rien**, le refus nomme le lot. Le dossier se lit ensuite
par un `GET`, autant de fois qu'on veut.

🔴 **Les gardes contre le double prélèvement** :

1. **Aucun fichier ne sort d'un lot pas envoyé**, en simplifié : `file.xml` refuse un
   lot `constituted`. Sinon on peut télécharger, envoyer, annuler et refaire ; le
   second fichier porte d'autres identifiants, la banque n'a pas les nôtres pour
   reconnaître le doublon.
2. **Échéance atteinte : le premier téléchargement est refusé.** On refait le
   fichier, avec une nouvelle date. Limite de dépôt passée : un avertissement.
3. **« Je ne l'ai pas envoyé »** demande une attestation : « j'ai vérifié sur CENET,
   aucune remise ». Permis **aussi après l'échéance**, sans quoi un fichier oublié
   resterait « prélevé » pour toujours. Refusé si un retour est enregistré.

En base, le lot passe à l'état final d'aujourd'hui (`rejected_by_bank`) avec une
colonne d'**origine** (`bank` | `never_sent`) et **son propre fait** au journal :
écrire que la banque a rejeté serait faux. Les bons redeviennent à prélever, et
partent avec la dernière clôture.

**« Refaire le fichier »**, sur la page, annule un lot pas envoyé et le prépare de
nouveau : c'est la sortie d'un avis en échec, d'un mandat révoqué ou d'un IBAN
changé. Un avis **en file** s'attend ; un avis **en échec** se dit tout de suite.

**Bâti en S2** (serveur) : `POST admin/accounting/collection/closures/send`,
`closures/redo`, `batches/:id/never-sent`, et `periodClosesAt` sur la préparation.
Deux gardes de plus que prévu : « jamais envoyé » est refusé tant que la remise est
attestée signée, et « refaire » un fichier déjà téléchargé demande d'avoir vérifié sur
CENET. « Refaire » tient dans une transaction : si la préparation refuse, rien n'est
annulé. `file.xml` refuse un lot pas envoyé depuis S3.

« Remise signée » et les contrôles quotidiens des retours ne sont pas demandés en
simplifié, et **rien n'est attesté à la place de quelqu'un**.

### 2.5 Les écritures comptables

`VE3-PRL-….csv` : les écritures des seules factures du cycle, au format de l'export
du mois ([`export-comptable-ve3.md`](../facturation/export-comptable-ve3.md)).

- 🔴 **Un seul des deux s'importe.** L'export du mois contient déjà ces factures,
  plus les cartes, les factures libres et les avoirs.
- À publier : une lecture **par factures** au canal d'`invoicing` (`EntityMonthLedger`
  ne lit qu'un mois), et les codes et activités sortis du handler de l'export.
- Route à part sous `company_finance:read`. Sans ce droit, ou avec un client sans
  code, le CSV manque et `MANQUANTS.txt` dit pourquoi.

**Les codes clients créés tout seuls** (demandé par Hugo le 2026-12-15, contre la
validation à la main du 2026-12-11) : à l'émission, un client sans code reçoit le
code proposé, **sauf cas particulier**, qui reste « à traiter » sur la page. Un cas
particulier : nom déjà pris, même SIREN qu'un autre compte, aucun code possible. Ni
la facture ni le prélèvement n'attendent.

- ⚠️ Un code ne se corrige plus (déclencheur en base). Le réglage naît **éteint**, et
  s'allume après la réponse de Necoh sur la forme d'un compte.
- `assigned_by_staff_id` devient nullable : un code créé à 23h55 n'a pas d'auteur.

### 2.6 Le zip

- **Les factures, sans les bons** (décidé par Hugo le 2026-12-15). Ce sont des PDF
  déjà rangés et vérifiés : rien à rendre au moment du téléchargement.
- L'archive d'aujourd'hui refuse tout pour un PDF altéré. Ici, une pièce absente
  est nommée, et une pièce **altérée** le dit avec ce mot.
- Sous `b2b_accounting:write` : il porte des IBAN.

### 2.7 L'envoi par e-mail

Demandé par Hugo le 2026-12-15, sur le modèle du dossier du fournil
(`production_dossier_recipient`, `production_dossier_dispatch`) : des destinataires
de l'équipe ou externes, réglés par société, et une trace par envoi.

- **Chacun reçoit ce qu'on lui coche** : écritures, factures.
- 🔴 **Jamais le fichier de prélèvement**, ni de case pour le cocher : il porte les
  IBAN de tous les clients. L'équipe reçoit le lien de la page.
- Automatique ou manuel, **manuel par défaut**, comme tout e-mail de la finance.
- Un cycle refait dit, dans l'e-mail, qu'il remplace le précédent.

### 2.8 Les lots

| Lot | Ce qu'il livre                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------- |
| S1  | ✅ la prévision et le bilan, dans la page d'aujourd'hui ([§ 16](plan-page-procedure-de-prelevement.md)) |
| S2  | ✅ la clôture attendue, télécharger vaut envoi, « pas envoyé », « refaire » (serveur, aucun écran)      |
| S3  | ✅ le réglage et la page simplifiée, avec le retour de la banque (2026-12-28)                           |
| S4  | le zip : fichier, factures, écritures                                                                   |
| S5  | les codes clients créés tout seuls, éteints                                                             |
| S6  | l'envoi par e-mail                                                                                      |

Le réglage n'est proposé qu'en S3 : avant, la page simplifiée n'aurait pas ses gardes.

### 2.9 Questions pour Hugo

1. **Quel fichier le cabinet importe-t-il ?** Proposé : celui du mois ; celui du
   cycle sert à contrôler.
2. **Un client injoignable bloque l'envoi de tout le fichier**, comme aujourd'hui.
   Proposé : le garder, et le dire avant d'émettre.

### 2.10 La contradiction de `vitruve` (2026-12-15)

Cinq objections bloquantes et six sérieuses, toutes retenues ci-dessus : le fichier
oublié sans sortie, le double prélèvement par l'ancienne route, « Émettre » sur le
mauvais cycle, le bilan vide avant l'émission, les cases fausses à somme juste.
**Non vérifié** : si CENET reconnaît un doublon par un autre critère que nos
identifiants.
