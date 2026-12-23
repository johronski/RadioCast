import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setPatterns, patternFor, songPage, pastPage, sameChannel, rateIfNeeded, fromPattern, at, fill, liveMeta, historyFrom } from '../docs/js/sources.js';
import { addHistory, recent } from '../docs/js/history.js';

const root = new URL('..', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('docs/meta-sources.json', root)));
setPatterns(meta.sources, meta.pastPages);

test('kanalernas listor hittas för rätt strömmar', () => {
  assert.equal(patternFor('https://icecast.radiofrance.fr/fip-midfi.mp3').key, '7');
  assert.equal(patternFor('https://icecast.radiofrance.fr/mouv-midfi.mp3').key, '6');
  assert.equal(patternFor('https://live1.sr.se/p3-aac-320').key, '164');
  assert.equal(patternFor('https://sverigesradio.se/topsy/direkt/srapi/164.mp3').key, '164');
  assert.equal(patternFor('https://novazz.ice.infomaniak.ch/novazz-128.mp3').p.id, 'nova');
  assert.equal(patternFor('https://streams.scenesat.com/main/hq.mp3'), null);
});
test('Sveriges Radio: alla kanaler via kortkoden (karta från tools/build-sources.mjs)', () => {
  assert.equal(patternFor('https://live1.sr.se/p2-aac-320').key, '2562'); // P2 Klassiskt
  assert.equal(patternFor('https://edge1.sr.se/p2-flac').key, '2562');
  assert.equal(patternFor('https://live1.sr.se/p2sm-aac-320').key, '163'); // P2 Språk och musik
  assert.equal(patternFor('https://edge1.sr.se/p4sth-aac-320').key, '701');
  assert.equal(patternFor('https://live1.sr.se/p4uppl-mp3-96').key, '218');
  assert.equal(patternFor('https://ljud1-cdn.sr.se/lc/p4malm.m3u8').key, '207');
  assert.equal(patternFor('https://live1.sr.se/dingata-aac-320').key, '2576');
  assert.equal(patternFor('https://live1.sr.se/okand-aac-320'), null);
  assert.equal(patternFor('https://www.sverigesradio.se/topsy/direkt/srapi/212.mp3').key, '212');
});
test('SR-generatorn: delad kortkod går till kanalen utan annan kod', async () => {
  const { decide, codeOf, rewrite } = await import('../tools/build-sources.mjs');
  assert.deepEqual(decide(new Map([[163, ['p2', 'p2sm']], [2562, ['p2']], [132, ['p1']]])), { p2: 2562, p2sm: 163, p1: 132 });
  assert.equal(codeOf('https://live1.sr.se/p4sth-aac-320'), 'p4sth');
  assert.equal(codeOf('https://sverigesradio.se/topsy/direkt/srapi/132.mp3'), null);
  const text = readFileSync(new URL('docs/meta-sources.json', root), 'utf8');
  assert.equal(rewrite(text, meta.sources.find((s) => s.id === 'sverigesradio-kanal').map), text); // samma karta = samma fil
});
test('Nova: länk till kanalens egen låtsida, bara för de två kanalerna', () => {
  assert.equal(songPage('https://novazz.ice.infomaniak.ch/novazz-128.mp3'), 'https://www.nova.fr/cetait-quoi-ce-titre?radio=nova');
  assert.equal(songPage('https://nova-nouvo.ice.infomaniak.ch/nova-nouvo-128.mp3'), 'https://www.nova.fr/cetait-quoi-ce-titre?radio=nouvo-nova');
  assert.equal(songPage('https://nova-soul.ice.infomaniak.ch/nova-soul-128.mp3'), null);
  assert.equal(songPage('https://live1.sr.se/p3-aac-320'), null);
});
test('Nova: listan hämtas via reläet, och rätt kanal väljs', async (t) => {
  const asked = [];
  const list = [['novazz', 'AMY WINEHOUSE', 'YOU KNOW I\'M NOT GOOD'], ['nova-nouvo', 'Makala', 'Tinta Negra']].map(([k, artist, title]) => (
    { radio: { stream_url: `https://${k}.ice.infomaniak.ch/${k}-128.mp3` }, currentTrack: { artist, title, image: 'https://medias.nova.fr/x.jpg' } }));
  t.mock.method(globalThis, 'fetch', async (u) => { asked.push(u); return { ok: true, json: async () => list }; });
  const song = await fromPattern('https://nova-nouvo.ice.infomaniak.ch/nova-nouvo-128.mp3', 'Nouvo Nova');
  assert.equal(song.text, 'Makala – Tinta Negra');
  assert.deepEqual(asked, ['https://api.allorigins.win/raw?url=https%3A%2F%2Fwww.nova.fr%2Fradios-data%2Fwww.nova.fr%2Fall.json']);
});
test('Radio Paradise: länk till tidigare låtar, men låten läses fortfarande ur strömmen', () => {
  const p = pastPage('https://stream.radioparadise.com/aac-320');
  assert.equal(p.name, 'Radio Paradise');
  assert.equal(p.url, 'https://radioparadise.com/music/what-is-playing'); // its /list page is black on phones
  assert.equal(patternFor('https://stream.radioparadise.com/aac-320'), null); // no list of its own: ICY is used
  assert.equal(pastPage('https://icecast.radiofrance.fr/fip-midfi.mp3'), null);
});
test('bithastigheten visas bara när den skiljer två strömmar av samma kanal', () => {
  const p3 = { name: 'SR P3', url: 'https://live1.sr.se/p3-aac-320', cc: 'SE', br: 320 };
  const p3low = { name: 'Sveriges Radio P3', url: 'https://live1.sr.se/p3-mp3-96', cc: 'SE', br: 96 };
  const p1 = { name: 'SR P1', url: 'https://live1.sr.se/p1-aac-320', cc: 'SE', br: 320 };
  const x = { name: 'Radio X', url: 'https://x.se/a', cc: 'SE', br: 128 };
  assert.equal(rateIfNeeded(p3, [p3, p1, x]), '');
  assert.equal(rateIfNeeded(p3, [p3, p3low, p1]), '320 kbps');
  assert.equal(rateIfNeeded(p3low, [p3, p3low, p1]), '96 kbps');
  assert.equal(rateIfNeeded(p1, [p3, p3low, p1]), '');
  assert.equal(rateIfNeeded(x, [x, { ...x, url: 'https://x.se/b' }]), ''); // same rate: tells nothing apart
  assert.equal(rateIfNeeded({ ...x, br: 0 }, [x, { ...x, url: 'https://x.se/b', br: 0 }]), '');
  assert.equal(sameChannel(x, { ...x, url: 'https://x.no/b', cc: 'NO' }), false);
});
test('sökvägar och mallar', () => {
  const j = { playlist: { song: { artist: 'Titiyo', title: 'Come Along' } }, list: [{ n: 'a' }, { n: 'b' }] };
  assert.equal(at(j, 'list[1].n'), 'b');
  assert.equal(fill('{playlist.song.artist} – {playlist.song.title}', j), 'Titiyo – Come Along');
  assert.equal(fill('{playlist.song.artist} – {saknas}', j), 'Titiyo');
  assert.equal(fill('{x} – {y}', j), null);
});
test('Radio France: nuvarande låt och tidigare låtar', () => {
  const now = 1000000;
  const json = { steps: {
    a: { embedType: 'song', start: now - 400, end: now - 200, title: 'Gammal', authors: 'Artist A', visual: 'https://x/a.jpg' },
    b: { embedType: 'song', start: now - 100, end: now + 100, title: 'Nu', performers: '', authors: 'Artist B' },
    c: { embedType: 'expression', start: now - 1000, end: now + 1000, title: 'Programmet' },
    d: { embedType: 'song', start: now + 200, end: now + 400, title: 'Sen', authors: 'C' },
  } };
  const r = liveMeta(json, 'u', 'FIP', now);
  assert.equal(r.text, 'Artist B – Nu');
  assert.deepEqual(r.past.map((p) => p.text), ['Artist A – Gammal']);
  assert.equal(r.past[0].at, (now - 400) * 1000);
  assert.equal(liveMeta({ steps: { c: json.steps.c } }, 'u', 'FIP', now).text, null);
});
test('Sveriges Radio: bara låtar som redan börjat räknas', () => {
  const h = meta.sources.find((s) => s.id === 'sverigesradio-kanal').history;
  const now = 1792638500000;
  const json = { song: [
    { artist: 'Raye', title: 'Joy.', starttimeutc: '/Date(1792638457000)/' },
    { artist: 'Planerad', title: 'Senare', starttimeutc: '/Date(1792639999000)/' },
  ] };
  const out = historyFrom(json, h, 'u', 'P3', now);
  assert.deepEqual(out.map((s) => s.text), ['Raye – Joy.']);
});
test('historik: dubbletter slås ihop och nyast hamnar först', () => {
  const list = [];
  assert.equal(addHistory({ text: 'A – 1', url: 'u', at: 1000 }, list, false), true);
  assert.equal(addHistory({ text: 'A – 2', url: 'u', at: 5000 }, list, false), true);
  assert.equal(addHistory({ text: 'A – 1', url: 'u', at: 2000, cover: 'c' }, list, false), false);
  assert.deepEqual(list.map((s) => s.text), ['A – 2', 'A – 1']);
  assert.equal(list[1].cover, 'c');
  assert.deepEqual(recent('u', 'A – 2', list).map((s) => s.text), ['A – 1']);
});
test('låtkällorna är samma för webbappen och Android-appen', () => {
  const docs = readFileSync(new URL('docs/meta-sources.json', root), 'utf8');
  assert.equal(readFileSync(new URL('meta-sources.json', root), 'utf8'), docs);
  assert.equal(readFileSync(new URL('app/src/main/assets/meta-sources.json', root), 'utf8'), docs);
});

test('Radio France player feed (Mouv\' during "La Playlist")', async () => {
  const { playerMeta } = await import('../docs/js/sources.js');
  const json = {
    prev: [{ firstLine: "Mouv'", secondLine: 'Le direct', startTime: null }],
    now: { firstLine: "Mouv'", secondLine: "Itw - HEUSS L'ENFOIRE", secondLineSongUuid: 'x', startTime: 1000, endTime: 1100 },
    next: [],
  };
  assert.equal(playerMeta(json, 'u', "Mouv'", 1050).text, "Heuss L'enfoire – Itw");
  assert.equal(playerMeta(json, 'u', "Mouv'", 1200).text, null); // over
  assert.equal(playerMeta({ now: { secondLine: 'Le direct' } }, 'u', "Mouv'", 1050).text, null); // not a song
});
