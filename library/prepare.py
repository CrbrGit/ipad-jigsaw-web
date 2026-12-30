#!/usr/bin/env python3
"""Turns a folder of pictures into what the jigsaw web app reads.

  prepare.py INPUT OUTPUT           keep watching, look every WATCH_SECONDS (default 60)
  prepare.py INPUT OUTPUT --once    prepare everything, then stop

INPUT/Animals/Red fox.jpg becomes a picture titled "Red fox" in the category Animals. A file "Red fox.json" next to it may
add a title per language, author, source and licence. INPUT is only read. OUTPUT is written completely by this program.
"""
import hashlib
import io
import json
import logging
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
import unicodedata

# About what a picture covers on an 11 inch iPad, in real pixels.
LARGEST, THUMB = 2048, 640
SMALLEST = 800
MOST_PIXELS = 150_000_000
MOST_BYTES = 200_000_000
HEIF = {".heic", ".heif"}
TYPES = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"} | HEIF
# Folder names, in any case and with or without accents, for the categories the app knows. Others keep their own name.
CATEGORIES = {
    "nature": "nature", "animals": "animals", "animaux": "animals", "cities": "cities", "villes": "cities", "art": "art",
    "space": "space", "espace": "space", "food": "food", "cuisine": "food", "nourriture": "food",
}
log = logging.getLogger("library")


def plain(text):
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c)).casefold().strip()


def text(value, most):
    return " ".join(value.split())[:most] if isinstance(value, str) else ""


def title_of(stem):
    """The file name as a title, or nothing for the numbers a camera gives."""
    name = text(stem.replace("_", " "), 120)
    return "" if re.fullmatch(r"(?i)(img|dsc[nf]?|dji|pxl|p|image|photo|screenshot|wp)?[\s\-0-9.()]*(edited|copy)?", name) else name


def details(path):
    """The checked content of the .json file next to a picture."""
    side = path.with_suffix(".json")
    try:
        if side.is_symlink() or side.stat().st_size > 65536:
            return {}
        content = json.loads(side.read_text("utf-8"))
        titles = content.get("title")
        titles = titles if isinstance(titles, dict) else {"en": titles}
        found = {"title": {key: text(titles.get(key), 120) for key in ("en", "fr") if text(titles.get(key), 120)}}
        found |= {key: text(content.get(key), 300) for key in ("author", "source", "license") if text(content.get(key), 300)}
        return found
    except FileNotFoundError:
        return {}
    except (OSError, ValueError, AttributeError) as error:
        log.warning("%s: not usable (%s)", side, error)
        return {}


# Converting, in a process of its own: a broken or huge picture can then never stop the watching.

def convert(source, folder):
    """Writes picture.jpg and thumb.jpg into `folder` and prints their size."""
    from PIL import Image, ImageCms, ImageOps

    Image.MAX_IMAGE_PIXELS = MOST_PIXELS
    if source.suffix.lower() in HEIF:
        decoded = folder / "decoded.jpg"
        subprocess.run(["heif-dec", "-q", "95", str(source), str(decoded)], check=True, stdout=subprocess.DEVNULL)
        source_bytes = decoded.read_bytes()
        decoded.unlink()
    else:
        source_bytes = source.read_bytes()
    image = Image.open(io.BytesIO(source_bytes))
    if image.width * image.height > MOST_PIXELS:
        raise ValueError("too many pixels")
    if max(image.size) < SMALLEST:
        raise ValueError(f"too small, {image.width} x {image.height}")
    if not 1 / 3 <= image.width / image.height <= 3:
        raise ValueError(f"too narrow, {image.width} x {image.height}")
    # Already as the app needs it: kept as it is, so that nothing is lost by compressing twice.
    ready = image.format == "JPEG" and image.mode == "RGB" and max(image.size) <= LARGEST and not set(image.info) - {
        "jfif", "jfif_version", "jfif_unit", "jfif_density", "dpi", "progressive", "progression"}
    profile = image.info.get("icc_profile")
    if image.format == "JPEG":
        image.draft("RGB", (LARGEST, LARGEST))
    image = ImageOps.exif_transpose(image)
    if profile and image.mode == "RGB":
        try:
            image = ImageCms.profileToProfile(image, ImageCms.ImageCmsProfile(io.BytesIO(profile)), ImageCms.createProfile("sRGB"))
        except ImageCms.PyCMSError:
            pass
    if image.mode in ("RGBA", "LA", "PA", "P"):
        image = image.convert("RGBA")
        image = Image.alpha_composite(Image.new("RGBA", image.size, "white"), image)
    image = image.convert("RGB")
    image.thumbnail((LARGEST, LARGEST), Image.Resampling.LANCZOS)
    # Nothing the original carried is kept: a camera also stores the place.
    image.info = {}
    if ready:
        (folder / "picture.jpg").write_bytes(source_bytes)
    else:
        image.save(folder / "picture.jpg", "JPEG", quality=80, optimize=True, progressive=True)
    small = image.copy()
    small.thumbnail((THUMB, THUMB), Image.Resampling.LANCZOS)
    small.save(folder / "thumb.jpg", "JPEG", quality=78, optimize=True, progressive=True)
    print(json.dumps(image.size))


