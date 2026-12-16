#!/bin/bash
# Сырые звуки ElevenLabs → src/audio/sounds: тишина по краям обрезана, пик −3 дБ, моно 96 кбит/с.
# Фон (meadow) — стерео, тише, без обрезки: он зациклен.
cd "$(dirname "$0")/../.."
mkdir -p src/audio/sounds
# Не в игре (мешали): фон луга, «мёд готов», капля в банку — там остался короткий синтез.
SKIP=" meadow honey-ready jar-drop "
for f in art-src/sfx/raw/*.mp3; do
  n=$(basename "$f" .mp3)
  case "$SKIP" in *" $n "*) continue ;; esac
  if [ "$n" = meadow ]; then
    ffmpeg -v error -y -i "$f" -af "loudnorm=I=-28:TP=-3:LRA=11" -ar 44100 -b:a 112k "src/audio/sounds/$n.mp3"
    continue
  fi
  trim="silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,areverse"
  peak=$(ffmpeg -i "$f" -af "$trim,volumedetect" -f null - 2>&1 | sed -n 's/.*max_volume: \([-0-9.]*\) dB/\1/p')
  gain=$(python3 -c "print(-3 - ($peak))")
  ffmpeg -v error -y -i "$f" -af "$trim,volume=${gain}dB" -ac 1 -ar 44100 -b:a 96k "src/audio/sounds/$n.mp3"
done
