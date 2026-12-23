// Opens the web app in a real (headless) Chrome and clicks through it. No network needed.
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://localhost:8765/index.html';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort()); // offline: only the app itself
await p.goto(url);
await p.waitForFunction(() => window.radiocast && document.querySelectorAll('.row').length > 0, null, { timeout: 10000 });
const check = (ok, what) => { if (!ok) { errors.push('Misslyckades: ' + what); } else console.log('ok  ' + what); };
await p.waitForTimeout(900);
check(await p.isHidden('#sheet'), 'ingen ruta i vägen vid första besöket');
check(await p.locator('.row').count() === 6, 'listan visar 6 kanaler');
await p.click('#searchBar');
check(await p.isVisible('#search'), 'sökfönstret öppnas');
check(await p.locator('#genres .gchip').count() === 12, 'genreknapparna finns');
await p.click('#searchBack');
check(await p.isHidden('#listhead'), 'sortering och Klar är dolda utanför redigering');
await p.click('#menuBtn'); await p.waitForTimeout(300);
await p.click('text=Redigera listan'); await p.waitForTimeout(400);
await p.click('#orderOwn');
check(await p.locator('.grip').count() === 6, 'redigeringsläget (från menyn) visar handtag');
await p.click('#editBtn');
check(await p.isHidden('#listhead'), 'Klar avslutar redigeringen');
check(await p.isVisible('#installBtn'), 'knappen för hemskärmen syns');
// Back/forward on the lock screen, headphones and in the car: the next channel in the list's order.
const order = await p.evaluate(() => window.radiocast.listOrder().map((s) => s.name));
const visible = await p.$$eval('.row .name', (n) => n.map((x) => x.textContent));
check(order.join('|') === visible.join('|'), 'kanalordningen följer listan');
await p.evaluate(() => { window.radiocast.stepChannel(1); });
const first = await p.evaluate(() => window.radiocast.nowPlaying && window.radiocast.nowPlaying.name);
await p.evaluate(() => { window.radiocast.stepChannel(1); window.radiocast.stepChannel(-1); });
check(first && (await p.evaluate(() => window.radiocast.nowPlaying.name)) === first, 'nästa/föregående kanal fungerar');
await p.click('.row >> nth=0');
check(await p.isVisible('#np'), 'spelarkortet visas efter tryck på en kanal');
await p.click('#npText');
check(await p.isVisible('#sheet'), 'låtvyn öppnas');
{ const br = await p.evaluate(() => window.radiocast.nowPlaying.br); check(br > 0 && (await p.textContent('#sheetBody .center p.muted')).endsWith(' · ' + br + ' kbps'), 'låtvyn visar bithastigheten'); }
if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/lat.png' });
await p.click('#sheetClose'); await p.waitForTimeout(300);
check(await p.isHidden('#sheet'), 'låtvyn stängs med ✕');
await p.click('#menuBtn');
check((await p.textContent('#sheetBody')).includes('Dela appen med en vän'), 'menyn öppnas');
await p.click('text=Dela appen med en vän'); await p.waitForTimeout(500);
check((await p.textContent('#sheetBody')).includes('Med mina kanaler'), 'dela appen erbjuder med eller utan kanaler');
// The note on a row shows the channel's songs without playing it.
const p5 = await b.newPage({ viewport: { width: 390, height: 844 } });
p5.on('pageerror', (e) => errors.push(e.message));
await p5.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
await p5.goto(url);
await p5.waitForFunction(() => document.querySelectorAll('.row .songs').length > 0, null, { timeout: 10000 });
const peekName = await p5.locator('.row:has(.songs) .name').first().textContent();
await p5.click('.row .songs >> nth=0'); await p5.waitForTimeout(400);
check(await p5.isVisible('#sheet') && (await p5.textContent('#sheetBody')).includes('Spela ' + peekName), 'noten öppnar låtlistan med Spela-knapp');
check(!(await p5.evaluate(() => window.radiocast.nowPlaying)) && await p5.isHidden('#np'), 'låtlistan startar inte kanalen');
await p5.click('#sheetBody button.btn.accent'); await p5.waitForTimeout(400);
check((await p5.evaluate(() => window.radiocast.nowPlaying && window.radiocast.nowPlaying.name)) && await p5.isHidden('#sheet'), 'Spela i låtlistan startar kanalen');
// Restarted while the radio played on a speaker: the app says where it probably plays.
const p2 = await b.newPage();
p2.on('pageerror', (e) => errors.push(e.message));
await p2.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
await p2.addInitScript(() => localStorage.setItem('rc.castingOn',
  JSON.stringify({ device: 'Kök', url: 'https://live1.sr.se/p3-aac-320', at: Date.now() })));