def converted(source, folder):
    run = subprocess.run([sys.executable, "-I", __file__, "--convert", str(source), str(folder)], capture_output=True, text=True, timeout=300)
    if run.returncode:
        raise ValueError((run.stderr.strip().splitlines() or [f"stopped with {run.returncode}, perhaps out of memory"])[-1][:300])
    return json.loads(run.stdout)


class Library:
    def __init__(self, source, target):
        self.source, self.target = source, target
        self.state_file = target / ".state.json"
        for name in ("pictures", "thumbs"):
            (target / name).mkdir(parents=True, exist_ok=True)
        try:
            self.state = json.loads(self.state_file.read_text())
            if self.state.get("format") != 1:
                raise ValueError
        except (OSError, ValueError, AttributeError):
            self.state = {"format": 1, "files": {}, "pictures": {}}
        self.seen = {}

    def write(self, path, data, mode=0o644):
        """Replaces a file in one step, so that nobody ever reads half of one."""
        handle, temporary = tempfile.mkstemp(dir=self.target, prefix=".new-")
        try:
            with os.fdopen(handle, "wb") as file:
                file.write(data)
            os.chmod(temporary, mode)
            os.replace(temporary, path)
        except BaseException:
            pathlib.Path(temporary).unlink(missing_ok=True)
            raise

    def scan(self):
        """All pictures in the input folder, as path: [size, time]."""
        def failed(error):
            raise error
        found = {}
        for folder, folders, files in os.walk(self.source, onerror=failed):
            folders[:] = sorted(f for f in folders if not f.startswith((".", "@", "#")))
            for name in sorted(files):
                path = pathlib.Path(folder, name)
                if name.startswith(".") or path.suffix.lower() not in TYPES or path.is_symlink():
                    continue
                try:
                    info = path.stat()
                except FileNotFoundError:
                    continue
                found[path.relative_to(self.source).as_posix()] = [info.st_size, info.st_mtime_ns]
        return found

    def update(self, settle=True):
        """Looks once. Gives the number of pictures still being copied."""
        found = self.scan()
        files, pictures = self.state["files"], self.state["pictures"]
        if not found and files:
            log.warning("the input folder is empty; nothing is removed, in case it is not mounted")
            return 0
        waiting = [name for name, mark in found.items() if settle and files.get(name, {}).get("mark") != mark and self.seen.get(name) != mark]
        self.seen = found
        # The same for all pictures found together, so that those stay sorted by title.
        self.now = int(time.time())
        last_catalog = time.monotonic()
        for name, mark in found.items():
            if name in waiting or files.get(name, {}).get("mark") == mark:
                continue
            files[name] = {"mark": mark}
            try:
                files[name]["id"] = self.add(self.source / name, mark[0])
                log.info("added %s", name)
            except (OSError, ValueError, subprocess.SubprocessError) as error:
                files[name]["error"] = str(error)
                log.warning("left out %s: %s", name, error)
            if time.monotonic() - last_catalog > 30:
                self.publish(found)
                last_catalog = time.monotonic()
        for name in [name for name in files if name not in found]:
            log.info("removed %s", name)
            del files[name]
        self.publish(found)
        used = {file.get("id") for file in files.values()}
        for key in [key for key in pictures if key not in used]:
            del pictures[key]
        for folder in ("pictures", "thumbs"):
            for path in (self.target / folder).iterdir():
                if path.stem not in pictures:
                    path.unlink()
        self.save()
        return len(waiting)

    def add(self, path, size):
        if size > MOST_BYTES:
            raise ValueError("file too large")
        with path.open("rb") as file:
            digest = hashlib.file_digest(file, "sha256").hexdigest()
        # Named after its content: moving or renaming a picture does not disturb a puzzle in progress.
        key = f"p-{digest[:16]}"
        if key in self.state["pictures"] and all((self.target / f / f"{key}.jpg").exists() for f in ("pictures", "thumbs")):
            return key
        with tempfile.TemporaryDirectory() as folder:
            folder = pathlib.Path(folder)
            width, height = converted(path, folder)
            picture, thumb = (folder / "picture.jpg").read_bytes(), (folder / "thumb.jpg").read_bytes()
        self.write(self.target / "pictures" / f"{key}.jpg", picture)
        self.write(self.target / "thumbs" / f"{key}.jpg", thumb)
        self.state["pictures"][key] = {"width": width, "height": height, "version": hashlib.sha256(picture + thumb).hexdigest()[:10], "added": self.now}
        return key

    def publish(self, found):
        """Writes the list the app reads, if it changed."""
        entries, added = {}, {}
        for name, file in self.state["files"].items():
            key = file.get("id")
            if name not in found or not key or key in entries:
                continue
            path = pathlib.PurePosixPath(name)
            facts = dict(self.state["pictures"][key])
            # Pictures from before this was recorded count as the oldest.
            added[key] = facts.pop("added", 0)
            folder = path.parts[0] if len(path.parts) > 1 else ""
            more = details(self.source / name)
            title = {"en": title_of(path.stem)} if title_of(path.stem) else {}
            entries[key] = {"id": key, "category": CATEGORIES.get(plain(folder), text(folder.replace("_", " "), 40)),
                            **more, "title": title | more.get("title", {}), **facts}
        content = json.dumps({"format": 1, "pictures": [entries[key] for key in sorted(entries, key=lambda k: (-added[k], entries[k]["category"], entries[k]["title"].get("en", ""), k))]},
                             ensure_ascii=False, separators=(",", ":")).encode()
        path = self.target / "catalog.json"
        if not path.exists() or path.read_bytes() != content:
            self.write(path, content)
            log.info("%d pictures published", len(entries))
        self.save()

    def save(self):
        content = json.dumps(self.state, ensure_ascii=False).encode()
        if not self.state_file.exists() or self.state_file.read_bytes() != content:
            self.write(self.state_file, content, 0o600)


def main():
    if len(sys.argv) == 4 and sys.argv[1] == "--convert":
        try:
            return convert(pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3]))
        except Exception as error:
            sys.exit(f"{type(error).__name__}: {error}" if not isinstance(error, ValueError) else str(error))
    if len(sys.argv) not in (3, 4) or sys.argv[3:] not in ([], ["--once"]):
        sys.exit(__doc__)
    logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stdout)
    try:
        library = Library(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
    except PermissionError:
        sys.exit(f"User {os.getuid()} may not write to {sys.argv[2]}: change the owner of that folder, or `user` in compose.yaml")
    if sys.argv[3:]:
        library.update(settle=False)
        return None
    seconds = max(1, int(os.environ.get("WATCH_SECONDS", "60")))
    log.info("watching, every %d seconds", seconds)
    while True:
        try:
            waiting = library.update()
        except OSError as error:
            log.error("cannot read or write: %s", error)
            waiting = 0
        # A picture is taken once it stayed the same for a moment, so never while it is still being copied.
        time.sleep(min(5, seconds) if waiting else seconds)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
