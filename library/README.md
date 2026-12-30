# Picture library for the jigsaw

You put pictures into a folder. This small container makes them smaller, removes their hidden information, creates thumbnails and writes the list that the web app and the iPad app read. The web server only delivers the finished files, so nobody notices when the container is not running.

It runs on AMD and ARM, opens no port and has no network access. It only reads your pictures and never changes them.

## Set up

1. Put `Dockerfile`, `compose.yaml` and `prepare.py` into a folder outside the web server's folders.
2. In `compose.yaml`, change the two paths left of the colons:

   | Path | Meaning |
   |---|---|
   | `/srv/jigsaw-pictures` | where you put your pictures |
   | `/var/www/html/puzzle/library` | the result: must be the folder `library` next to the web app's `index.html` |

3. Create both folders before the first start; otherwise Docker creates them for root. The user in `compose.yaml` (1000) must be able to read the first and write the second:

       sudo mkdir -p /srv/jigsaw-pictures /var/www/html/puzzle/library
       sudo chown 1000:1000 /srv/jigsaw-pictures /var/www/html/puzzle/library

4. Start it, in one of two ways:

       # Watch the folder all the time and start again with the server
       docker compose up -d --build

       # Or only when you added something: prepare it, then stop
       docker compose run --rm --build jigsaw-library /input /output --once

   Do not use both at the same moment.

5. Check: `https://<your address>/puzzle/library/catalog.json` must show a list. The apps look for it when they are opened, at most once an hour while they stay open.

With Apache nothing else is needed. If the result should lie elsewhere, use for example `Alias /puzzle/library /srv/jigsaw-library` with a matching `<Directory>` that has `Require all granted`.

## Add pictures

- The first folder is the category, the file name is the title: `Animals/Red fox.jpg`. Folders below that are ignored for the category.
- `Nature`, `Animals`, `Cities`, `Art`, `Space` and `Food` (or `Animaux`, `Villes`, `Espace`, `Cuisine`) are the app's own categories. Any other name, such as `Family`, becomes a new one. Pictures outside a folder appear under "Other".
- The newest pictures come first. Those added together are sorted by category and title.
- Names a camera gives, such as `IMG_1234`, are not shown as titles.
- JPEG, PNG, WebP, TIFF and HEIC, up to 200 MB and 150 megapixels. The longest side must have at least 800 pixels and be at most three times the other one.
- Optional: titles per language and credits, in a file of the same name, `Animals/Red fox.json`:

      {"title": {"en": "Red fox", "fr": "Renard roux"}, "author": "Name", "source": "https://…", "license": "CC0"}

**Whoever can open the app's address can also see these pictures.**

Large pictures get at most 2048 pixels, about 0.5 MB each, plus about 0.06 MB for the thumbnail.

## Rename, replace, remove

- Renaming or moving a picture changes its title or category; puzzles in progress are not disturbed.
- Replacing the content of a file counts as removing the old picture and adding a new one.
- After removing a picture it is no longer offered. Puzzles in progress and results with it stay on the iPad.
- If the input folder is completely empty, nothing is removed, in case it is only not mounted. To really remove everything, stop the container and empty the result folder, including the hidden `.state.json`.

## Update

- **The web app:** unpack the new version over the old one and leave the folder `library` alone. If it got lost, start the container: it makes everything again.
- **The container:** replace its files, keep your paths in `compose.yaml`, and run `docker compose up -d --build`.

## Change the address

- **Web app:** what the player did is stored on the iPad for one address. Create a backup in the app's settings, open the new address, add it to the Home Screen and restore the backup there.
- **iPad app:** the address is built in. Change the GitHub secret `LIBRARY_URL` of the app's repository (with `https://` and a slash at the end), run the workflow `App` with `ipa`, and install the result.

## When something is wrong

`docker compose logs` names every picture that was added or left out, and why.

| Message or effect | Reason |
|---|---|
| `User 1000 may not write to /output` | Owner of the result folder, see step 3 |
| `the input folder is empty; nothing is removed` | Wrong path, or the disk is not mounted |
| `left out …: too small` or `too narrow` | See the limits above |
| `left out …: stopped with -9, perhaps out of memory` | Picture too large for `mem_limit`; raise it or shrink the picture |
| A picture that was left out is not tried again | It is, as soon as the file changes |
| New pictures do not appear in the app | Look at `catalog.json` as in step 5; then close and open the app |

The container looks every 60 seconds (`WATCH_SECONDS`) and takes a file once it stopped changing, so copying large files is safe.
