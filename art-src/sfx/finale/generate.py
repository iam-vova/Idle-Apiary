"""Варианты звука финала банки и статуи (ElevenLabs). Ключ — ELEVENLABS_API_KEY в .env.local.
python3 art-src/sfx/finale/generate.py — кладёт варианты в art-src/sfx/finale/raw/."""
import json, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RAW = Path(__file__).parent / 'raw'
STYLE = 'cozy casual farming game, warm and soft, no accordion, no voices'
VARIANTS = {
    'chimes': 'magical sparkling chimes and celesta melody rising to a joyful resolution, level complete jingle',
    'guitar': 'warm acoustic guitar and glockenspiel happy victory jingle ending with a bright bell',
    'harp': 'gentle harp glissando into a soft string swell and twinkling bells, peaceful accomplishment',
    'marimba': 'upbeat marimba and xylophone victory jingle with a final soft cymbal swell',
    'orchestra': 'short triumphant orchestral fanfare with french horns, strings and timpani, victorious ending',
    'music-box': 'music box melody playing a sweet triumphant tune with a sparkling finish',
    # вторая волна — в духе понравившихся колокольчиков и арфы
    'bells-harp': 'harp arpeggio rising together with sparkling celesta bells, magical joyful resolution',
    'fairy': 'fairy dust magical shimmer with glittering wind chimes and a soft warm harp chord at the end',
    'glock': 'gentle glockenspiel melody climbing up with a twinkling magical sparkle finish, reward',
    'kalimba': 'soft kalimba and celesta happy melody ending on a shimmering bell chord',
    'harp-strings': 'warm harp glissando blooming into a gentle major string chord with soft chimes',
    'twinkle': 'twinkling magical chimes cascade then a bright warm bell ring, treasure revealed',
    # конфетти: хлопушка и праздник без гармошки
    'popper': 'party popper pop followed by confetti paper shower rustling down, cheerful',
    'popper-bells': 'two party poppers pop with a sparkling bell shimmer and light paper confetti falling',
    'cheer-claps': 'small happy crowd applause and cheering whistles, short celebration, no words',
    'confetti-chime': 'confetti burst whoosh with bright glittering chimes and a playful pop',
    'celebration-drum': 'snare drum roll ending with a cymbal crash and party popper, festive',
    'pop-twinkle': 'cork pop and soft confetti rustle with tiny twinkling sparkles',
    # радостные джинглы для конфетти
    'joy-ukulele': 'happy upbeat victory jingle with ukulele strum, bright bells and hand claps, joyful celebration',
    'joy-toy-piano': 'cheerful toy piano and glockenspiel celebration tune, playful and very happy, level complete',
    'joy-whistle': 'joyful whistled melody with ukulele and tambourine, bouncy happy ending',
    'joy-steel-drum': 'happy steel drum melody, festive and joyful short celebration',
    'joy-pizzicato': 'cheerful bouncy pizzicato strings and xylophone celebration jingle, happy and playful',
    'joy-bells-up': 'bright happy bells arpeggio jumping up with a sparkly cheerful finish, reward jingle',
}

def key():
    for line in (ROOT / '.env.local').read_text().splitlines():
        if line.startswith('ELEVENLABS_API_KEY='):
            return line.split('=', 1)[1].strip().strip('"\'')
    raise SystemExit('нет ELEVENLABS_API_KEY в .env.local')

k = key()
RAW.mkdir(exist_ok=True)
for name in sys.argv[1:] or VARIANTS:
    body = {'text': f'{VARIANTS[name]}, {STYLE}', 'duration_seconds': 4.0, 'prompt_influence': 0.6}
    req = urllib.request.Request('https://api.elevenlabs.io/v1/sound-generation', data=json.dumps(body).encode(),
                                 headers={'xi-api-key': k, 'Content-Type': 'application/json'})
    try:
        (RAW / f'{name}.mp3').write_bytes(urllib.request.urlopen(req, timeout=120).read())
        print('ok', name)
    except urllib.error.HTTPError as e:
        print('fail', name, e.code, e.read()[:200])
