# EPUB Reader

This is an unfinished prototype. Do not deploy it or open untrusted EPUBs:
the archive-processing safety gate and full browser validation are incomplete.
See [Edge validation](docs/edge-validation.md).

## Development

Install dependencies with `npm ci`, run locally with `npm run dev`, build with
`npm run build`, and run unit tests with `npm test`. The build in `dist` uses
relative asset paths and can be served by a static host at a site root or under
a path prefix. Opening books requires HTTPS or localhost.

The reader is intended for unprotected EPUB 2 and EPUB 3 files. Open or drop a
local EPUB to add it to the browser library. Search the library by title and
choose 12, 18, 24, 30, or 36 books per page (24 by default). This preference
is saved in the browser for this site. Books are ordered by most
recently opened; pin books to keep them at the top. Previously saved books
without an open date keep their existing order until opened. The reader saves the current
chapter and approximate scroll position for reopening; this is not Edge's
spoken position. Select text and use the floating **Bookmark** button
to save a manual bookmark; this is not Edge's spoken position. Open **Bookmarks**
to view, visit, or remove individual bookmarks, or copy or download all
bookmarks for the current book as Markdown. Clipboard access requires a secure
context and browser permission. The export is for reading or sharing, not
restoring bookmarks. Stop Read Aloud
manually: Edge may continue past a chapter. Full view may read visual material.
Text-only view omits identified
tables, figures, and images; some visual material may not be recognized.

Books and bookmarks are stored in IndexedDB for this browser and site origin.
Clearing browser data, storage eviction, or changing the origin can lose them.
Keep the original EPUBs: there is no automatic backup or cross-device synchronization.
Removing a book from the library does not delete the original file.
Use the header toggle to switch light and dark modes. The choice is saved in
this browser for this site and is lost if site data is cleared. Dark mode
overrides book text and background colors, so some formatting may differ.

The app is installable as a PWA in supported browsers. After the first visit,
use the browser menu to install or add it to the desktop. The service worker
caches the app shell and supports reopening the app offline; imported EPUBs
remain available offline through the browser's IndexedDB library. Each build
versions the app cache, and updates are applied on a later visit or reload
without interrupting an open reader. Existing installations may need an extra
reload for the first update. The hosting CDN may delay updates until its
cached files are refreshed.

The app is designed to process books locally. Its content security policy
allows connections to the app's own origin, but blocks connections to other
origins; network safety has not yet been comprehensively verified. Edge's Read Aloud is a separate
browser feature; its voice services may send text over the network, depending
on the selected voice and Edge configuration.
