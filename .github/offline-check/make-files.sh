#!/usr/bin/env bash
# Temporary (removed before merge): test songs and a test certificate for server.mjs.
# Opus in WebM and AAC in M4A, the two kinds YouTube Music sends; two long ones (70 and 40 minutes).
set -euo pipefail
out=${1:-$HOME/standins}
mkdir -p "$out"
command -v ffmpeg >/dev/null || sudo apt-get install -y ffmpeg >/dev/null
tone() { # name seconds frequency codec
  local src="sine=frequency=$3:sample_rate=48000:duration=$2"
  local noise="anoisesrc=color=pink:amplitude=0.08:sample_rate=48000:duration=$2"
  if [ "$4" = opus ]; then
    ffmpeg -loglevel error -y -f lavfi -i "$src" -f lavfi -i "$noise" -filter_complex amix=inputs=2 -ac 2 -c:a libopus -b:a 128k -vbr off "$out/$1.webm"
  else
    ffmpeg -loglevel error -y -f lavfi -i "$src" -f lavfi -i "$noise" -filter_complex amix=inputs=2 -ac 2 -c:a aac -b:a 128k -movflags +faststart "$out/$1.m4a"
  fi
}
tone long1 4200 220 opus
tone long2 2400 330 aac
for i in $(seq 1 24); do
  sec=$(( 120 + (i * 37) % 240 ))
  if [ $((i % 3)) = 0 ]; then tone "s$i" $sec $((200 + i * 23)) aac; else tone "s$i" $sec $((200 + i * 23)) opus; fi
done
ls -la "$out" | head -40
du -sh "$out"
cd "$out"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -keyout ca.key -out ca.pem -subj "/CN=Sahra offline test CA" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout key.pem -out srv.csr -subj "/CN=localhost" 2>/dev/null
printf 'subjectAltName=IP:127.0.0.1,IP:10.0.2.2,DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n' > ext.cnf
openssl x509 -req -in srv.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 2 -out cert.pem -extfile ext.cnf 2>/dev/null