await p2.goto(url);
await p2.waitForTimeout(5500);
check((await p2.textContent('#outText')) === 'Kök', 'efter omstart visar högtalarknappen Kök');
await p2.click('#outBtn'); await p2.waitForTimeout(400);
check((await p2.textContent('#sheetBody')).includes('Använd telefonen'), 'högtalarknappen erbjuder anslut igen eller telefonen');
check((await p2.textContent('#npStatus')).includes('troligen på Kök'), 'efter omstart: "spelar troligen på Kök"');
// A shared "listen" link offers the channel.
const p3 = await b.newPage();
p3.on('pageerror', (e) => errors.push(e.message));
await p3.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
await p3.goto(url + '#lyssna=' + encodeURIComponent('https://icecast.radiofrance.fr/fip-midfi.mp3') + '&namn=FIP');
await p3.waitForTimeout(500);
check((await p3.textContent('#snackText')).includes('FIP'), 'delad kanallänk erbjuder kanalen');
check((await p3.textContent('#outText')) === 'Telefon', 'Telefon är vald från början');
check(await p.isVisible('#volume'), 'dator: volymreglaget finns kvar');
// Phone: no slider (it only stacks on the media volume); a lowered one fades in to full once.
const pc = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p4 = await pc.newPage();
p4.on('pageerror', (e) => errors.push(e.message));
await p4.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
await p4.addInitScript(() => { if (!localStorage.getItem('rc.volumeMoved')) localStorage.setItem('rc.volume', '20'); });
await p4.goto(url);
await p4.waitForFunction(() => window.radiocast && document.querySelectorAll('.row').length > 0, null, { timeout: 10000 });
await p4.waitForTimeout(900);
await p4.click('.row >> nth=0');
await p4.waitForTimeout(300);
check(await p4.isHidden('#volume') && await p4.isVisible('#volHint'), 'telefon: inget reglage, "telefonens knappar" i stället');
check((await p4.textContent('#snackText')).includes('telefonens knappar'), 'telefon: säger en gång att volymen flyttat');
const v0 = await p4.evaluate(() => window.radiocast.audioVolume);
check(v0 < 0.5, 'telefon: börjar på gamla nivån, inte högt direkt (' + v0.toFixed(2) + ')');
await p4.waitForTimeout(8500);
check((await p4.evaluate(() => window.radiocast.audioVolume)) === 1, 'telefon: tonar upp till full nivå');
await p4.reload();
await p4.waitForFunction(() => window.radiocast && document.querySelectorAll('.row').length > 0, null, { timeout: 10000 });
await p4.click('.row >> nth=0'); await p4.waitForTimeout(300);
check(!(await p4.textContent('#snackText')).includes('telefonens knappar'), 'telefon: meddelandet visas bara en gång');
check((await p4.evaluate(() => window.radiocast.audioVolume)) === 1, 'telefon: full nivå direkt nästa gång');
// A channel without a list of its own: the song is read from the stream itself (Radio Paradise).
const p6 = await b.newPage();
p6.on('pageerror', (e) => errors.push(e.message));
await p6.route(/^https?:\/\/(?!localhost)/, (r) => {
  const q = r.request();
  if (!q.url().startsWith('https://stream.radioparadise.com/') || q.resourceType() === 'media') return r.abort();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Icy-MetaData', 'Access-Control-Expose-Headers': 'Icy-MetaInt' };
  if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
  if (!q.headers()['icy-metadata']) return r.fulfill({ status: 404, headers: cors }); // no status page
  const meta = Buffer.alloc(48); meta.write("StreamTitle='The Cure - Pictures of You';");
  return r.fulfill({ status: 200, headers: { ...cors, 'icy-metaint': '1000' }, body: Buffer.concat([Buffer.alloc(1000), Buffer.from([3]), meta]) });
});
await p6.goto(url + '#lyssna=' + encodeURIComponent('https://stream.radioparadise.com/aac-320') + '&namn=Radio%20Paradise');
await p6.waitForTimeout(500);
await p6.click('#snackAction');
await p6.waitForFunction(() => document.querySelector('#npTitle').textContent.includes('Pictures'), null, { timeout: 8000 }).catch(() => {});
check((await p6.textContent('#npTitle')).includes('Pictures of You') && (await p6.textContent('#npArtist')).includes('The Cure'), 'låten läses ur strömmen när kanalen saknar egen lista');
// Once it has told a song, the row gets the note, and the song can be shown without playing the channel.
await p6.evaluate(() => localStorage.setItem('rc.stations', JSON.stringify([{ name: 'Radio Paradise', url: 'https://stream.radioparadise.com/aac-320', cc: 'US' }])));
await p6.goto(url + '?igen'); await p6.waitForTimeout(700);
await p6.click('.row .songs');
await p6.waitForFunction(() => document.querySelector('#sheetBody').textContent.includes('Pictures'), null, { timeout: 8000 }).catch(() => {});
check((await p6.textContent('#sheetBody')).includes('Pictures of You') && (await p6.textContent('#sheetBody')).includes('Spelas just nu på kanalen') && await p6.evaluate(() => document.querySelector('#audio').paused), 'noten visar låten ur strömmen utan att spela kanalen');
check((await p6.getAttribute('#sheetBody .past-link a', 'href', { timeout: 1000 }).catch(() => '') || '').includes('radioparadise.com/'), 'Radio Paradise: länk till tidigare låtar hos kanalen');
check(!(await p6.textContent('#sheetBody')).includes('kbps'), 'okänd bithastighet: låtvyn visar ingen');
// Nova's songs come through a relay; the link to the channel's own page is always there, and only there.
const p7 = await b.newPage();
p7.on('pageerror', (e) => errors.push(e.message));
await p7.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
await p7.goto(url);
await p7.waitForFunction(() => document.querySelectorAll('.row .songs').length > 0, null, { timeout: 10000 });
await p7.click('.row:has-text("Radio Nova") .songs');
await p7.waitForSelector('text=Se låtlistan hos Nova', { timeout: 5000 }).catch(() => {});
check((await p7.getAttribute('#sheetBody a.btn', 'href', { timeout: 1000 }).catch(() => '')) === 'https://www.nova.fr/cetait-quoi-ce-titre?radio=nova', 'Radio Nova utan låt: länk till Novas egen låtsida');
await p7.waitForFunction(() => !document.querySelector('#sheetBody').textContent.includes('Hämtar'), null, { timeout: 5000 }).catch(() => {});
check((await p7.textContent('#sheetBody')).includes('just nu · 128 kbps'), 'låtvyn via noten visar bithastigheten');
await p7.click('#sheetClose'); await p7.waitForTimeout(400);
await p7.click('.row:has-text("FIP") .songs'); await p7.waitForTimeout(600);
check(!(await p7.textContent('#sheetBody')).includes('hos Nova'), 'andra kanaler får ingen Nova-länk');
check(await p7.locator('.past-link').count() === 0, 'andra kanaler får ingen länk till tidigare låtar');
await p7.click('#sheetClose'); await p7.waitForTimeout(400);
await p7.click('#menuBtn'); await p7.waitForTimeout(300);
await p7.click('text=Om RadioCast'); await p7.waitForTimeout(500);
check((await p7.textContent('#sheetBody')).includes('Rensa felsökningslogg') && !(await p7.textContent('#sheetBody')).includes('Testa Nova'), 'Nova-testet är borta ur Om RadioCast');
const p10 = await b.newPage({ viewport: { width: 390, height: 844 } });
p10.on('pageerror', (e) => errors.push(e.message));
await p10.route(/^https?:\/\/(?!localhost)/, (r) => (r.request().url().startsWith('https://api.allorigins.win/raw?url=https%3A%2F%2Fwww.nova.fr')
  ? r.fulfill({ json: [{ radio: { stream_url: 'https://novazz.ice.infomaniak.ch/novazz-128.mp3' }, currentTrack: { artist: 'AMY WINEHOUSE', title: "YOU KNOW I'M NOT GOOD" } }], headers: { 'Access-Control-Allow-Origin': '*' } })
  : r.abort()));
