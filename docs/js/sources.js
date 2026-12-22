/*
 * Where the current song comes from: the channels' own lists (meta-sources.json: Radio France,
 * Nova, Sveriges Radio), else the radio server's status page, else the stream itself (ICY). Plus cover art from Apple's search.
 * No screen code here; the app decides what to show.
 */
import { getJson, simplify, enc } from './util.js';
import { cleanSong, songArtist, songQuery, capitalise } from './songtext.js';

let patterns = [];

export async function loadPatterns(url = 'meta-sources.json') {
  try { patterns = (await getJson(url)).sources || []; } catch (e) { patterns = []; }
}
/** For tests: use these sources instead of fetching the file. */
export function setPatterns(list) { patterns = list || []; }

/** The known source for a stream: { p, key, api }, or null. */
export function patternFor(url) {
  for (const p of patterns) {
    try {
      const m = new RegExp(p.match).exec(url);
      if (!m) continue;
      let key = m[1] || '';
      if (p.map) { if (!(key in p.map)) continue; key = String(p.map[key]); }
      return { p, key, api: p.url.replace('$1', key) };
    } catch (e) { /* bad pattern */ }
  }
  return null;
}

/**
 * Why does a list not reach the app? Asks for it in several ways (all at once) and tells them apart:
 * as the app does, plainer (no cache rule, no referrer), and "blind", where the browser only says
 * whether the server answered at all. Gives { verdict, lines }, verdict: ok | other | blocked | silent.
 */
export async function testList(url, timeoutMs = 10000) {
  const ask = async (opts, address = url) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = Date.now();
    try {
      const r = await fetch(address, { signal: ctrl.signal, ...opts });
      if (r.type === 'opaque') return { ok: true, text: 'servern svarar' };
      const text = await r.text();
      if (!r.ok) return { ok: false, answered: true, text: 'felkod ' + r.status };
      try { JSON.parse(text); } catch (e) { return { ok: false, answered: true, text: 'svaret är inte en lista' }; }
      return { ok: true, text: 'går att läsa' };
    } catch (e) {
      return { ok: false, text: ctrl.signal.aborted ? 'inget svar på ' + timeoutMs / 1000 + ' s' : 'stoppas efter ' + (Date.now() - t0) + ' ms' };
    } finally { clearTimeout(timer); }
  };
  const [app, plain, bare, blind] = await Promise.all([
    ask({ cache: 'no-store' }),
    ask({}, url + '?rc=' + Date.now()), // a new address, so that no saved copy is used
    ask({ cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }),
    ask({ mode: 'no-cors', cache: 'no-store' }),
  ]);
  const verdict = app.ok ? 'ok' : plain.ok || bare.ok || app.answered ? 'other' : blind.ok ? 'blocked' : 'silent';
  return { verdict, lines: ['Som appen frågar: ' + app.text, 'Utan extra inställningar: ' + plain.text,
    'Utan avsändare: ' + bare.text, 'Svarar servern alls: ' + (blind.ok ? 'ja' : 'nej, ' + blind.text)] };
}

/** The channel's own web page with its songs, to open when the app cannot get the song itself; or null. */
export function songPage(url) {
  const hit = patternFor(url);
  return (hit && hit.p.page && hit.p.page[hit.key]) || null;
}

/** The string at a path like "now.firstLine.title" or "results[0].name", or null. */
export function at(obj, path) {
  let cur = obj;
  for (const part of String(path).split('.')) {
    const m = /^([^[]*)(?:\[(\d+)\])?$/.exec(part);
    if (!m) return null;
    if (m[1]) cur = cur && typeof cur === 'object' ? cur[m[1]] : undefined;
    if (m[2] != null) cur = Array.isArray(cur) ? cur[+m[2]] : undefined;
    if (cur == null) return null;
  }
  return typeof cur === 'string' ? cur : typeof cur === 'number' ? String(cur) : null;
}

/** "{a.b} – {c.d}" filled from the JSON; parts that are missing are left out. */
export function fill(template, json) {
  const values = [];
  let missing = false;
  const out = template.replace(/\{([^}]+)\}/g, (_, path) => {
    const v = at(json, path);
    if (!v || !v.trim()) { missing = true; return ''; }
    values.push(v.trim());
    return v.trim();
  });
  if (!values.length) return null;
  return missing ? values.join(' – ') : out;
}

