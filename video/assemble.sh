#!/usr/bin/env bash
# Join the rendered halves, add fine grain (prevents banding in dark gradients), mux the master, embed captions track.
set -euo pipefail
printf "file 'a.mp4'\nfile 'b.mp4'\n" > out/list.txt
ffmpeg -y -loglevel error -f concat -safe 0 -i out/list.txt -i out/master.wav -i out/nomi-film.srt -map 0:v -map 1:a -map 2:s -vf "noise=alls=2:allf=t,format=yuv420p" -c:v libx264 -preset fast -crf 19 -maxrate 18M -bufsize 36M -profile:v high -level 4.1 -g 60 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 320k -ar 48000 -c:s mov_text -metadata:s:s:0 language=eng -metadata title="Nomi: Your wallet. Your rules. One payment." -movflags +faststart out/nomi-film.mp4
