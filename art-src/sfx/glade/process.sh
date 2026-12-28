#!/bin/bash
# Выбранные варианты поляны → src/audio/sounds/glade-*.mp3: тишина по краям обрезана, пик −3 дБ, моно 96 кбит/с.
cd "$(dirname "$0")/../../.."
for pair in summon:summon-b common:common-b rare:rare legend:legend ticket:ticket; do
  out=${pair%%:*}; f=art-src/sfx/glade/raw/${pair#*:}.mp3
  trim="silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,areverse"
  peak=$(ffmpeg -i "$f" -af "$trim,volumedetect" -f null - 2>&1 | sed -n 's/.*max_volume: \([-0-9.]*\) dB/\1/p')
  gain=$(python3 -c "print(-3 - ($peak))")
  ffmpeg -v error -y -i "$f" -af "$trim,volume=${gain}dB" -ac 1 -ar 44100 -b:a 96k "src/audio/sounds/glade-$out.mp3"
done
