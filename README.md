# Jigsaw for the web

The iPad jigsaw as a web app, playable offline from the Home Screen: 67 pictures, own photos, 12 to 500 pieces, rotation, hints, gallery of finished puzzles, statistics, backup file. English and French.

No server code, no build step, no libraries, no connection to any other server.

## Publish

Copy the contents of `site/` (about 65 MB) to any folder of a web server. Only two requirements:

- **HTTPS with a certificate the iPad trusts.** Without it Safari refuses the offline part.
- Correct types for `.js` and `.webmanifest` files. In nginx, if the manifest is served as plain data: `types { application/manifest+json webmanifest; }` next to the usual `mime.types`.

On the iPad: open the address in Safari, Share, Add to Home Screen. Open it from the icon while online and wait until Settings shows "Ready to play without internet". Add photos only after that: the Home Screen app and Safari keep separate data.

If the server asks for a password, expect to type it again in the Home Screen app: it does not share Safari's logins.

Everything the player creates stays on the iPad. Deleting the icon deletes it too, so make a backup in Settings now and then. The address must stay the same: data belongs to the address.

## Change

After any change in `site/`, run `scripts/stamp.py`. It gives `site/sw.js` a new version; devices fetch it in the background and use it at the next launch. Pictures already stored are not fetched again. Each file is requested under an address that changes with its content, and code is checked before it is stored, so a cache in front of the server (Cloudflare, for example) cannot mix old and new files.

| Part | Where |
|---|---|
| Rules, same as the iPad app's engine | `site/js/engine.js` |
| Table: touch, drawing, speed test | `site/js/board.js`, `pieces.js` |
| Screens | `site/js/pages.js`, `setup.js`, `play.js`, `crop.js` |
| Stored data and backup | `site/js/store.js`, `backup.js` |
| Offline | `site/sw.js`, `site/js/offline.js` |
| Texts only the web version has | `site/js/texts.js` |

Pictures, their credits and all other texts come from the iPad app's repository: `scripts/import_shared.py ../jigsaw`. `tests/vectors.json` is its `shared/vectors.json`.

`scripts/test.sh` runs the tests, `scripts/test.sh engine` only those that need no browser.

Author, source and licence of every picture are in `site/data/catalog.json` and in the app under Settings, Picture Credits.
