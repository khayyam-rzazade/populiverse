#!/usr/bin/env python3
"""The house style for photos: black and white, in the colour of a section or a region.

Claude runs this when a photo is added. It never runs when the site is built,
and it needs OpenCV and numpy (pip install opencv-python-headless numpy).

    python3 scripts/photo_style.py  SOURCE  NAME.jpg  KIND  [setting=value ...]
    python3 scripts/photo_style.py  small  NAME.jpg

  SOURCE     the photo as it was downloaded. It stays outside the repository.
  NAME.jpg   the name of the styled photo. It is written into photos/.
  KIND       what the photo stands for. It gives the colour and the size:
               monitor                     the photo of the month (1640 x 1040)
               europe, north-america, latin-america, asia-pacific, mena, ssa
                                           a region of the Monitor (856 x 536)
               library                     the reading room on the Library's page
                                           (1520 x 880)
               person-talks, person-field, person-commentary
                                           a portrait in that section (920 x 1150)
               person-about                a portrait on an About page, of the editor or of a
                                           member of the Advisory Board, in the colour of the
                                           text (920 x 1150)
  setting    zoom=1.75, ay=.42 (how the photo is cut: 0 is its top, 1 its foot),
             ax=.5 (the same from left to right), gamma=.5 (lighter below 1),
             clahe=3.2 (more contrast in the small parts)

A place gets a fine screen of dots at 45 degrees over a light tint. A person
gets the light tint only, no dots (the editor's decisions 31 and 32 of 23
December 2026). The colours are read from edition.scss, so they are the site's.

THE FIVE RULES for a photo (his decision 8):
  1. Only files of Wikimedia Commons marked public domain, CC0, CC BY or CC BY-SA.
     (A portrait of a guest comes from the guest.)
  2. Places, parliaments and crowds. Never a portrait of a leader.
  3. Under each photo: the author, the licence, a link to the file's page and
     the word "tinted". The pages write this line from the list by themselves.
  4. Every photo has its line in photos/photos.csv: the file, what it shows, the
     author, the licence, the address, the day it was checked and the settings
     it was made with. A photo without a line is not shown.
  5. A photo comes down the same day if anyone objects: delete its line.
A photo tinted from a file under CC BY-SA is itself under CC BY-SA.

THE SMALL FILE (the speed round of 26 December 2026). A photo wider than 1,000
pixels gets a second file beside it, NAME-s.jpg, at half the width and half the
height: each of its pixels is the average of four of the large file. The pages
offer both, and a browser fetches the small one wherever it is enough (a plain
screen, many phones) and the large one on a sharp or a large screen
(scripts/make_front.py, Photos.two_sizes). The small file is made here together
with the photo. The second line above makes it for a photo that is there
already. It has no line of its own in photos/photos.csv: it is the same photo.
scripts/test_photos.js checks that no large photo is without it.
"""

import os
import re
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# kind: (the name of its colour in edition.scss, width, height, a place or a person)
KINDS = {
    "monitor": ("pv-sec-monitor", 820, 520, "place"),
    "europe": ("pv-europe", 428, 268, "place"),
    "north-america": ("pv-north-america", 428, 268, "place"),
    "latin-america": ("pv-latin-america", 428, 268, "place"),
    "asia-pacific": ("pv-asia-pacific", 428, 268, "place"),
    "mena": ("pv-mena", 428, 268, "place"),
    "ssa": ("pv-ssa", 428, 268, "place"),
    "library": ("pv-sec-library", 760, 440, "place"),
    "person-talks": ("pv-sec-talks", 460, 575, "person"),
    "person-field": ("pv-sec-field", 460, 575, "person"),
    "person-commentary": ("pv-sec-commentary", 460, 575, "person"),
    "person-about": ("pv-ink", 460, 575, "person"),
}
# The two looks, as the editor approved them ("it is good now")
PLACE = dict(pitch=3.2, dot=.5, deepk=.78, lightk=.06, under=.5, clahe=2.2, gamma=1.0, ax=.5, ay=.5, zoom=1.0)
PERSON = dict(pitch=3.2, dot=0, deepk=.42, lightk=.05, under=.92, clahe=0, gamma=.9, ax=.5, ay=.2, zoom=1.0)
SCALE = 2       # twice the size on the page, for sharp screens
# How a photo is stored (JPEG): the quality of its light and dark, and of its colour.
# The screen of dots is what makes a place heavy. Stored with less care for the dots
# and all care for the colour it weighs a little over half as much and looks the same;
# with less care for the colour too, patches of blue and red come into the sky
# (27 December 2026, claude/monitor-front-light-section18.md). A portrait has no
# dots and stays at 82.
QUALITY = {"place": (58, 85), "person": (82, 82)}
PAPER = "FCFCFB"
SMALL_FROM = 1000   # a photo wider than this gets its small file


def colour(name):
    with open(os.path.join(ROOT, "edition.scss"), encoding="utf-8") as f:
        m = re.search(r"^\$" + re.escape(name) + r":\s*#([0-9A-Fa-f]{6})", f.read(), re.M)
    if not m:
        sys.exit("photo_style: edition.scss names no colour $%s." % name)
    return m.group(1)


