# Jigsaw for the web

**Play it: https://crbrgit.github.io/ipad-jigsaw-web/**

The iPad jigsaw as a web app, playable offline from the Home Screen: thousands of free pictures, own photos, 12 to 500 pieces, rotation, hints, gallery of finished puzzles, statistics, backup file. English and French.

No server code, no build step, no libraries. It connects only to its own server and, for the pictures, to GitHub.

| ![A puzzle with three pieces left and a hint](docs/puzzle.jpg) | ![A finished puzzle](docs/finished.jpg) |
|---|---|

See also the [native iPad app](https://github.com/CrbrGit/ipad-jigsaw) and the [colouring app](https://github.com/CrbrGit/ipad-coloring-web).

## Publish

Every push to `main` that passes the tests is published on GitHub Pages. For a server of your own:

Copy the contents of `site/` to any folder of a web server, for example with GitHub Pages. Only two requirements:

- **HTTPS with a certificate the iPad trusts.** Without it Safari refuses the offline part.
- Correct types for `.js` and `.webmanifest` files. In nginx, if the manifest is served as plain data: `types { application/manifest+json webmanifest; }` next to the usual `mime.types`.

On the iPad: open the address in Safari, Share, Add to Home Screen. Open it from the icon while online and wait until Settings shows "Ready to play without internet". Add photos only after that: the Home Screen app and Safari keep separate data.

If the server asks for a password, expect to type it again in the Home Screen app: it does not share Safari's logins.

Everything the player creates stays on the iPad. Deleting the icon deletes it too, so make a backup in Settings now and then. The address must stay the same: data belongs to the address.

## Pictures

The app itself contains none. They come from [ipad-jigsaw-pictures](https://github.com/CrbrGit/ipad-jigsaw-pictures), more than 4,000 of them. The two addresses are fixed in `site/js/addresses.js`, and the policy in `site/index.html` allows no others, so that only a new version of the app can change them. If your server sends a `Content-Security-Policy` of its own, it must allow them too. **[library/README.md](library/README.md) explains how to add pictures or use a library of your own.**

With up to 150 pictures, all are stored on the iPad. With more, only those of puzzles in progress, the 30 opened last and the next 50 puzzles of the day; the others load when opened. Small versions load when they come into view and then stay. Without a connection, the app goes on with what it has.

To publish a new version of the app, copy it over the old one.

## Change

After any change in `site/`, run `scripts/stamp.py`. It gives `site/sw.js` a new version; devices fetch it in the background and use it at the next launch. Files that did not change, and pictures already stored, are not fetched again. Each file is requested under an address that changes with its content, and code is checked before it is stored, so a cache in front of the server (Cloudflare, for example) cannot mix old and new files.

| Part | Where |
|---|---|
| Rules, same as the iPad app's engine | `site/js/engine.js` |
| Table: touch, drawing, speed test | `site/js/board.js`, `pieces.js` |
| Screens | `site/js/pages.js`, `setup.js`, `play.js`, `crop.js` |
| Stored data and backup | `site/js/store.js`, `backup.js` |
| Offline | `site/sw.js`, `site/js/offline.js` |
| Texts only the web version has | `site/js/texts.js` |

All other texts and `tests/vectors.json` come from the [iPad app's repository](https://github.com/CrbrGit/ipad-jigsaw): `scripts/import_shared.py ../jigsaw`. `tests/library/` is a small library for the tests.

`tests/library_test.py` tests the picture library's program. `scripts/test.sh` runs all other tests, `scripts/test.sh engine` only those that need no browser.

Author, source and licence of a picture come from the library and are shown in the app before its puzzle starts, under "About this picture".

## Licence

The code is under the [MIT licence](LICENSE). Pictures are not part of it: each keeps its own licence. Those used by the tests are listed with theirs in `tests/library/catalog.json`.
