"""見本の動く枚と通し。audit.json の撮影順だけを使い、前回の残りを混ぜない。"""
from collections import Counter
from pathlib import Path
import json
import sys

import numpy as np
from PIL import Image

out = Path(sys.argv[1])
manifest = json.loads(sys.argv[2])
jobs = {}
for frame in json.loads((out / 'audit.json').read_text()):
    file = out / frame['name']
    prefix = file.stem[:1]
    group = file.stem[:4]
    batch = jobs.setdefault(group, []) if file.parent.name == 'frames' else None
    ms = 2200 if batch is not None else 4000
    if batch is not None:
        batch.append((file, ms))
    jobs.setdefault(prefix + '-all', []).append((file, ms))
for frames in jobs.values():
    for i, (file, ms) in enumerate(frames):
        if i + 1 == len(frames) or frames[i + 1][0].stem[:4] != file.stem[:4]:
            frames[i] = file, 4000

# 地球儀の寄りを含む原台本の秒数と順を通しにも反映。
for job in manifest:
    name = job['name']
    frames = [(Path(f['path']), f['ms']) for f in job['frames']]
    series = jobs[name[0] + '-all']
    start = series.index(jobs[name][0])
    series[start:start + len(jobs[name])] = frames
    jobs[name] = frames

files = list(dict.fromkeys(f for frames in jobs.values() for f, _ in frames))
counts = Counter()
sheet = Image.new('RGB', (400, 225 * len(files)))
for i, file in enumerate(files):
    with Image.open(file) as src:
        assert src.size == (1600, 900)
        rgb = src.convert('RGB')
        counts.update({c: n for n, c in rgb.getcolors(1 << 24)})
        sheet.paste(rgb.resize((400, 225)), (0, i * 225))
top = [c for c, n in counts.most_common(190)]
palette = [v for c in top for v in c] + sheet.quantize(colors=66, method=1).getpalette()[:198]
table = Image.new('P', (1, 1))
table.putpalette(palette)
lookup = np.full(1 << 24, -1, dtype=np.int16)
for i, (r, g, b) in enumerate(top):
    lookup[(r << 16) | (g << 8) | b] = i


def exact(file):
    rgb = Image.open(file).convert('RGB')
    indices = np.array(rgb.quantize(palette=table, dither=0))
    r, g, b = np.array(rgb, dtype=np.int32).transpose(2, 0, 1)
    match = lookup[(r << 16) | (g << 8) | b]
    np.copyto(indices, match, where=match >= 0, casting='unsafe')
    result = Image.fromarray(indices, 'P')
    result.putpalette(palette)
    return result


images = {f: exact(f) for f in files}
for name, frames in jobs.items():
    gif = out / (name + '.gif')
    ims = [images[f] for f, _ in frames]
    ims[0].save(gif, save_all=True, append_images=ims[1:], duration=[ms for f, ms in frames],
                loop=0, optimize=False)
    with Image.open(gif) as check:
        assert check.n_frames == len(frames), name
        for i, (file, ms) in enumerate(frames):
            check.seek(i)
            assert check.info['duration'] == ms
            dst = np.asarray(check.convert('RGB'))
            assert np.array_equal(dst, np.asarray(ims[i].convert('RGB'))), (name, i)
            src = np.asarray(Image.open(file).convert('RGB'))
            # 多い面色を原画と照合。減色で同じ番号になった別の色は除く。
            for c in top[:5]:
                pixels = (src == c).all(axis=2)
                assert np.array_equal(src[pixels], dst[pixels]), (name, i, c)
