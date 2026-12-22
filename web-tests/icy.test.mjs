import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { icyTitle, fromIcy } from '../docs/js/sources.js';

const enc = new TextEncoder();
/** An ICY stream: `every` audio bytes, a length byte, the metadata padded to 16 bytes, and so on. */
function icyBytes(every, titles) {
  const out = [];
  for (const t of titles) {
    for (let i = 0; i < every; i++) out.push(255);
    const b = t == null ? [] : [...enc.encode(t)];
    const len = Math.ceil(b.length / 16);
    out.push(len, ...b, ...new Array(len * 16 - b.length).fill(0));
  }
  return new Uint8Array(out);
}
/** Replaces fetch with a stream that arrives in small pieces and never ends by itself. */
function fakeStream(bytes, step, headers) {
  const state = { calls: 0, closed: false, url: '', headers: null };
  globalThis.fetch = async (url, opt) => {
    Object.assign(state, { calls: state.calls + 1, url, headers: opt.headers });
    let i = 0;
    return new Response(new ReadableStream({
      start(c) { opt.signal.addEventListener('abort', () => { state.closed = true; try { c.error(new Error('abort')); } catch (e) { /* closed */ } }); },
      pull(c) { if (i < bytes.length) { c.enqueue(bytes.slice(i, i + step)); i += step; } else return new Promise(() => {}); },
    }), { headers });
  };
  return state;
}

test('ICY: låten läses ur strömmen, hur bitarna än delas upp', async () => {
  const bytes = icyBytes(100, ["StreamTitle='The Cure - Pictures of You';StreamUrl='';"]);
  for (const step of [1, 7, 100, 101, 5000]) {
    const st = fakeStream(bytes, step, { 'icy-metaint': '100' });
    assert.deepEqual(await fromIcy('http://ex.com/s' + step), { text: 'The Cure - Pictures of You' });
    assert.equal(st.closed, true, 'strömmen släpps direkt');
    assert.equal(st.url, 'https://ex.com/s' + step);
    assert.equal(st.headers['Icy-MetaData'], '1');
  }
});
test('ICY: tomt första block hoppas över, tre tomma ger ingen låt', async () => {
  fakeStream(icyBytes(50, [null, "StreamTitle='A - B';"]), 33, { 'icy-metaint': '50' });
  assert.deepEqual(await fromIcy('https://ex.com/a'), { text: 'A - B' });
  fakeStream(icyBytes(50, ["StreamTitle='';StreamUrl='';", null, null]), 33, { 'icy-metaint': '50' });
  assert.equal(await fromIcy('https://ex.com/b'), null);
});
test('ICY: utan icy-metaint, för spellistor och för tysta strömmar blir det ingen låt', async () => {
  fakeStream(new Uint8Array(500), 50, {});
  assert.equal(await fromIcy('https://ex.com/c'), null);
  const st = fakeStream(new Uint8Array(500), 50, { 'icy-metaint': '100' });
  assert.equal(await fromIcy('https://ex.com/live.m3u8'), null);
  assert.equal(st.calls, 0);
  fakeStream(new Uint8Array(20), 20, { 'icy-metaint': '100' });
  assert.equal(await fromIcy('https://ex.com/d', 50), null);
});
test('ICY: en server som nekar frågas inte om och om igen', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new TypeError('Failed to fetch'); };
  for (let i = 0; i < 6; i++) assert.equal(await fromIcy('https://ex.com/nej'), null);
  assert.equal(calls, 3);
});
test('ICY: apostrof i titeln och latin1', () => {
  assert.equal(icyTitle(enc.encode("StreamTitle='Guns N' Roses - Don't Cry';StreamUrl='x';\0\0")), "Guns N' Roses - Don't Cry");
  assert.equal(icyTitle(new Uint8Array([...enc.encode("StreamTitle='Bj"), 0xF6, ...enc.encode("rk - J")  , 0xF3, ...enc.encode("ga';")])), 'Björk - Jóga');
  assert.equal(icyTitle(new Uint8Array()), '');
});