await p10.goto(url);
await p10.waitForFunction(() => document.querySelectorAll('.row .songs').length > 0, null, { timeout: 10000 });
await p10.click('.row:has-text("Radio Nova") .songs');
await p10.waitForSelector('text=Sök i Spotify', { timeout: 5000 }).catch(() => {});
check(/winehouse/i.test(await p10.textContent('#sheetBody')) && await p10.isVisible('text=Se låtlistan hos Nova'), 'Radio Nova via reläet: låten visas och Nova-knappen ligger kvar');
if (process.env.SHOTS) await p10.screenshot({ path: process.env.SHOTS + '/nova.png' });
// The bit rate shows only where it tells two streams of the same channel apart.
check(!(await p.textContent('#stations')).includes('kbps'), 'listan visar ingen bithastighet');
const p8 = await b.newPage({ viewport: { width: 390, height: 844 } });
p8.on('pageerror', (e) => errors.push(e.message));
await p8.route(/^https?:\/\/(?!localhost)/, (r) => (r.request().url().includes('/json/stations/byurl') && r.request().url().includes('kand')
  ? r.fulfill({ json: [{ name: 'Känd kanal', url: 'https://kand.example.se/live', countrycode: 'SE', bitrate: 128 }], headers: { 'Access-Control-Allow-Origin': '*' } })
  : r.abort()));
