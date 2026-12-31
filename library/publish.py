#!/usr/bin/env python3
"""Brings the pictures repository, which the apps read, in line with a folder of pictures.

  publish.py INPUT              show what would change
  publish.py INPUT --push       prepare new pictures and publish the changes

INPUT is laid out as README.md says. Only new pictures are prepared, here on this computer: the originals, which may tell
where a photo was taken, are never uploaded. PICTURES_REPO may name another repository. Needs git and Python with Pillow.
"""
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import tempfile

import prepare

REPOSITORY = os.environ.get("PICTURES_REPO", "git@github.com:CrbrGit/ipad-jigsaw-pictures.git")
# A push may have at most 2 GB, and all of it has to fit on this computer.
PART = 400


def place(folder, key):
    """The subfolders are there because GitHub wants at most 3,000 files in one."""
    return f"{folder}/{key[2:4]}/{key}.jpg"


def listed(source, known):
    """All usable pictures in the folder: id to path and entry for the list, without what only preparing tells."""
    found = {}
    for folder, folders, files in os.walk(source):
        folders[:] = sorted(f for f in folders if not f.startswith((".", "@", "#")))
        for name in sorted(files):
            path = pathlib.Path(folder, name)
            if name.startswith(".") or path.suffix.lower() not in prepare.TYPES or path.is_symlink():
                continue
            with path.open("rb") as file:
                key = f"p-{hashlib.file_digest(file, 'sha256').hexdigest()[:16]}"
            parts, more = path.relative_to(source).parts, prepare.details(path)
            if key in found:
                continue
            category = parts[0] if len(parts) > 1 else ""
            title = {"en": prepare.title_of(path.stem)} if prepare.title_of(path.stem) else {}
            entry = {"id": key, "category": prepare.CATEGORIES.get(prepare.plain(category), prepare.text(category.replace("_", " "), 40)),
                     **more, "title": title | more.get("title", {})}
            missing = [name for name in ("author", "source", "license") if not entry.get(name)]
            if key not in known and missing:
                sys.exit(f"{path}: its .json file does not give {', '.join(missing)}. Nothing was changed.")
            found[key] = (path, entry)
    return found


def main():
    if len(sys.argv) not in (2, 3) or sys.argv[2:] not in ([], ["--push"]) or not pathlib.Path(sys.argv[1]).is_dir():
        sys.exit(__doc__)
    source = pathlib.Path(sys.argv[1])
    cache = pathlib.Path(os.environ.get("XDG_CACHE_HOME", pathlib.Path.home() / ".cache"))
    cache.mkdir(parents=True, exist_ok=True)
    # Not in /tmp, which may lie in memory. Only the list and the names of the files are fetched.
    with tempfile.TemporaryDirectory(dir=cache, prefix="publish-") as work:
        def git(*arguments, **options):
            return subprocess.run(["git", "-C", work, *arguments], check=True, text=True, **options)
        subprocess.run(["git", "clone", "-q", "--filter=blob:none", "--sparse", REPOSITORY, work], check=True)
        catalog = pathlib.Path(work, "catalog.json")
        old = json.loads(catalog.read_text("utf-8"))["pictures"]
        known = {entry["id"]: entry for entry in old}
        found = listed(source, known)
        new, gone = [key for key in found if key not in known], [key for key in known if key not in found]
        changed = [key for key in known if key in found and any(known[key].get(k) != found[key][1].get(k) for k in ("category", "title", "author", "source", "license"))]
        for word, keys in (("new", new), ("changed", changed), ("removed", gone)):
            print(f"{len(keys)} {word}")
            for key in keys[:20]:
                print("  ", (found[key][1] if key in found else known[key])["title"].get("en", key))
        if not (new or gone or changed) or sys.argv[2:] != ["--push"]:
            return
        if not found or len(gone) > max(20, len(known) // 10):
            sys.exit("That would remove a large part of the library. If you really want this, remove them in smaller steps.")
        identity = subprocess.run(["git", "config", "user.email"], capture_output=True, text=True, cwd=pathlib.Path(__file__).parent).stdout.strip()
        if not identity.endswith("@users.noreply.github.com"):
            sys.exit("Set git's user.email of this repository to your address at users.noreply.github.com: commits are public.")
        git("config", "user.email", identity)
        git("config", "user.name", REPOSITORY.split(":")[-1].split("/")[-2])
        facts = {}
        for start in range(0, len(new), PART):
            for key in new[start:start + PART]:
                with tempfile.TemporaryDirectory(dir=cache) as folder:
                    folder = pathlib.Path(folder)
                    try:
                        width, height = prepare.converted(found[key][0], folder)
                    except (OSError, ValueError, subprocess.SubprocessError) as error:
                        print(f"left out {found[key][0]}: {error}")
                        continue
                    files = {"pictures": (folder / "picture.jpg").read_bytes(), "thumbs": (folder / "thumb.jpg").read_bytes()}
                for name, content in files.items():
                    path = pathlib.Path(work, place(name, key))
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(content)
                    git("add", "--sparse", place(name, key))
                    path.unlink()
                facts[key] = {"width": width, "height": height, "version": hashlib.sha256(files["pictures"] + files["thumbs"]).hexdigest()[:10]}
            if start + PART < len(new):
                git("commit", "-qm", "Add pictures")
                git("push", "-q")
        if gone:
            git("rm", "-q", "--sparse", "--cached", *(place(name, key) for key in gone for name in ("pictures", "thumbs")))
        # New ones first, sorted by category and title. The others keep their order.
        first = sorted(facts, key=lambda key: (found[key][1]["category"], found[key][1]["title"].get("en", ""), key))
        entries = [{**found[key][1], **facts[key]} for key in first]
        entries += [{**found[key][1], **{k: known[key][k] for k in ("width", "height", "version")}} for key in known if key in found]
        catalog.write_text(json.dumps({"format": 1, "pictures": entries}, ensure_ascii=False, separators=(",", ":")), "utf-8")
        # Last, so that the list never names a picture that is not there yet.
        git("add", "catalog.json")
        git("commit", "-qm", f"{len(first)} new pictures, {len(changed)} changed, {len(gone)} removed")
        git("push", "-q")
        print(f"published: {len(entries)} pictures. The apps see them in a few minutes.")


if __name__ == "__main__":
    main()
