"""Tests the program that prepares pictures. Needs Pillow: python3 tests/library_test.py"""
import importlib.util
import json
import logging
import pathlib
import tempfile
import unittest
import unittest.mock

from PIL import Image

PROGRAM = pathlib.Path(__file__).resolve().parent.parent / "library" / "prepare.py"
spec = importlib.util.spec_from_file_location("prepare", PROGRAM)
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)
logging.disable()


class LibraryTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.input, self.output = pathlib.Path(folder.name, "in"), pathlib.Path(folder.name, "out")
        self.input.mkdir()

    def picture(self, name, colour="red", size=(1000, 700), **options):
        path = self.input / name
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", size, colour).save(path, **options)
        return path

    def run_once(self, settle=False):
        waiting = prepare.Library(self.input, self.output).update(settle)
        return waiting, json.loads((self.output / "catalog.json").read_text())["pictures"]

    def outputs(self):
        return sorted(p.stem for p in (self.output / "pictures").iterdir()), sorted(p.stem for p in (self.output / "thumbs").iterdir())

    def test_folders_and_names(self):
        self.picture("Animaux/Red_fox.jpg")
        self.picture("Family/Summer 2024/Beach.png", "blue")
        self.picture("IMG_1234.jpg", "green")
        self.picture("Family/.hidden.jpg", "white")
        self.picture("Family/@eaDir/Beach.jpg", "white")
        _, entries = self.run_once()
        self.assertEqual({(e["category"], e["title"].get("en")) for e in entries}, {("animals", "Red fox"), ("Family", "Beach"), ("", None)})
        ids = sorted(e["id"] for e in entries)
        self.assertEqual(self.outputs(), (ids, ids))

    def test_details(self):
        path = self.picture("Art/Wave.jpg")
        path.with_suffix(".json").write_text(json.dumps({"title": {"fr": "La Vague", "de": "x"}, "author": " Someone\n", "license": "CC0", "other": 1}))
        _, [entry] = self.run_once()
        self.assertEqual((entry["title"], entry["author"], entry["license"]), ({"en": "Wave", "fr": "La Vague"}, "Someone", "CC0"))
        self.assertNotIn("other", entry)
        path.with_suffix(".json").write_text("[broken")
        self.assertEqual(self.run_once()[1][0]["title"], {"en": "Wave"})

    def test_no_metadata_turned_and_smaller(self):
        exif = Image.Exif()
        exif[0x0112] = 6
        exif[0x010E] = "SECRET-PLACE"
        self.picture("Nature/Big.jpg", size=(4000, 3000), exif=exif, comment=b"SECRET-PLACE")
        _, [entry] = self.run_once()
        self.assertEqual((entry["width"], entry["height"]), (1536, 2048))
        for folder in ("pictures", "thumbs"):
            path = self.output / folder / f"{entry['id']}.jpg"
            self.assertNotIn(b"SECRET", path.read_bytes())
            with Image.open(path) as image:
                self.assertFalse(image.getexif())
                self.assertLess(image.width, image.height)

    def test_ready_pictures_are_kept_as_they_are(self):
        path = self.picture("Nature/Ready.jpg", size=(2000, 1500), quality=82, progressive=True)
        _, [entry] = self.run_once()
        self.assertEqual((self.output / "pictures" / f"{entry['id']}.jpg").read_bytes(), path.read_bytes())

    def test_problems_do_not_stop_the_others(self):
        (self.input / "broken.jpg").write_bytes(b"no picture")
        whole = self.picture("cut.jpg", size=(1600, 1200), quality=95).read_bytes()
        (self.input / "cut.jpg").write_bytes(whole[: len(whole) // 2])
        self.picture("small.jpg", size=(300, 200))
        self.picture("narrow.jpg", size=(4000, 900))
        self.picture("good.jpg", "blue")
        self.assertEqual([e["title"]["en"] for e in self.run_once()[1]], ["good"])
        # Replaced by a good one: tried again.
        self.picture("broken.jpg", "yellow")
        self.assertEqual({e["title"]["en"] for e in self.run_once()[1]}, {"good", "broken"})

    def test_rename_copy_and_remove(self):
        path = self.picture("Nature/One.jpg")
        self.picture("Nature/Two.jpg", "blue")
        first = {e["title"]["en"]: e["id"] for e in self.run_once()[1]}
        path.rename(self.input / "Better name.jpg")
        second = {e["title"]["en"]: e["id"] for e in self.run_once()[1]}
        self.assertEqual(second, {"Better name": first["One"], "Two": first["Two"]})
        (self.input / "Same again.jpg").write_bytes((self.input / "Better name.jpg").read_bytes())
        self.assertEqual(len(self.run_once()[1]), 2)
        (self.input / "Nature/Two.jpg").unlink()
        self.assertEqual({e["id"] for e in self.run_once()[1]}, {first["One"]})
        self.assertEqual(self.outputs(), ([first["One"]], [first["One"]]))

    def test_newest_first(self):
        def titles(at):
            with unittest.mock.patch.object(prepare.time, "time", return_value=at):
                return [e["title"]["en"] for e in self.run_once()[1]]
        self.picture("Nature/B.jpg", "red")
        self.picture("Animals/C.jpg", "blue")
        titles(1000)
        # As written by the version that did not record the time.
        state = self.output / ".state.json"
        old = json.loads(state.read_text())
        for picture in old["pictures"].values():
            del picture["added"]
        state.write_text(json.dumps(old))
        self.assertEqual(titles(2000), ["C", "B"])
        self.picture("Nature/Z.jpg", "green")
        self.picture("Nature/Y.jpg", "yellow")
        self.assertEqual(titles(3000), ["Y", "Z", "C", "B"])
        self.picture("Space/X.jpg", "white")
        (self.input / "Nature/Z.jpg").rename(self.input / "Nature/A.jpg")
        self.assertEqual(titles(4000), ["X", "A", "Y", "C", "B"])
        self.assertNotIn("added", (self.output / "catalog.json").read_text())

    def test_an_empty_folder_removes_nothing(self):
        path = self.picture("One.jpg")
        self.run_once()
        path.unlink()
        self.assertEqual(len(self.run_once()[1]), 1)

    def test_waits_while_a_file_is_copied(self):
        library = prepare.Library(self.input, self.output)
        path = self.picture("One.jpg")
        self.assertEqual(library.update(), 1)
        self.picture("One.jpg", size=(1200, 700))
        self.assertEqual(library.update(), 1)
        self.assertEqual(library.update(), 0)
        self.assertEqual(len(json.loads((self.output / "catalog.json").read_text())["pictures"]), 1)
        before = (self.output / "catalog.json").stat().st_mtime_ns
        library.update()
        self.assertEqual((self.output / "catalog.json").stat().st_mtime_ns, before)
        self.assertTrue(path.exists())


if __name__ == "__main__":
    unittest.main()
