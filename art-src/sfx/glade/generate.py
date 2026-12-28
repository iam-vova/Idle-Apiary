"""Звуки Цветочной поляны (ElevenLabs Sound Effects). Ключ — ELEVENLABS_API_KEY в .env.local.
python3 art-src/sfx/glade/generate.py [имя ...] — кладёт варианты в art-src/sfx/glade/raw/ (есть — пропускает, --force перегенерирует)."""
import json, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RAW = Path(__file__).parent / 'raw'
STYLE = 'cozy casual farming game sound effect, magical flower meadow, warm and soft, no voices'
# имя: (описание, секунды); суффикс -b — второй вариант того же звука
SOUNDS = {
    # призыв: билет брошен в цветок, нарастающее волшебство перед появлением пчелы
    'summon': ('soft whoosh of petals swirling up with a rising magical shimmer, anticipation before a reveal', 1.2),
    'summon-b': ('gentle wind chime swirl rising in pitch with a soft flower bloom pop at the end', 1.2),
    # 3★: обычная пчела — короткий приятный звон
    'common': ('a friendly bee appears with a short soft buzz and one gentle bell chime', 0.9),
    'common-b': ('two soft xylophone notes going up with a tiny sparkle, small reward', 0.8),
    # 4★: редкая — ярче, арфа и искры
    'rare': ('bright harp arpeggio up with sparkling glitter, a rare reward appears', 1.4),
    'rare-b': ('magical celesta flourish rising with shimmering sparkles, special reward', 1.4),
    # 5★: легенда — короткий торжественный джингл
    'legend': ('magical golden reveal: rising harp glissando into a joyful bell and celesta fanfare, legendary reward', 2.4),
    'legend-b': ('sparkling magical burst then a short triumphant glockenspiel and strings jingle, treasure found', 2.4),
    # билет за янтарь
    'ticket': ('paper ticket punched with a light click and a tiny crystal clink', 0.6),
    'ticket-b': ('soft paper rustle and a small bright gem clink, purchase made', 0.6),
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
        body = {'text': f'{text}, {STYLE}', 'duration_seconds': seconds, 'prompt_influence': 0.55}
        req = urllib.request.Request('https://api.elevenlabs.io/v1/sound-generation', data=json.dumps(body).encode(),
                                     headers={'xi-api-key': k, 'Content-Type': 'application/json'})
        try:
            out.write_bytes(urllib.request.urlopen(req, timeout=120).read())
            print('ok', name)
        except urllib.error.HTTPError as e:
            print('fail', name, e.code, e.read()[:200])


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    main(args, '--force' in sys.argv)
