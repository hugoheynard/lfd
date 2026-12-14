# Plan — les services : des tranches nommées (« Matin », « Après-midi »)

> 📐 **Doc-first**, écrit le 2026-12-14. Rien n'est bâti.
> Demande de la production, relayée par Hugo le 2026-12-14 : « tableau de prod
> des heures : on enlève les heures et on met matin / aprem ». Hugo : « c'est un
> nouveau mode à écrire, il faut lui trouver un nom, même si au final ça
> ressemble à un gabarit de tranche arbitraire ».

## 1. En simple

Aujourd'hui, le prévisionnel range les besoins du jour en **tranches** : soit
les heures des besoins eux-mêmes (calculées), soit des heures réglées une fois
(fixes : 05:00, 07:00, 12:00). L'atelier lit des heures.

Le troisième mode donne un **nom** à chaque tranche : « Matin », « Après-midi ».
On l'appelle **services** (nom proposé, à confirmer par Hugo) — le service du
matin, celui de l'après-midi, comme on le dit au comptoir. Un service a un
nom et une **heure de début**. L'atelier ne lit plus que les noms.

```mermaid
flowchart LR
  B["Besoins du jour<br/>prêt avant 08:30, 11:00, 15:00"] --> R{"Mode des tranches"}
  R -->|calculées| H1["08:30 · 11:00 · 15:00"]
  R -->|fixes| H2["07:00 · 12:00"]
  R -->|services| S["Matin · Après-midi"]
```

L'heure ne disparaît pas : elle reste ce qui range un besoin et ce qui dit
qu'un service est en retard. Elle disparaît **de l'écran**.

## 2. Ce qui existe (lu le 2026-12-14)

- **Deux modes**, `fixed` et `computed` (`TRANCHE_MODES`,
  `apps/lfd-api/src/production/day/domain/entities/production-tranche-settings.ts:10`),
  agrégat `ProductionTrancheSettings`, une ligne `house` dans
  `production_tranche_settings`, `PUT admin/production/settings/tranches`, carte
  « Tranches de production » (Réglages › Production). Sans ligne : `computed`
  (`defaults()`, `:45`).
- **Le rangement** est une fonction pure du fournil, `rangeInTranches`
  (`production/day/domain/services/production-tranches.ts:53`) : en fixe, un
  besoin va dans la dernière heure fixe au plus tard à son heure (arrondi vers
  plus tôt) ; avant la première, `before_first` ; sans échéance, `undated`.
- **L'heure d'un besoin** vient du commerce (`DueThresholdsReader`,
  `deadline-thresholds.ts`) : créneau moins marge, départ du transfert,
  échéance du réassort.
- **Ce qui lit une heure de tranche** (`before: HH:mm`) : la grille du
  prévisionnel (`previsionnel/day-tranche-matrix.ts`, une colonne par heure
  présente), la fiche d'atelier et son état « en retard »
  (`fiche-atelier/rules/workshop-deadlines.ts`, `slotState`), le dossier du
  jour (`dossier-deadlines-reading.service.ts`), le passage automatique des
  niveaux de suivi (`run-always-green-line.handler.ts`, toutes les 5 min, palier
  plus marge). Les contrats `ProductionDueThresholdsView` et
  `ProductionWorksheetView` portent `before: string | null`.
- ⚠️ `le-previsionnel.md` dit « fixes (défaut) » dans son tableau des modes,
  alors que le code et la même doc plus bas disent « ligne absente =
  calculé ». Le code fait foi ; la phrase se corrige avec le lot S1.

## 3. Décisions proposées

| #   | Question                 | Proposition                                                                                                                                                                                                                  |
| --- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | Le nom du mode           | **Services** (valeur écrite `services`). Alternatives : « moments », « vagues ». À trancher par Hugo.                                                                                                                        |
| N2  | Ce qu'est un service     | Un nom (1 à 30 caractères) et une heure de début `HH:mm`. Au plus 8, comme les heures fixes. Noms uniques, heures uniques.                                                                                                   |
| N3  | Le rangement             | **Celui du mode fixe**, sur les heures de début : un besoin va dans le dernier service qui commence au plus tard à son heure. Aucune règle neuve, `rangeInTranches` ne change pas — le mode `services` lui passe ses heures. |
| N4  | Ce que montre l'écran    | Le nom partout où l'heure de tranche s'affichait (en-têtes de la grille, paliers de la fiche, dossier du jour). L'heure du besoin le plus pressé reste lisible au survol, pas dans la colonne.                               |
| N5  | Le retard                | Inchangé : il se lit sur l'heure (celle du besoin, pas celle du service). Un service ne devient jamais « en retard » à son heure de début.                                                                                   |
| N6  | Garder les heures fixes  | Oui, comme le mode calculé garde aujourd'hui les heures fixes : passer d'un mode à l'autre ne perd rien de ce qui a été saisi.                                                                                               |
| N7  | Les mêmes tous les jours | Oui, comme les heures fixes. Des services par jour de semaine se feraient plus tard, sur le même agrégat.                                                                                                                    |

## 4. Les lots

### S1 — le réglage (backend production)

- `production_tranche_settings` : colonne `named_tranches JSONB NULL`
  (`[{ "label": "Matin", "startsAt": "05:00" }, …]`). Migration **additive** ;
  le CHECK `production_tranche_settings_mode` (`"mode" IN ('fixed',
'computed')`) se remplace par un CHECK qui ajoute `services` — un
  élargissement : aucune ligne existante ne peut le violer.
- `ProductionTrancheSettings` : `TRANCHE_MODES` gagne `services` ;
  `set(mode, fixed, named)` refuse un service sans nom, un nom ou une heure
  en double, plus de 8, le mode services sans aucun service. Fait de journal
  existant élargi (il porte l'avant/après).
- La lecture `GetProductionDueThresholdsHandler` passe à `rangeInTranches`
  les heures de début des services, et sert à côté `trancheLabels`
  (`{ "05:00": "Matin", … }`) : un champ ajouté, le contrat ne casse pas.
- Tests : agrégat (refus, tri par heure), handler (rangement identique au mode
  fixe sur les mêmes heures).

### S2 — les écrans

- Carte « Tranches de production » : un choix à trois, Calculées / Fixes /
  Services ; en Services, une liste de lignes nom + heure.
- Grille du prévisionnel, fiche d'atelier, dossier du jour : l'en-tête lit
  `trancheLabels[before] ?? before`. `before_first` dit « avant Matin ».
- Pas de changement aux niveaux de suivi ni au colisage : ils lisent les
  heures, qui restent.

## 5. Ce qui n'est pas vérifié

- Le détail de `day-tranches-section.ts` et `day-tranche-wall.ts`.
- L'impression du dossier du jour (PDF) : supposée lire le même contrat.
