#!/usr/bin/env bash
# Makes the test videos for tests/tv (needs ffmpeg). Nothing here is downloaded: all of it is generated.
#   movie.mp4         60 s, H.264 + AAC, a moving test picture and a tone (films and episodes)
#   live/seg000.ts..  15 two-second MPEG-TS segments (the live HLS channel loops them as a sliding window)
#   channel.ts        5 min MPEG-TS file (the MPEG-TS live channel)
#   vod/master.m3u8   HLS film with two audio languages (English, Arabic) and English subtitles
set -euo pipefail
out="${1:-$(dirname "$0")/media}"
mkdir -p "$out/live" "$out/vod"
cd "$out"
ffmpeg -hide_banner -loglevel error -y -f lavfi -i "testsrc2=size=1280x720:rate=25" -f lavfi -i "sine=frequency=440:sample_rate=48000" \
  -t 60 -c:v libx264 -preset veryfast -pix_fmt yuv420p -g 50 -keyint_min 50 -sc_threshold 0 -c:a aac -ac 2 -ar 44100 -b:a 128k -movflags +faststart movie.mp4
ffmpeg -hide_banner -loglevel error -y -i movie.mp4 -t 30 -c copy -f hls -hls_time 2 -hls_list_size 0 -hls_segment_filename "live/seg%03d.ts" live/index.m3u8
# Five minutes, smaller picture: a live channel must keep playing while the tests look at it.
ffmpeg -hide_banner -loglevel error -y -stream_loop 5 -i movie.mp4 -t 300 -vf scale=640:360 -c:v libx264 -preset veryfast -b:v 500k -g 50 -c:a aac -ac 2 -ar 44100 -b:a 96k -f mpegts channel.ts
cat > subs.vtt <<'VTT'
WEBVTT

00:00:01.000 --> 00:00:20.000
Sahra TV test subtitle

00:00:20.000 --> 00:00:58.000
The second subtitle line
VTT
ffmpeg -hide_banner -loglevel error -y -i movie.mp4 -f lavfi -i "sine=frequency=880:sample_rate=48000" -i subs.vtt -t 60 \
  -map 0:v -map 0:a -map 1:a -map 2:s -c:v copy -c:a aac -ac 2 -ar 44100 -b:a 96k -c:s webvtt \
  -f hls -hls_time 4 -hls_playlist_type vod -master_pl_name master.m3u8 \
  -var_stream_map "v:0,s:0,agroup:aud,sgroup:sub a:0,agroup:aud,language:en,name:English,default:yes a:1,agroup:aud,language:ar,name:Arabic" \
  -hls_segment_filename "vod/s%v_%03d.ts" "vod/s%v.m3u8" || echo "::warning::The two-language HLS film could not be made: those tests will be skipped"
ls -la . live vod | head -60
