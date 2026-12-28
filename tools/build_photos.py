#!/usr/bin/env python3
"""Build photos.json from the slike/ folders.

The map is a static page and cannot list folder contents itself, so run this
after adding, removing or renaming photos or editing a description.txt:

    python3 tools/build_photos.py

For every folder slike/<peak_folder>/ it collects the images and their
descriptions from description.txt (lines "file.jpg: description"; lines
starting with # are ignored; the extension may be left out). Images are listed
in the order of description.txt, then any images without a description.

A YouTube video is added with its link instead of a file name:
    https://www.youtube.com/watch?v=KvyVNC5YVDQ: description
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHOTO_DIR = 'slike'
OUT = os.path.join(ROOT, 'photos.json')
YOUTUBE = re.compile(r'^https?://(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/)([\w-]{11})')
IMAGE_EXT = {'.jpg', '.jpeg', '.png', '.webp', '.gif'}


def is_image(path):
    if os.path.splitext(path)[1].lower() in IMAGE_EXT:
        return True
    if os.path.splitext(path)[1]:
        return False
    # Files without an extension: check the first bytes.
    with open(path, 'rb') as f:
        head = f.read(12)
    return (head.startswith(b'\xff\xd8') or head.startswith(b'\x89PNG') or
            head.startswith(b'GIF8') or (head[:4] == b'RIFF' and head[8:12] == b'WEBP'))


def natural_key(name):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r'(\d+)', name)]


def read_descriptions(path):
    """Return [(name, text)] in file order."""
    if not os.path.isfile(path):
        return []
    out = []
    with open(path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or ':' not in line:
                continue
            url = re.match(r'^(https?://\S+?):\s+(.*)$', line)
            if url:
                out.append((url.group(1), url.group(2).strip()))
                continue
            name, text = line.split(':', 1)
            out.append((name.strip(), text.strip()))
    return out


def main():
    base = os.path.join(ROOT, PHOTO_DIR)
    result = {}
    warnings = []
    for folder in sorted(os.listdir(base)):
        fdir = os.path.join(base, folder)
        if not os.path.isdir(fdir):
            continue
        images = sorted((f for f in os.listdir(fdir)
                         if not f.startswith('.') and os.path.isfile(os.path.join(fdir, f))
                         and is_image(os.path.join(fdir, f))), key=natural_key)
        if not images and not os.path.isfile(os.path.join(fdir, 'description.txt')):
            continue
        by_name = {f: f for f in images}
        by_stem = {}
        for f in images:
            by_stem.setdefault(os.path.splitext(f)[0], f)

        photos, used = [], set()
        for name, text in read_descriptions(os.path.join(fdir, 'description.txt')):
            yt = YOUTUBE.match(name)
            if yt:
                photos.append({'type': 'youtube', 'id': yt.group(1),
                               'src': 'https://www.youtube.com/watch?v=' + yt.group(1), 'caption': text})
                continue
            f = by_name.get(name) or by_stem.get(name) or by_stem.get(os.path.splitext(name)[0])
            if not f:
                warnings.append('%s: opis za "%s", slike pa ni' % (folder, name))
                continue
            if f in used:
                continue
            used.add(f)
            photos.append({'src': '%s/%s/%s' % (PHOTO_DIR, folder, f), 'caption': text})
        for f in images:
            if f not in used:
                warnings.append('%s: slika "%s" nima opisa' % (folder, f))
                photos.append({'src': '%s/%s/%s' % (PHOTO_DIR, folder, f), 'caption': ''})
        if photos:
            result[folder] = photos

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
        f.write('\n')
    total = sum(len(v) for v in result.values())
    print('photos.json: %d slik za %d vrhov' % (total, len(result)))
    for w in warnings:
        print('  opozorilo:', w)


if __name__ == '__main__':
    sys.exit(main())
