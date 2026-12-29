# Jigsaw for the web: prototype

One picture, 100 or 500 pieces, playable offline from the iPad's Home Screen. English and French. It is there to find out how smooth a canvas jigsaw is on a real iPad.

No server code, no build step, no libraries, no connection to any other server.

## Publish

Copy the contents of `site/` to any folder of a web server. Only two requirements:

- **HTTPS with a certificate the iPad trusts.** Without it Safari refuses the offline part.
- Correct types for `.js` and `.webmanifest` files. In nginx, if the manifest is served as plain data: `types { application/manifest+json webmanifest; }` next to the usual `mime.types`.

On the iPad: open the address in Safari, Share, Add to Home Screen. Open it once from the icon while online and wait for "Ready to play without internet".

If the server asks for a password, expect to type it again in the Home Screen app: it does not share Safari's logins.

## Change

After any change in `site/`, run `scripts/stamp.py`. It gives `site/sw.js` a new version; devices fetch it in the background and use it at the next launch.

`scripts/test.sh` runs the tests. `site/js/engine.js` is a port of the iPad app's engine and is checked against the same expected results, `tests/vectors.json`.

Photo: Joss Woodhead, CC0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Hallstatt_in_Autumn_(Unsplash).jpg).