def rgb(code):
    return np.array([int(code[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def cut(photo, w, h, ax, ay, zoom):
    """The photo, scaled to fill w by h and cut to it."""
    high, wide = photo.shape[:2]
    s = max(w / wide, h / high) * zoom
    nw, nh = int(round(wide * s)), int(round(high * s))
    r = cv2.resize(photo, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    x, y = int((nw - w) * ax), int((nh - h) * ay)
    return r[y:y + h, x:x + w]


def styled(photo, code, w, h, pitch, dot, deepk, lightk, under, clahe, gamma, ax, ay, zoom):
    w, h = w * SCALE, h * SCALE
    g = cv2.cvtColor(cut(photo, w, h, ax, ay, zoom), cv2.COLOR_BGR2GRAY)
    if clahe > 0:
        g = cv2.createCLAHE(clipLimit=clahe, tileGridSize=(8, 8)).apply(g)
    g = g.astype(np.float32) / 255
    low, high = np.percentile(g, [1, 99])
    g = np.clip((g - low) / (high - low + 1e-6), 0, 1) ** gamma
    dark = 1 - g
    # the screen of dots, turned by 45 degrees: the darker the place, the larger the dot
    p = pitch * SCALE
    c = s = np.float32(np.sqrt(.5))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = (xx * c + yy * s) / p, (-xx * s + yy * c) / p
    ru, rv = np.round(u), np.round(v)
    cx, cy = (ru * c - rv * s) * p, (ru * s + rv * c) * p
    at = cv2.remap(cv2.GaussianBlur(dark, (0, 0), p * .45), cx, cy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    away = np.sqrt((u - ru) ** 2 + (v - rv) ** 2) * p
    dots = np.clip((p * .74 * np.sqrt(np.clip(at, 0, 1)) - away) / 1.3 + .5, 0, 1)[..., None]
    # the photo itself, between a deep and a light shade of the colour
    full, paper = rgb(code), rgb(PAPER)
    deep, light = full * deepk, paper * (1 - lightk) + full * lightk
    t = (dark[..., None] ** 1.1) * under
    out = (light * (1 - t) + deep * t) * (1 - dots * dot) + deep * (dots * dot)
    return np.clip(out, 0, 255).astype(np.uint8)[..., ::-1]


def store(name, photo, what):
    """Writes a photo as a JPEG file: light first in rough, then finer ("progressive"),
    so that on a slow line the whole picture stands early."""
    light, tint = QUALITY[what]
    cv2.imwrite(name, photo, [cv2.IMWRITE_JPEG_LUMA_QUALITY, light, cv2.IMWRITE_JPEG_CHROMA_QUALITY, tint,
                              cv2.IMWRITE_JPEG_PROGRESSIVE, 1, cv2.IMWRITE_JPEG_OPTIMIZE, 1])


def small(name, what="place"):
    """Writes photos/NAME-s.jpg, the photo at half its width and height, if the
    photo is wider than SMALL_FROM pixels. Always made from the photo's own
    file, so the two never differ in anything but their size."""
    full = os.path.join(ROOT, "photos", name)
    photo = cv2.imread(full)
    if photo is None:
        sys.exit("photo_style: photos/%s could not be read." % name)
    high, wide = photo.shape[:2]
    if wide <= SMALL_FROM:
        print("photo_style: photos/%s is %d wide and needs no small file." % (name, wide))
        return
    if wide % 2 or high % 2:
        sys.exit("photo_style: photos/%s is %d x %d, which cannot be halved evenly." % (name, wide, high))
    out = full[:-len(".jpg")] + "-s.jpg"
    half = cv2.resize(photo, (wide // 2, high // 2), interpolation=cv2.INTER_AREA)
    store(out, half, what)
    print("photo_style: photos/%s, %d x %d, %d KB, the small file of photos/%s." % (
        os.path.basename(out), wide // 2, high // 2, os.path.getsize(out) // 1024, name))


def main(args):
    if len(args) == 2 and args[0] == "small" and args[1].endswith(".jpg") and not args[1].endswith("-s.jpg"):
        small(os.path.basename(args[1]))
        return
    if len(args) < 3 or args[2] not in KINDS or not args[1].endswith(".jpg") or args[1].endswith("-s.jpg"):
        sys.exit(__doc__)
    source, name, kind = args[0], os.path.basename(args[1]), args[2]
    photo = cv2.imread(source)
    if photo is None:
        sys.exit("photo_style: %s could not be read." % source)
    shade, w, h, what = KINDS[kind]
    settings = dict(PLACE if what == "place" else PERSON)
    own = []
    for a in args[3:]:
        key, _, value = a.partition("=")
        if key not in settings:
            sys.exit("photo_style: there is no setting %s." % key)
        settings[key] = float(value)
        own.append(a)
    out = os.path.join(ROOT, "photos", name)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    store(out, styled(photo, colour(shade), w, h, **settings), what)
    print("photo_style: photos/%s, %d x %d, %d KB, made with \"%s\"." % (
        name, w * SCALE, h * SCALE, os.path.getsize(out) // 1024, " ".join([kind] + own)))
    small(name, what)
    print("photo_style: now give it its line in photos/photos.csv, or the pages will not show it.")


if __name__ == "__main__":
    main(sys.argv[1:])
