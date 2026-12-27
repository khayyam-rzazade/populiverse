// The test of the photos' two sizes (the speed round, 26 December 2026,
// claude/site-speed-round-1-section18.md). It runs with node alone, nothing to
// install:
//
//   cd ~/populiverse && node scripts/test_photos.js
//
// A photo wider than 1,000 pixels has a second, small file beside it,
// NAME-s.jpg, at half its width and half its height. The pages offer both, and
// a browser fetches the small one wherever it is enough (scripts/make_front.py,
// Photos.two_sizes). scripts/photo_style.py makes the small file with the
// photo. This test holds the folder photos/ to that:
//
// Part 1. Every photo wider than 1,000 pixels has its small file, at exactly
// half the width and half the height.
//
// Part 2. Every small file has its large photo. A small file left behind after
// its photo was taken down is named.
//
// Part 3. Every photo has its line in photos/photos.csv (rule 4 of
// photo_style.py), and no small file has one: it is the same photo.
//
// Part 4. The two build scripts read a photo's size as this test does, and
// the lines they write for a large photo name the two files with their widths.

"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.dirname(__dirname);
const PHOTOS = path.join(ROOT, "photos");
const SMALL_FROM = 1000;
const failures = [];
function fail(words) { failures.push(words); }

// The width and the height of a JPEG file, read from the file's own head.
function jpegSize(file) {
  const d = fs.readFileSync(file);
  if (d[0] !== 0xFF || d[1] !== 0xD8) return null;
  let at = 2;
  while (at + 9 <= d.length && d[at] === 0xFF) {
    const kind = d[at + 1], size = d.readUInt16BE(at + 2);
    if (kind === 0xC0 || kind === 0xC1 || kind === 0xC2) return [d.readUInt16BE(at + 7), d.readUInt16BE(at + 5)];
    if (kind === 0xDA) return null;
    at += 2 + size;
  }
  return null;
}

const files = fs.readdirSync(PHOTOS).filter((f) => f.endsWith(".jpg")).sort();
const small = files.filter((f) => f.endsWith("-s.jpg"));
const large = files.filter((f) => !f.endsWith("-s.jpg"));
const sizes = {};
files.forEach((f) => {
  sizes[f] = jpegSize(path.join(PHOTOS, f));
  if (!sizes[f]) fail(`photos/${f} is not a JPEG file whose size can be read`);
});

// Part 1
let need = 0;
large.forEach((f) => {
  const s = sizes[f];
  if (!s || s[0] <= SMALL_FROM) return;
  need += 1;
  const little = f.slice(0, -4) + "-s.jpg", t = sizes[little];
  if (!small.includes(little)) { fail(`Part 1: photos/${f} is ${s[0]} wide and has no small file. Make it: python3 scripts/photo_style.py small ${f}`); return; }
  if (!t || t[0] * 2 !== s[0] || t[1] * 2 !== s[1]) fail(`Part 1: photos/${little} is ${t ? t.join(" x ") : "unreadable"}, not half of photos/${f} (${s.join(" x ")})`);
});
console.log(`Part 1: ${large.length} photos, ${need} of them wider than ${SMALL_FROM} pixels, each with its small file at half the size.`);

// Part 2
small.forEach((f) => {
  const big = f.slice(0, -6) + ".jpg";
  if (!large.includes(big)) fail(`Part 2: photos/${f} is the small file of photos/${big}, which is not there`);
  else if (sizes[big] && sizes[big][0] <= SMALL_FROM) fail(`Part 2: photos/${f} is the small file of a photo that is only ${sizes[big][0]} wide and needs none`);
});
console.log(`Part 2: ${small.length} small files, each beside its photo.`);

// Part 3
const listed = fs.readFileSync(path.join(PHOTOS, "photos.csv"), "utf8").split(/\r?\n/).slice(1)
  .map((line) => line.split(",")[0].trim()).filter(Boolean);
large.forEach((f) => { if (!listed.includes(f)) fail(`Part 3: photos/${f} has no line in photos/photos.csv, so no page shows it`); });
small.forEach((f) => { if (listed.includes(f)) fail(`Part 3: photos/photos.csv has a line for the small file ${f}; it needs none`); });
listed.forEach((f) => { if (!files.includes(f)) fail(`Part 3: photos/photos.csv names ${f}, which is not in photos/`); });
console.log(`Part 3: ${listed.length} lines in photos/photos.csv, one for each photo and none for a small file.`);

// Part 4
try {
  const code = [
    "import json, os, sys",
    "sys.path.insert(0, os.path.join(sys.argv[1], 'scripts'))",
    "import make_front as front",
    "photos = front.Photos()",
    "out = {}",
    "for f in sorted(os.listdir(front.path('photos'))):",
    "    if f.endswith('.jpg'):",
    "        out[f] = [front.jpeg_size(front.path('photos', f)), photos.two_sizes({'file': f}, 'NEEDS') if not f.endswith('-s.jpg') else None]",
    "print('RESULT ' + json.dumps(out))",
  ].join("\n");
  // "-B": Python leaves no folder __pycache__ beside the scripts
  const said = execFileSync("python3", ["-B", "-c", code, ROOT], { encoding: "utf8" });
  const got = JSON.parse(said.split("\n").filter((l) => l.startsWith("RESULT "))[0].slice(7));
  let two = 0;
  files.forEach((f) => {
    const [size, line] = got[f] || [];
    if (JSON.stringify(size) !== JSON.stringify(sizes[f])) fail(`Part 4: make_front.py reads photos/${f} as ${JSON.stringify(size)}, this test as ${JSON.stringify(sizes[f])}`);
    if (f.endsWith("-s.jpg")) return;
    const s = sizes[f], little = f.slice(0, -4) + "-s.jpg";
    const wanted = s && s[0] > SMALL_FROM && small.includes(little)
      ? ` srcset="/photos/${little} ${s[0] / 2}w, /photos/${f} ${s[0]}w" sizes="NEEDS"` : "";
    if (line !== wanted) fail(`Part 4: for photos/${f} the build writes [${line}], expected [${wanted}]`);
    if (wanted) two += 1;
  });
  console.log(`Part 4: the build reads every size as this test does, and offers two files for ${two} photos.`);
} catch (err) {
  fail("Part 4: scripts/make_front.py could not be asked (" + String(err.message || err).split("\n")[0] + ")");
}

if (failures.length) {
  console.log("");
  console.log("FAILED: " + failures.length);
  failures.forEach((f) => console.log("  " + f));
  process.exit(1);
}
console.log("All pass");
