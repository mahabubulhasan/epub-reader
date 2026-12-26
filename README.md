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
local EPUB to add it to the browser library, or select **Open from URL** and enter a link
to fetch an EPUB directly. URL imports are saved for offline use
like local books. You can also open a link such as
`https://reader.example/?url=https%3A%2F%2Fexample.com%2Fbook.epub`;
encode the EPUB URL as a query parameter, especially if it has its own query
string. The browser address displays the source URL for remote books; that URL
is also stored with the book and sent to the reader host on navigation. Avoid
using or sharing URLs containing private tokens. Local books have no shareable URL.
Search the library by title and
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
restoring bookmarks. Select up to 5,000 characters and use the floating
**Translate** button to open Google Translate in a new tab. The source language
is detected automatically; the target defaults to Bangla (Bengali). Use the
header **Settings** button to choose a different target from a list of common
languages. The choice is saved automatically in browser storage for this site.
Allow pop-ups if the tab does not open. The selected text is sent to Google in the URL
and may appear in browser history; translation requires an internet connection.
Stop Read Aloud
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

The app processes books locally. URL imports connect directly to the remote
host without browser credentials or a referrer; that host must allow cross-origin
requests (CORS). HTTPS pages cannot fetch insecure HTTP URLs in browsers that
block mixed content. The content security policy permits HTTP and HTTPS
connections for URL imports; network safety has not yet been comprehensively
verified. Edge's Read Aloud is a separate
browser feature; its voice services may send text over the network, depending
on the selected voice and Edge configuration.