/**
 * Radio France: the song playing now ({ text, cover }, text null during talk), and the songs
 * before it in the same answer (past), for the history.
 */
export function liveMeta(json, url, stationName, nowSeconds = Date.now() / 1000) {
  let current = null;
  const past = [];
  for (const st of Object.values(json.steps || {})) {
    if (!st || st.embedType !== 'song' || st.start > nowSeconds) continue;
    const artist = (typeof st.performers === 'string' && st.performers.trim()) || (typeof st.authors === 'string' && st.authors.trim()) || '';
    const title = typeof st.title === 'string' ? st.title.trim() : '';
    if (!title) continue;
    const text = artist ? artist + ' – ' + title : title;
    const cover = typeof st.visual === 'string' && st.visual.startsWith('http') ? st.visual : null;
    if (st.end + 5 >= nowSeconds) current = { text, cover };
    else {
      const c = cleanSong(text, stationName);
      if (c) past.push({ text: c, cover, url, at: st.start * 1000 });
    }
  }
  return { text: current ? current.text : null, cover: current ? current.cover : null, past };
}

/**
 * Radio France's player feed ("Title - ARTIST" in secondLine), used when the main feed has no
 * songs (Mouv' during "La Playlist"). Only entries with a song id are songs.
 */
export function playerMeta(json, url, stationName, nowSeconds = Date.now() / 1000) {
  const song = (o) => {
    if (!o || !o.secondLineSongUuid || typeof o.secondLine !== 'string') return null;
    const line = o.secondLine.trim();
    const i = line.lastIndexOf(' - ');
    return i > 0 ? capitalise(line.slice(i + 3).trim()) + ' – ' + line.slice(0, i).trim() : line;
  };
  const n = json && json.now;
  const live = n && (!n.endTime || n.endTime + 5 >= nowSeconds) && (!n.startTime || n.startTime <= nowSeconds + 5);
  const past = [];
  for (const o of (json && json.prev) || []) {
    const c = cleanSong(song(o), stationName);
    if (c && o.startTime) past.push({ text: c, cover: null, url, at: o.startTime * 1000 });
  }
  return { text: live ? song(n) : null, cover: null, past };
}

