import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSong, shortTitle, capitalise, splitSong, shortArtist, songQuery } from '../docs/js/songtext.js';

const cases = [
  ['Daft Punk - Around the World', 'Radio Nova', 'Daft Punk – Around the World'],
  ['  Daft Punk -  Around the World ', 'Radio Nova', 'Daft Punk – Around the World'],
  ['Radio Nova', 'Radio Nova', null],
  ['NOVA', 'Radio Nova', null],
  ['Nova - le grand mix', 'Radio Nova', null],
  ['Unknown', 'FIP', null],
  ['www.nova.fr', 'Radio Nova', null],
  [' - ', 'FIP', null],
  ['Jingle Nova', 'Radio Nova', null],
  ['Publicité', "Mouv'", null],
  ['Fela Kuti', 'FIP', 'Fela Kuti'],
  ['Morgonpasset i P3 med David Druid, spelar nu Titiyo - Come Along', 'Sveriges Radio P3', 'Titiyo – Come Along'],
  ['REDBONE – COME AND GET YOUR LOVE', 'Radio Nova', 'Redbone – Come And Get Your Love'],
  ['RACHEL CHINOURIRI - One song away', 'Radio Nova', 'Rachel Chinouriri – One song away'],
  ['ABBA - Dancing Queen', 'P3', 'ABBA – Dancing Queen'],
];
for (const [raw, station, want] of cases) {
  test(`städar "${raw}"`, () => assert.equal(cleanSong(raw, station), want));
}
test('korta titlar', () => {
  assert.equal(shortTitle('Come Along (Radio Edit)'), 'Come Along');
  assert.equal(shortTitle('Heroes – 2017 Remaster'), 'Heroes');
  assert.equal(shortTitle('Song [Explicit]'), 'Song');
  assert.equal(shortTitle('Edit (Radio Edit)'), 'Edit');
  assert.equal(shortTitle('Sending you love (feat. Natasha Watts)'), 'Sending you love (feat. Natasha Watts)');
});
test('versaler och delning', () => {
  assert.equal(capitalise('AC/DC'), 'AC/DC');
  assert.deepEqual(splitSong('A – B – C'), ['A', 'B – C']);
});
test('P2: långa musikerlistor kortas, vanliga artister lämnas i fred', () => {
  const p2 = 'Maja Långbacka (sång, fiol), Anna Ekborg Hans-Ers: Fiol (viola D’amore, kör) Mårten Hillbom (slagverk), '
    + 'Albin Broberg (12-strängad gitarr, cittern, kör), Oskar Reuter (gitarr, munspel, elgitarr, ny...';
  assert.equal(shortArtist(p2), 'Maja Långbacka m.fl.');
  assert.equal(songQuery({ text: p2 + ' – Ritch Ratch' }), 'Maja Långbacka Ritch Ratch');
  const four = 'Eeva-Liisa Saarinen, Jorma Hynninen, Kyösti Haatanen, Tammerfors Stadsorkester';
  assert.equal(shortArtist(four), four);
  assert.equal(songQuery({ text: four + ' – Kullervo' }), 'Eeva-Liisa Saarinen Kullervo');
  for (const a of ['Earth, Wind & Fire', 'Crosby, Stills, Nash & Young', 'Beyoncé (feat. Jay-Z)', 'Tyler, the Creator', '']) assert.equal(shortArtist(a), a);
  assert.equal(songQuery({ text: 'Fela Kuti' }), 'Fela Kuti');
});
