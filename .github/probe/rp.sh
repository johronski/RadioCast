#!/bin/bash
# Radio Paradise: other ways for a web page (johronski.github.io) to get the current song.
O='Origin: https://johronski.github.io'
hdr() { grep -i -E '^(HTTP|access-control|icy-|content-type)' | tr -d '\r'; }
echo "#### A. Streams: CORS + ICY"
for s in aac-320 mp3-192 ti-main-320 aac-128 flac; do
  u="https://stream.radioparadise.com/$s"
  echo "== GET $u (Icy-MetaData: 1)"
  curl -s -m 4 -D - -o /tmp/s.bin -H "$O" -H 'Icy-MetaData: 1' "$u" | hdr
  grep -a -o "StreamTitle='[^;]*" /tmp/s.bin | head -2
  echo "== OPTIONS $u (asks for icy-metadata)"
  curl -s -m 6 -D - -o /dev/null -X OPTIONS -H "$O" -H 'Access-Control-Request-Method: GET' -H 'Access-Control-Request-Headers: icy-metadata' "$u" | hdr
done
echo "== Redirect target of aac-320"
curl -s -m 4 -o /dev/null -w '%{url_effective} %{http_code}\n' -L "https://stream.radioparadise.com/aac-320"
echo "#### B. TuneIn"
curl -s -m 10 'https://opml.radiotime.com/Search.ashx?query=radio%20paradise&render=json' | jq -c '.body[]? | {text, guide_id, now_playing_id, subtext}' | head -8
for id in $(curl -s -m 10 'https://opml.radiotime.com/Search.ashx?query=radio%20paradise&render=json' | jq -r '.body[]? | select(.guide_id|startswith("s")) | .guide_id' | head -2); do
  u="https://feed.tunein.com/profiles/$id/nowPlaying"
  echo "== $u"; curl -s -m 10 -D - -o /tmp/t.json -H "$O" "$u" | hdr; head -c 500 /tmp/t.json; echo
done
echo "#### C. radio.net"
for q in radioparadise radioparadisemainmix; do
  u="https://prod.radio-api.net/stations/now-playing?stationIds=$q"
  echo "== $u"; curl -s -m 10 -D - -o /tmp/r.json -H "$O" "$u" | hdr; head -c 300 /tmp/r.json; echo
done
echo "#### D. Other Radio Paradise hosts"
for u in 'https://api.radioparadise.com/siteapi.php?file=music%3A%3Aplay-history&chan=0' 'https://vsh-sdata.radioparadise.com/api/episodes' 'https://img.radioparadise.com/covers/l/13522.jpg'; do
  echo "== $u"; curl -s -m 10 -D - -o /tmp/d.bin -H "$O" "$u" | hdr; head -c 200 /tmp/d.bin | tr -cd '[:print:]\n'; echo
done
