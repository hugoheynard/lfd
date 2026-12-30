# Plan — corriger le scan et la date d'un mandat, sans perdre son numéro

> 📐 **Plan, 2026-12-30, à valider par Hugo.** Rien n'est bâti. Touche
> **l'argent** (l'autorisation de prélever). Il prolonge
> [`restes-du-mandat.md`](restes-du-mandat.md) (§ 3, la preuve) sans toucher à
> l'amendement (§ 4), qui reste différé.
>
> Une première version **rouvrait** le mandat (actif → brouillon). `vitruve`
> l'a contredite : deux bloquants, tous deux nés de l'état intermédiaire (§ 8).
> Celle-ci n'en a pas.

# Partie 1 — En simple

Un mandat a été activé avec le scan d'une **autre société**, à la date de cet
autre papier. Le bon mandat est ensuite revenu signé, avec la **même
référence**. Aujourd'hui, l'application n'offre que « Révoquer », qui perd le
numéro : il faudrait refaire signer le client.

On ajoute un geste, **« Corriger le scan et la date »** : on choisit le bon
fichier, on le relit à l'écran, on tape la date du papier et le motif, on
valide. Tout change d'un coup.

```mermaid
flowchart LR
  A["Mandat actif<br/>mauvais scan, mauvaise date"] -->|"Corriger : scan + date + motif"| B["Le même mandat actif<br/>bon scan, bonne date<br/>même numéro"]
  A -->|"déjà parti à la banque"| R["Refus, qui dit où"]
```

- **Le mandat reste actif** : ni le numéro, ni le RIB, ni les factures ne bougent.
- **Seulement s'il n'est jamais parti à la banque.** Au-delà, elle connaît
  l'ancienne date : on ne la corrige pas dans son dos.
- **Le mauvais scan est détruit** : il porte l'IBAN d'une autre société. Le
  journal garde qui a corrigé, quand, pourquoi, et l'ancienne date.

## Le cas qui l'a demandé

SARL BEAR LODGE (CHALET ORCA), mandat `LFC-228GRM-261012-980DK4`, lu en
production le 2026-12-30 :

- activé le 2026-12-25 et daté du 2026-11-26, la date du mauvais papier ;
- aucune facture, aucun rejet, absent des lots du cycle lu ;
- « à exporter » dans la liste des mandats pour la banque : pas encore parti ;
- 624,51 € dans l'aperçu du prochain lot, clôture le 31/12.

Hugo a confirmé le même jour que le mandat signé et le RIB sont bons. **Il
manque la date**, vide sur le papier : elle se lit sur le certificat DocuSign.

## D'ici là

- **Ne pas préparer d'export de mandats** : le fichier partirait avec la
  mauvaise date.
- **Ne pas constituer le lot du 31/12** avant la correction. La consigne retient
  le lot de **tous** les clients : c'est à Hugo d'arbitrer si la correction
  n'est pas livrée. L'automatisme qui constitue seul un lot est éteint (lu le
  2026-12-30) ; le relire avant la clôture.
- **Si le lot est constitué quand même** : ne pas le télécharger, l'annuler,
  corriger, le refaire. Un fichier téléchargé ferme la correction.
- **La facture du 31/12 peut partir** : elle porte la référence, qui est juste,
  et pas la date de signature.
- Bloquer le prélèvement ne protège pas : le blocage ne vaut que pour les
  commandes à venir
  ([`blocage-du-prelevement.md`](../prelevement/blocage-du-prelevement.md), § 1).

# Partie 2 — Technique

## 1. Le domaine

`PaymentMandate.correctProof({ proof, signedAt, seenRevision }, now)` :

- refusé hors `active` : un brouillon a déjà son dépôt, un révoqué ne change plus ;
- refusé si `signedAt` est à venir, comme `sign` ;
- refusé si la pièce en place n'est plus celle que la personne a **vue**
  (`proofRevision`, comme `sign`) : un écran resté ouvert détruirait sinon le bon
  scan qu'un collègue vient de déposer ;
