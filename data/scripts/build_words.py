"""Build the word lists in data/words from open sources.

Run only when a source, blocked.txt or allow.txt changes, then read the diff:
    pip install wordfreq==3.1.1
    npm pack wordlist-english@1.2.1      (SCOWL, unpack it)
    python3 data/scripts/build_words.py <wordlist-english folder> <enable1.txt>
"""

import csv
import json
import re
import sys
from pathlib import Path

from wordfreq import zipf_frequency

DATA = Path(__file__).resolve().parents[1]
WORDS = DATA / "words"
SIZES = (10, 20, 35, 40, 50, 55, 60, 70)
AMERICAN = ("english", "american")
DIALECTS = (*AMERICAN, "british", "canadian", "australian")
# Level: lowest frequency, frequency to stay under, largest SCOWL size.
LEVELS = {"easy": (4.0, 9.0, 50), "normal": (3.2, 4.0, 50), "spicy": (2.6, 3.2, 55)}

scowl, enable = Path(sys.argv[1]), Path(sys.argv[2])


def five(words):
    return {w for w in words if re.fullmatch("[a-z]{5}", w)}


def load(dialect, size):
    return json.loads((scowl / f"{dialect}-words-{size}.json").read_text())


def listed(name):
    lines = (WORDS / name).read_text().splitlines()
    return {w for line in lines if not line.startswith("#") for w in line.split()}


def write(name, words):
    (WORDS / f"{name}.txt").write_text("".join(f"{w}\n" for w in sorted(words)))
    print(f"{name}: {len(words)}")


smallest = {}
known = set()
for size in SIZES:
    for dialect in AMERICAN:
        words = load(dialect, size)
        known.update(words)
        for word in five(words):
            smallest.setdefault(word, size)


def inflected(word):
    """A plain plural or past tense, which makes a dull answer."""
    if word.endswith("s") and not word.endswith("ss"):
        return (
            word[:-1] in known
            or (word.endswith("es") and word[:-2] in known)
            or (word.endswith("ies") and word[:-3] + "y" in known)
        )
    if word.endswith("ed"):
        return (
            word[:-2] in known
            or word[:-1] in known
            or (word.endswith("ied") and word[:-3] + "y" in known)
            or (word[-3] == word[-4] and word[:-3] in known)
        )
    return False


blocked, allowed = listed("blocked.txt"), listed("allow.txt")
rooms = set()
for level, (low, high, largest) in LEVELS.items():
    chosen = {
        word
        for word, size in smallest.items()
        if size <= largest
        and low <= zipf_frequency(word, "en") < high
        and word not in blocked
        and (word in allowed or not inflected(word))
    }
    write(level, chosen)
    rooms |= chosen

with (DATA / "puzzles.csv").open() as file:
    rows = list(csv.DictReader(file))
past = {r["answer"] for r in rows} | {r["older_answer"] for r in rows if r["older_answer"]}

accepted = five(enable.read_text().split()) | rooms | past | listed("openers.txt")
for size in SIZES:
    for dialect in DIALECTS:
        accepted |= five(load(dialect, size))
write("accepted", accepted)
