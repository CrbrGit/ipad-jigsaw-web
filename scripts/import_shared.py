#!/usr/bin/env python3
"""Takes texts and test vectors over from the iPad app's repository.

  scripts/import_shared.py ../jigsaw
"""
import json, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
site = root / "site"
shared = pathlib.Path(sys.argv[1]).resolve() / "shared"
(root / "tests" / "vectors.json").write_bytes((shared / "vectors.json").read_bytes())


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
print(f"{len(strings)} texts")
