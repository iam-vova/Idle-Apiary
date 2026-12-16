"""Звуки пасеки через ElevenLabs Sound Effects. Ключ — ELEVENLABS_API_KEY в .env.local (в git не попадает).
python3 art-src/sfx/generate.py [имя ...] — генерирует недостающие в art-src/sfx/raw/; с --force перегенерирует названные."""
import json, os, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(__file__).parent / 'raw'
STYLE = 'cozy casual farming game sound effect, soft, warm, not harsh'
SOUNDS = {
    # интерфейс и действия
    'click': ('very soft muted pop of a bubble, tiny gentle UI tap, almost silent, no wood, no clack', 0.5),
    'coin': ('single small gold coin clink, bright and light', 0.5),
    'harvest': ('honey jar collected, cheerful small coins jingle with a soft pop', 1.0),
    'splash': ('soft gentle sprinkle of water drops on leaves and flowers, light shower from a watering can rose, calm', 1.2),
    'bee': ('cute cartoon bee buzzing and zooming past', 1.0),
    'build': ('wooden structure placed, soft thunk with two light hammer taps', 1.2),
    'quest': ('short cheerful magical chime, task complete', 1.0),
    'achievement': ('bright twinkling bells fanfare, achievement unlocked, joyful', 1.8),
    'error': ('soft muted wooden thud, gentle negative feedback', 0.5),
    'expand': ('rising magical harp glissando, new area unlocked', 1.5),
    'festival': ('festive village fair fanfare with accordion, tambourine and happy claps', 4.0),
    # гости и покупатели
    # котик-пчёлка: не кошачий звук, а награда — мяуканье и мурлыканье звучали как мотор
    'cat': ('two quick happy marimba notes going up, soft wooden mallets', 0.9),
    'swarm': ('swarm of bees buzzing around then calming down, cartoon and friendly', 1.6),
    'golden-comb': ('magical golden sparkle shimmer with glittering chimes', 1.2),
    'greet': ('small shop door bell ding, single gentle ring', 0.8),
    'parcel': ('gift handed over: a soft cardboard tap followed by a tiny sparkling twinkle', 0.8),
    'bench': ('old wooden bench creaks softly as someone sits down', 0.8),
}

def key():
    for line in (ROOT / '.env.local').read_text().splitlines():
        if line.startswith('ELEVENLABS_API_KEY='):
            return line.split('=', 1)[1].strip().strip('"\'')
    raise SystemExit('нет ELEVENLABS_API_KEY в .env.local')

def main(names, force):
    RAW.mkdir(exist_ok=True)
    k = key()
    for name in names or SOUNDS:
        out = RAW / f'{name}.mp3'
        if out.exists() and not force:
            continue
        text, seconds = SOUNDS[name]
        body = {'text': f'{text}, {STYLE}', 'duration_seconds': seconds, 'prompt_influence': 0.5}
        req = urllib.request.Request('https://api.elevenlabs.io/v1/sound-generation', data=json.dumps(body).encode(),
                                     headers={'xi-api-key': k, 'Content-Type': 'application/json'})
        try:
            out.write_bytes(urllib.request.urlopen(req, timeout=120).read())
            print('ok', name)
        except urllib.error.HTTPError as e:
            print('fail', name, e.code, e.read()[:300])

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    main(args, '--force' in sys.argv)
