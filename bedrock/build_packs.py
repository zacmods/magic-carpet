"""Packs the Zac's Magic Carpet Bedrock add-on.

Usage: python3 build_packs.py <output_dir>
The behavior and resource packs live in bedrock/packs/BP and bedrock/packs/RP (edit them there).
This checks every JSON file and writes Zacs-Magic-Carpet.mcaddon, ready to upload.
"""
import json
import os
import sys
import zipfile

OUT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
PACKS = {"BP": "Zacs Magic Carpet BP", "RP": "Zacs Magic Carpet RP"}

os.makedirs(OUT, exist_ok=True)
addon = os.path.join(OUT, "Zacs-Magic-Carpet.mcaddon")
with zipfile.ZipFile(addon, "w", zipfile.ZIP_DEFLATED) as z:
    for src, name in PACKS.items():
        root_dir = os.path.join(HERE, "packs", src)
        for root, _, names in os.walk(root_dir):
            for n in sorted(names):
                full = os.path.join(root, n)
                if n.endswith(".json"):
                    with open(full) as f:
                        json.load(f)  # stops the build on a broken file
                z.write(full, os.path.join(name, os.path.relpath(full, root_dir)))
print(f"built {addon}")
