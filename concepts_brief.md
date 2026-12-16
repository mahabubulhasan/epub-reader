# EPUB Reader for Edge Read Aloud

* **Author:** Mahabubul Hasan
* **Date:** 2026-12-16
* **Status:** Brainstorm complete; feasibility checks and some decisions remain

## Overview

Build a reader hosted on a static server that opens EPUB files from the user's
computer. Its main purpose is to make the book's text available to Microsoft
Edge's Read Aloud feature, which has previously stalled or missed text in other
readers. The reader keeps a local library and helps the user return to a book.

## Analysis

### Edge behavior is the first risk

The desired behavior is for Read Aloud to read the current chapter's text in
order, then stop. Showing only one chapter is a possible approach, not proof
that Edge will stop there: Edge may include other page content, and EPUB table
of contents entries do not always match the book's internal file boundaries.
Test real books and Edge's behavior before choosing how to render chapters.
If stopping cannot be made reliable, warn the user and explain that they must
stop Read Aloud themselves; do not claim the chapter boundary is enforced.

Tables, charts, and figures should remain visible but be skipped when reading
aloud. EPUBs can represent them in different ways, sometimes without clear
labels, so detecting and skipping them without losing surrounding text may not
be reliable. Also consider how a listener will know that material was skipped
and inspect it. Test any speech-specific markup with Edge and assistive
technology; hiding content from one may affect the other.

If Edge cannot skip these elements in the normal view, the agreed fallback is
an explicitly selected text-only reading view, with a way back to the full
chapter. It should omit visual material only when it can identify it safely and
should warn when the result is uncertain. This fallback also needs Edge testing
and does not preserve the full layout on screen while reading.

The user wants to return as close as possible to where listening stopped. It is
not yet known whether a web page can obtain Edge's current Read Aloud position.
If it cannot, a user-set bookmark is a candidate fallback, but it requires
manual action and is not automatic listening progress. The proposed fallback is
to let the user mark a passage and return to it later; do not present a saved
scroll position as if it were the exact spoken position.

### Keeping the library

Store books and positions in browser storage, rather than requiring an
application server. Browser storage has limits and can be cleared or evicted;
it is tied to the site's origin, so moving the site can make the library
inaccessible. Explain these limits and make failed imports or saves visible.
Consider removal, recovery, and a way to move the library before changing the
site's origin. Updates must not corrupt existing books or positions, including
if an update or import is interrupted.

### Safety and practical limits

EPUBs can contain scripts, external resources, large files, or compressed data
that expands substantially. Evaluate existing EPUB libraries rather than
writing a parser from scratch; test safe content isolation and reasonable
processing limits without breaking Read Aloud or important layouts. Keep book
handling local and check network traffic for unintended book-content requests.
Edge's own speech service may have separate network and privacy behavior that
must be checked, not assumed.

The ideal result is a single faithful chapter view that Edge reads in the
desired order, with no server-side book processing. Separating a speech view
from the visual view may help if one view cannot do both, but risks duplicated
or mismatched content and requires testing.

## Goals vs. Non-Goals

* **In-scope goals:**
  * Open a local EPUB using a button or drag and drop.
  * Keep previously opened books in a browser-stored library, preferably with
    cover images.
  * Show the table of contents in a sidebar and restore the reading place as
    accurately as practical.
  * Show complex layouts and diagrams while making the desired text readable by
    Edge, subject to the feasibility checks above.
* **Out-of-scope non-goals:** Not yet agreed; DRM support and cross-device
  syncing have not been decided.

## Alternatives Weighed

* **Existing reader:** Compare existing Edge-compatible EPUB readers before
  committing to a new one. Not evaluated or rejected yet.
* **Single visible view or separate speech view:** A single view avoids
  duplication; a separate view might offer more control but can get out of
  sync and may not work with Edge. Neither has been validated or rejected.
* **Automatic position or manual bookmark:** Automatic listening position is
  preferred if Edge exposes it reliably. A manual bookmark is a possible
  fallback; neither approach has been validated or rejected.

## Key Decisions & Staging for Next Steps

* Host the application on a static server; store books and reading positions in
  browser storage.
* Use Edge's built-in Read Aloud, not a separate speech system.
* Start by testing local book opening, table-of-contents navigation, text order,
  chapter termination, selective skipping, and position restoration in Edge.
  Use representative books with tables, figures, charts, and mixed content.
  Record the Edge version and expected and actual results separately for
  visual layout and speech.
* Validate library storage, quota errors, interrupted imports, and restoration
  after a reload; present actionable errors for unsupported or damaged books.
* Test the agreed text-only fallback if Edge cannot skip visual content while
  keeping it visible. Use a user-set passage bookmark as the fallback if the
  listening position is unavailable.
* If Edge cannot reliably stop at the chapter boundary, warn the user and
  provide instructions for stopping it manually.
* Define supported EPUB types, DRM handling, storage recovery, navigation while
  speech is active, and measurable acceptance criteria before implementation.
