-- L'acheteur tire lui-même le secret de sa sélection, et le renvoie si la
-- réponse s'est perdue (documentation/folie-event/plan-front.md, § 9 quater).
-- Un secret n'ouvre qu'une sélection : sans cette unicité, un secret déjà payé
-- en ouvrirait une seconde.
CREATE UNIQUE INDEX "selection_secret_hash_key" ON "folie_event"."selection" ("secret_hash");
