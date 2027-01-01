import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../src/app/', import.meta.url));

/** « Vous » reste juste quand on s'adresse à une tablée entière. */
const TO_A_PARTY = ['n’a pas pu vous réunir', 'Vous êtes une tablée de'];
/** Un « rendez-vous » n'est pas un vouvoiement. */
const FORMAL = /(?<!\p{L}|rendez-)(?:vous|votre|vos|vôtres?)(?!\p{L})/iu;

/** Le site tutoie (décidé par Hugo le 2027-01-01) : aucune phrase ne mélange les deux. */
test('le site ne vouvoie personne, sauf une tablée', () => {
  const files = readdirSync(APP, { recursive: true }).filter(
    (file) => /\.(?:ts|html)$/u.test(file) && !/\.(?:spec|fixture)\.ts$/u.test(file),
  );
  assert.ok(files.length > 30, `seulement ${files.length} fichiers lus`);
  const formal = files.flatMap((file) =>
    readFileSync(APP + file, 'utf8')
      .split('\n')
      .filter((line) => FORMAL.test(line) && !TO_A_PARTY.some((kept) => line.includes(kept)))
      .map((line) => `${file} : ${line.trim()}`),
  );
  assert.deepEqual(formal, []);
});