- remplace la pièce et `acceptedAt` **ensemble** ; tout le reste est inchangé ;
- rend la clé de l'ancienne pièce, **à détruire**. L'exception à « un mandat
  signé garde sa pièce » vit donc dans l'agrégat, pas dans l'appelant.

`attachProof` et `sign` ne changent pas : un actif refuse toujours un dépôt simple.

## 2. « Est-il parti à la banque ? »

Un port neuf que la comptabilité déclare et implémente, `MandateBankUseReader`.
Les lecteurs existants ne suffisent pas : ils ne comptent que les lots et les
exports **vivants**, alors qu'un lot rejeté ou un export abandonné a pu être
envoyé. **Un fichier téléchargé est réputé envoyé.**

| Le mandat est dans…                             | Constitué ou ouvert, jamais téléchargé | Annulé ou abandonné, jamais téléchargé | Téléchargé, déposé, importé ou rejeté |
| ----------------------------------------------- | -------------------------------------- | -------------------------------------- | ------------------------------------- |
| un lot                                          | refus : « annulez le lot »             | permis                                 | refus, **sans sortie**                |
| un export de mandats                            | refus : « abandonnez l'export »        | permis                                 | refus, **sans sortie**                |
| un prélèvement d'essai                          | refus, sans sortie                     | —                                      | refus, sans sortie                    |
| repris d'un autre créancier (`creditor_id` nul) | refus, sans sortie                     | —                                      | refus, sans sortie                    |

- Le message distingue « annulez d'abord » de « trop tard » : sinon l'équipe
  annulerait un lot pour rien.
- **Les fichiers d'avant le 2026-10-24** : la date de téléchargement n'était pas
  enregistrée. Créé avant et sans date = inconnu, donc refus.
- **Assumé** : un lot déclaré « je ne l'ai pas envoyé » refuse aussi, et un lot
  annulé que quelqu'un télécharge ensuite ferme la correction. Trop strict vaut
  mieux que faux.
- L'aperçu du lot sort un fichier `APERCU-` sans laisser de trace : il n'est pas
  compté.

`AccountingModule` doit **exporter** ce port, sinon l'API ne démarre pas. La
flèche `payments → accounting` existe déjà ; l'inverse fermerait un cycle.

## 3. L'écriture

`CorrectMandateProofCommand`, une fois par intention, mandat désigné par son
identifiant, société vérifiée (le mur).

1. Refuser avant de ranger : état, usage, date, fichier (`ScannedDocument`).
2. Ranger le nouveau scan, scellé, sous une clé neuve.
3. Dans une transaction : usage relu, écriture de la pièce **et** de la date,
   conditionnée à « encore actif, et portant l'ancienne pièce », et fait au
   journal. Un refus retire le fichier neuf (`discardUnrecordedProof`).
4. Dans la même transaction, demander la destruction de l'ancien scan.

**Aucune migration.**

### La course avec un lot

Un lot constitué au même instant figerait l'ancienne date. La relecture du dépôt
(`depositRecheckProblems`) compare aujourd'hui l'état et l'IBAN ; elle comparera
aussi **la date de signature** (au jour de Paris ; `MandateNow` gagne le champ), et refusera : « la date de signature du mandat a
changé depuis la constitution ». Le lot constitué s'annule et se refait. Il reste
l'intervalle entre cette relecture et la validation du dépôt : assumé, il
donnerait ce que l'on a aujourd'hui, un fichier à l'ancienne date. Même
intervalle, assumé aussi, pour un prélèvement d'essai généré au même instant.

### Détruire l'ancien scan

`purgeProof` ne lève pas et n'est pas repris : un échec laisserait l'IBAN d'un
tiers dans le stockage, et plus rien en base ne désignerait l'objet. Ici, la
destruction passe donc par la **boîte d'envoi durable**, écrite dans la
transaction du geste : un message technique porte la clé de stockage, un abonné
durable supprime l'objet, puis écrit `payment_mandate.proof_purged`.

La boîte abandonne après dix essais (`MAX_DELIVERY_ATTEMPTS`) : le message reste
alors dans les messages abandonnés (`/admin/outbox/dead-letters`), avec la clé
pour finir à la main. Le journal, lui, ne porte jamais la clé.