/** The current song from the channel's own list: { text, cover, past? }, null if not found. */
export async function fromPattern(url, stationName) {
  const hit = patternFor(url);
  if (!hit) return null;
  const json = await getJson(hit.api);
  const type = hit.p.type || 'json';
  if (type === 'radiofrance-livemeta') {
    const res = liveMeta(json, url, stationName);
    const player = hit.p.player && hit.p.player[hit.key];
    if (res.text || !player) return res;
    try {
      const alt = playerMeta(await getJson(player), url, stationName);
      return { text: alt.text, cover: null, past: res.past.concat(alt.past) };
    } catch (e) { return res; }
  }
  let item = json;
  if (type === 'list') {
    const arr = Array.isArray(json) ? json : json[hit.p.list];
    const norm = (u) => (u || '').replace(/^https?:\/\//, '').toLowerCase();
    item = (arr || []).find((o) => norm(at(o, hit.p.select)) === norm(url));
    if (!item) return null;
  }
  return { text: fill(hit.p.song, item), cover: hit.p.cover ? at(item, hit.p.cover) : null };
}

/** Icecast servers list every stream with its title on a status page. */
export async function fromIcecast(url) {
  const u = new URL(url);
  const j = await getJson(u.origin + '/status-json.xsl', 6000);
  let src = j.icestats && j.icestats.source;
  if (!src) return null;
  if (!Array.isArray(src)) src = [src];
  const m = src.find((o) => (o.listenurl || '').endsWith(u.pathname)) || (src.length === 1 ? src[0] : null);
  if (!m) return null;
  const title = (m.title || '').trim(), artist = (m.artist || '').trim();
  return { text: artist ? artist + ' – ' + title : title };
}

/** The StreamTitle in one ICY metadata block (the bytes after the length byte), '' if it has none. */
export function icyTitle(bytes) {
  let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { t = new TextDecoder('latin1').decode(bytes); }
  const m = /StreamTitle='(.*?)'(?:;|\0|$)(?=\s*\w+='|[\s\0]*$)/s.exec(t);
  return m ? m[1].trim() : '';
}
const icyRefused = new Map(); // stream -> { count, at }: most servers do not let web pages read this
/**
 * The song named inside the stream itself (Radio Paradise and others whose server allows it):
 * reads just far enough to get the first title, then hangs up. Null if the stream does not tell.
 */
export async function fromIcy(url, timeoutMs = 8000) {
  if (/\.m3u8?(\?|$)/i.test(url)) return null; // playlists, not a stream
  const refused = icyRefused.get(url);
  if (refused && refused.count >= 3 && Date.now() - refused.at < 10 * 60000) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let r;
    try {
      r = await fetch(url.replace(/^http:/, 'https:'), { signal: ctrl.signal, cache: 'no-store', headers: { 'Icy-MetaData': '1' } });
    } catch (e) {
      icyRefused.set(url, { count: (refused ? refused.count : 0) + 1, at: Date.now() });
      return null;
    }
    icyRefused.delete(url);
    const every = +r.headers.get('icy-metaint');
    if (!r.ok || !r.body || !(every > 0)) return null;
    const reader = r.body.getReader();
    let audioLeft = every, need = -1, meta = [], blocks = 0; // need: metadata bytes to come, -1 = the length byte is next
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return null;
      let i = 0;
      while (i < value.length) {
        if (audioLeft > 0) { const n = Math.min(audioLeft, value.length - i); audioLeft -= n; i += n; continue; }
        if (need < 0) { need = value[i++] * 16; meta = []; }
        const n = Math.min(need, value.length - i);
        for (const b of value.subarray(i, i + n)) meta.push(b);
        i += n; need -= n;
        if (need > 0) continue;
        const text = icyTitle(new Uint8Array(meta));
        if (text) return { text };
        if (++blocks >= 3) return null; // the server has no title to give
        audioLeft = every; need = -1;
      }
    }
  } catch (e) {
    return null; // too slow, or cut off
  } finally { clearTimeout(timer); ctrl.abort(); }
}
/** Channels without a list of their own: the server's status page, else the stream. */
export async function fromServer(url) {
  let found = null;
  try { found = await fromIcecast(url); } catch (e) { /* no status page */ }
  return found && found.text ? found : fromIcy(url);
}

/** Songs from a channel's own list of the latest songs (Sveriges Radio), that have started. */
export function historyFrom(json, h, url, stationName, now = Date.now()) {
  const out = [];
  for (const o of json[h.list] || []) {
    const text = cleanSong(fill(h.song, o), stationName);
    const m = /(\d{9,13})/.exec(at(o, h.time) || '');
    if (!text || !m) continue;
    let t = +m[1];
    if (t < 1e11) t *= 1000;
    if (t < now) out.push({ text, cover: null, url, at: t }); // later ones are only planned
  }
  return out;
}
export async function fetchHistory(url, stationName) {
  const hit = patternFor(url);
  if (!hit || !hit.p.history) return [];
  const h = hit.p.history;
  return historyFrom(await getJson(h.url.replace('$1', hit.key)), h, url, stationName);
}

const covers = new Map();
/** The cover given by the source, or one from Apple's music search when the artist matches. */
export async function coverFor(text, given) {
  if (given && /^https?:/.test(given)) return given;
  if (!text.includes(' – ')) return null;
  if (covers.has(text)) return covers.get(text);
  let found = null;
  try {
    const j = await getJson('https://itunes.apple.com/search?entity=song&limit=3&term=' + enc(songQuery({ text })));
    const a = simplify(songArtist({ text }).replace(/ m\.fl\.$/, ''));
    for (const r of j.results || []) {
      const ra = simplify(r.artistName);
      if (a && ra && (ra.includes(a) || a.includes(ra)) && r.artworkUrl100) { found = r.artworkUrl100.replace('100x100bb', '300x300bb'); break; }
    }
  } catch (e) { /* the station's logo is shown instead */ }
  covers.set(text, found);
  return found;
}
