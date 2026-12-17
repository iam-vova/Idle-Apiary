"""Видео праздника: фон (закат → вечер на 3–6 с) + кадры фигур + песня → festival.mp4 и план камеры.
python3 compose.py <вывод festival_set.py> <вывод render_actors.py> <песня.mp3> <assets>"""
import json, os, subprocess, sys

plates, actors, song, dst = sys.argv[1:5]
a = json.load(open(os.path.join(actors, 'actors.json')))
plan = json.load(open(os.path.join(plates, 'festival_plan.json')))
x, y, w, h = a['crop']
VW, VH = a['video']
k = a['scale']
fps = a['fps']
dur = plan['duration']
flt = (
    f"[0:v]scale={VW}:{VH}[d];[1:v]scale={VW}:{VH},format=rgba,fade=t=in:st=3:d=3:alpha=1[n];"
    "[d][n]overlay=format=auto[bg];"
    # фигуры сняты при ровном свете — чуть теплее и темнее, под вечер
    "[2:v]format=rgba,colorchannelmixer=rr=0.94:gg=0.9:bb=0.83[fg];"
    f"[bg][fg]overlay={x}:{y}:format=auto,format=yuv420p[v]"
)
cmd = ['ffmpeg', '-y', '-loglevel', 'error',
       '-loop', '1', '-framerate', str(fps), '-i', os.path.join(plates, 'fest_dusk.png'),
       '-loop', '1', '-framerate', str(fps), '-i', os.path.join(plates, 'fest_night.png'),
       '-framerate', str(fps), '-i', os.path.join(actors, 'frames', '%04d.png'),
       '-i', song, '-filter_complex', flt, '-map', '[v]', '-map', '3:a', '-t', str(dur),
       '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-profile:v', 'high', '-level', '5.1',
       '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', os.path.join(dst, 'festival.mp4')]
subprocess.run(cmd, check=True)
lens = {'keys': [[t, round(cx * k, 1), round(cy * k, 1), round(wd * k, 1)] for t, cx, cy, wd in plan['lens']['keys']],
        'cuts': plan['lens']['cuts']}
json.dump({'size': [VW, VH], 'pixels_per_meter': plan['pixels_per_meter'] * k, 'duration': dur, 'lens': lens},
          open(os.path.join(dst, 'festival_plan.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(os.path.getsize(os.path.join(dst, 'festival.mp4')))