## 4. Route, droit, journal

- `PUT /admin/companies/:companyId/mandate/:mandateId/proof-correction`,
  multipart `file`, `signedAt`, `reason` (borné), `proofRevision` ; 204 ; sous `b2b_payments:write`, le
  droit qui active et révoque déjà.
- Fait `payment_mandate.proof_corrected` : `reason`, `signedAt`,
  `previousSignedAt`, `fileName`. Ni IBAN, ni clé, ni l'ancien nom de fichier :
  il peut nommer la société tierce.
- `payment_mandate.proof_purged` gagne la cause `proof_corrected` : le type du
  domaine, le contrat et les phrases du back-office.
- Refus 409 : `payments.mandate.not_correctable`, et
  `payments.mandate.already_at_bank`, qui nomme le lot ou l'export et la sortie.

## 5. L'écran

Fiche client › Facturation et paiement › Mandat, sur un mandat actif :
« Corriger le scan… ». Un panneau : le fichier, **affiché avant l'envoi** à côté
de la référence, du nom et de la fin d'IBAN attendus ; la date du papier ; le
motif. C'est la relecture qui a manqué la première fois.

## 6. Les tests

- **Domaine** : chaque état ; date à venir ; seules la pièce et la date changent.
- **Application** : chaque cas du § 2, dont lot rejeté et export abandonné après
  téléchargement ; un refus n'écrit rien et retire le fichier neuf ; une
  seconde correction depuis un écran périmé est refusée ; la destruction est
  reprise après un échec.
- **E2E** : activer sur un mauvais scan → corriger → le lot suivant porte la
  nouvelle `DtOfSgntr` et la même référence ; un lot constitué avant la
  correction refuse son dépôt ; mandat d'une autre société : 404 ; deux envois,
  un seul effet.

## 7. Lots

| Lot | Contenu                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------- |
| L1  | domaine, port d'usage, relecture du dépôt, route, contrats et phrases du journal, e2e ; `restes-du-mandat.md` § 3 |
| L2  | l'écran                                                                                                           |
| L3  | en production, Bear Lodge corrigé par l'équipe **avant** tout export et tout lot                                  |

L1 se déploie avant L2 : l'écran appellerait sinon une route absente.

**Hors plan** : corriger un mandat déjà parti à la banque (à lui demander, avec
l'amendement) ; vérifier automatiquement la référence lue sur un scan.

## 8. Ce que la contradiction a changé

`vitruve`, 2026-12-30, sur la version « rouvrir » : deux bloquants, cinq sérieux.

| Objection                                                                         | Réponse                            |
| --------------------------------------------------------------------------------- | ---------------------------------- |
| rouvert, le client qui réenregistre son RIB révoque le brouillon : numéro perdu   | le mandat reste actif              |
| une facture émise pendant la réouverture part sans moyen de paiement ni référence | le mandat reste actif              |
| cloche muette au second dépôt ; moyen d'encaissement qui bascule                  | plus d'état intermédiaire          |
| réactivation impossible après un dépôt concurrent                                 | rien à réactiver                   |
| « jamais servi » ignore les lots rejetés et les exports abandonnés                | § 2 : un fichier téléchargé compte |
| destruction non garantie, et hors de l'agrégat                                    | § 1 et § 3                         |

Seconde lecture, le même jour, sur cette version : deux bloquants (destruction
sans support, bon scan détruit depuis un écran périmé) et trois sérieux
(fichiers anciens, automatisme, sorties fausses après téléchargement). Tous
repris ci-dessus. Elle a confirmé que la facture ne porte pas la date de
signature, et qu'un export préparé se recalcule au téléchargement.

## 9. À décider par Hugo

1. **Détruire le mauvais scan** (proposé), ou le garder ? La règle du 2026-09-15
   garde la pièce d'un mandat signé ; celle-ci appartient à un tiers et ne prouve
   aucun accord de ce client. La destruction est définitive.
2. **Le droit** : `b2b_payments:write` (proposé), ou un droit à part ?