await p8.addInitScript(() => { if (!localStorage.getItem('rc.stations')) localStorage.setItem('rc.stations', JSON.stringify([
  { name: 'SR P3', url: 'https://live1.sr.se/p3-aac-320', cc: 'SE', br: 320 }, { name: 'Sveriges Radio P3', url: 'https://live1.sr.se/p3-mp3-96', cc: 'SE', br: 96 },
  { name: 'SR P1', url: 'https://live1.sr.se/p1-aac-320', cc: 'SE', br: 320 }])); });
await p8.goto(url);
await p8.waitForFunction(() => document.querySelectorAll('.row .songs').length > 0, null, { timeout: 10000 });
const subs = await p8.$$eval('.row', (n) => n.map((x) => x.querySelector('.name').textContent + ':' + x.querySelector('.sub').textContent));
check(subs.sort().join('|') === 'SR P1:|SR P3:320 kbps|Sveriges Radio P3:96 kbps', 'bithastigheten syns bara på två strömmar av samma kanal (' + subs.join('|') + ')');
// A stream address pasted in the search box gives one result to try or add, with a name to change.
await p8.click('#searchBar');
await p8.fill('#query', 'https://stream.exempel.se/live.mp3');
await p8.waitForSelector('.res .field', { timeout: 5000 }).catch(() => {});
check(await p8.locator('.res').count() === 1 && await p8.isVisible('.res >> text=Provlyssna') && (await p8.inputValue('.res .field')) === 'exempel.se', 'strömlänk i sökrutan ger en träff att provlyssna');
await p8.fill('.res .field', 'Min kanal');
await p8.click('.res >> text=Lägg till');
check(await p8.evaluate(() => window.radiocast.stations.some((s) => s.name === 'Min kanal' && s.url === 'https://stream.exempel.se/live.mp3' && s.cc === 'SE')), 'strömlänken läggs till med eget namn');
await p8.fill('#query', 'https://kand.example.se/live');
await p8.waitForFunction(() => document.querySelector('.res .name') && document.querySelector('.res .name').textContent === 'Känd kanal', null, { timeout: 5000 }).catch(() => {});
check((await p8.textContent('.res .name')) === 'Känd kanal', 'känd strömlänk får namnet från katalogen');
await p8.fill('#query', 'https://stream.exempel.se/live.mp3'); await p8.waitForTimeout(700);
check((await p8.textContent('#info')).includes('finns redan'), 'länk som redan finns i listan känns igen');
if (process.env.SHOTS) await p8.screenshot({ path: process.env.SHOTS + '/sok.png' });
// A new version clears its own old offline copies, not those of other apps on the same address.
const c9 = await b.newContext();
const p9 = await c9.newPage();
await p9.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
await p9.goto(new URL('manifest.webmanifest', url).href); // same address, but the app is not started yet
await p9.evaluate(async () => { await caches.open('radiocast-web-1'); await caches.open('annan-app-1'); });
await p9.goto(url);
await p9.evaluate(async () => { await navigator.serviceWorker.ready; });
await p9.waitForFunction(async () => !(await caches.keys()).includes('radiocast-web-1'), null, { timeout: 8000, polling: 200 }).catch(() => {});
const kept = await p9.evaluate(() => caches.keys());
check(!kept.includes('radiocast-web-1') && kept.includes('annan-app-1') && kept.some((k) => k.startsWith('radiocast-web-')), 'ny version rensar bara appens egna offline-filer (' + kept.join(', ') + ')');
await b.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('Allt gick bra.');
