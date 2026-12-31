# Picture library for the jigsaw

The apps take their pictures from the repository [ipad-jigsaw-pictures](https://github.com/CrbrGit/ipad-jigsaw-pictures): list and small versions through GitHub Pages, full pictures one by one. `publish.py` brings that repository in line with a folder of pictures on your computer.

It makes new pictures smaller, removes their hidden information and creates the small versions **on your computer. The originals, which may tell where a photo was taken, are never uploaded.** It needs git, Python 3.11 or later with Pillow, and `heif-dec` for HEIC files.

    library/publish.py ../my-pictures           # show what would change
    library/publish.py ../my-pictures --push    # publish it

**Everything in the folder becomes public**, and stays in the repository's history even after it is removed from the list. So use only pictures that are free to use, and no family photos: those can be added in the app itself and stay on the iPad.

## The folder

- The first folder is the category, the file name is the title: `Animals/Red fox.jpg`. Folders below that are ignored for the category.
- `Nature`, `Animals`, `Cities`, `Art`, `Space` and `Food` (or `Animaux`, `Villes`, `Espace`, `Cuisine`) are the app's own categories. Any other name becomes a new one. Pictures outside a folder appear under "Other".
- JPEG, PNG, WebP, TIFF and HEIC, up to 200 MB and 150 megapixels. The longest side must have at least 800 pixels and be at most three times the other one.
- A new picture needs a file of the same name with its credits, `Animals/Red fox.json`; titles are optional:

      {"title": {"en": "Red fox", "fr": "Renard roux"}, "author": "Name", "source": "https://…", "license": "CC0"}

New pictures come first in the apps. Full pictures get at most 2048 pixels, about 0.5 MB each, plus 0.06 MB for the small version.

## Rename, replace, remove

- Renaming or moving a picture changes its title or category; puzzles in progress are not disturbed.
- Replacing the content of a file counts as removing the old picture and adding a new one.
- A removed picture is no longer offered. Puzzles in progress and results with it stay on the iPad.
- More than a tenth of the library is never removed at once, in case the wrong folder was given.

## Your own library

For another place, change the two addresses in `site/js/addresses.js` and in the policy at the top of `site/index.html`, for the iPad app in its `project.yml`, and give `publish.py` your repository in `PICTURES_REPO`.

`Dockerfile`, `compose.yaml` and the watching mode of `prepare.py` belong to versions before 1.1, which read the library from the app's own server.
