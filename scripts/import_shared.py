#!/usr/bin/env python3
"""Takes pictures, catalog and texts over from the iPad app's repository.

  scripts/import_shared.py ../jigsaw

Pictures are made smaller for the web and lose all metadata. Unchanged ones are kept as they are.
"""
import hashlib, io, json, pathlib, sys
from PIL import Image

# LARGEST as in library/prepare.py.
LARGEST, QUALITY, THUMB = 2048, 80, 640
root = pathlib.Path(__file__).resolve().parent.parent
site = root / "site"
shared = pathlib.Path(sys.argv[1]).resolve() / "shared"
index_path = root / "scripts" / "imported.json"
index = json.loads(index_path.read_text()) if index_path.exists() else {}


def jpeg(image, size, quality):
    copy = image.copy()
    copy.thumbnail((size, size), Image.LANCZOS)
    copy.info = {}
    out = io.BytesIO()
    copy.save(out, "JPEG", quality=quality, optimize=True, progressive=True)
    return out.getvalue(), copy.size


catalog = []
for entry in json.loads((shared / "catalog.json").read_text())["pictures"]:
    source = (shared / "pictures" / entry["file"]).read_bytes()
    digest = hashlib.sha256(source).hexdigest()
    picture, thumb = site / "pictures" / f"{entry['id']}.jpg", site / "thumbs" / f"{entry['id']}.jpg"
    if index.get(entry["id"], {}).get("source") != digest or index[entry["id"]].get("made") != [LARGEST, QUALITY] or not picture.exists() or not thumb.exists():
        image = Image.open(io.BytesIO(source)).convert("RGB")
        data, size = jpeg(image, LARGEST, QUALITY)
        picture.write_bytes(data)
        thumb.write_bytes(jpeg(image, THUMB, 78)[0])
        index[entry["id"]] = {"source": digest, "made": [LARGEST, QUALITY], "size": size, "version": hashlib.sha256(data).hexdigest()[:10]}
    known = index[entry["id"]]
    catalog.append({key: entry[key] for key in ("id", "category", "title", "author", "source", "license")}
                   | {"width": known["size"][0], "height": known["size"][1], "version": known["version"]})
ids = {entry["id"] for entry in catalog}
for folder in ("pictures", "thumbs"):
    for path in (site / folder).glob("*.jpg"):
        if path.stem not in ids:
            path.unlink()
index = {key: index[key] for key in sorted(ids)}
index_path.write_text(json.dumps(index, indent=1) + "\n")
(site / "data" / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=1) + "\n")


def value(entry, language, key):
    local = entry.get("localizations", {}).get(language)
    if local is None:
        return key
    if "stringUnit" in local:
        return local["stringUnit"]["value"]
    return {form: unit["stringUnit"]["value"] for form, unit in local["variations"]["plural"].items()}


strings = json.loads((shared / "Localizable.xcstrings").read_text())["strings"]
texts = {language: {key: value(entry, language, key) for key, entry in strings.items()} for language in ("en", "fr")}
(site / "js" / "app-texts.js").write_text(
    "// Written by scripts/import_shared.py from the iPad app's translations. Do not edit.\n"
    f"export default {json.dumps(texts, ensure_ascii=False, indent=1)};\n")
total = sum(p.stat().st_size for p in (site / "pictures").glob("*.jpg")) / 1e6
print(f"{len(catalog)} pictures, {total:.0f} MB; thumbnails {sum(p.stat().st_size for p in (site / 'thumbs').glob('*.jpg')) / 1e6:.1f} MB; {len(strings)} texts")
