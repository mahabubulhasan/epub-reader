# EPUB Reader for Edge Read Aloud

* **Author:** Mahabubul Hasan
* **Status:** Draft
* **Date:** 2026-12-16

## Overview

Provide a reader served from a static website for people who want to listen to
EPUB books kept on their own computer using Microsoft Edge's Read Aloud.
Previously opened books and reading places remain in browser storage.

## The Problem

Existing reading experiences have sometimes caused Edge Read Aloud to stall or
miss EPUB text. The user also needs to navigate a book, return to a previous
place, and see diagrams and other visual material without having those elements
read aloud. Edge's behavior with these requirements has not yet been verified.

## Goals

* Open a local EPUB through a file button or drag and drop.
* List previously opened books in a browser-stored library, with cover images
  when available.
* Show the book's table of contents in a sidebar and let the user navigate it.
* Restore the reading place as accurately as practical. If Edge does not expose
  listening progress, let the user mark and return to a passage instead.
* Make the current chapter's text available to Edge Read Aloud in the intended
  order, and stop at its end when Edge permits. If stopping is unreliable,
  document how to stop manually.
* Keep tables, charts, and figures visible while Edge skips them when possible.
  If this cannot be achieved in the normal view, offer an optional text-only
  view and a way back to the full chapter. Warn when visual material cannot be
  identified safely.
* Test these behaviors in Edge using representative EPUBs, including books
  with complex layouts, and record observed results.

## Non-Goals

* Processing books on an application server.
* Replacing Edge's built-in Read Aloud with a separate speech system.
* Opening DRM-protected books or restoring the library from an app-generated
  backup. The original EPUB files must be kept for reimport after data loss.
* Synchronizing books or reading positions between devices.

## Open Questions

* Can Edge reliably stop at a chapter boundary and skip visual material without
  hiding it from the visual view or assistive technology?
* Does Edge expose listening position to the page, and can it be restored?
* Do the selected EPUB and cleaning library candidates satisfy the required
  Edge, safety, licensing, and layout tests?

## Technical Plan

The application is a React and TypeScript website built by Vite into static
assets. It runs book
processing in the browser; it has no application API or server-side book
processing. Selecting a file or dropping it onto the page starts the same
import flow.

```text
Local EPUB -> import and validate -> IndexedDB library
                                       |
                                       v
                         book navigation and chapter content
                                       |
                                       v
                       clean content -> reader page -> Edge Read Aloud
                                       |
                                       v
                          saved book and passage position
```

### Library and storage

Store EPUB bytes, available cover images, book metadata, and saved positions
in IndexedDB on the website's origin. Use database transactions to avoid
exposing a partially imported book. Identify duplicate files by their bytes;
reimporting one opens the existing entry and preserves its bookmark. Show a
useful error when a book is
damaged, unsupported, or cannot be saved, including quota failures; do not
silently replace existing library data.

The library lists stored books and opens the selected book. Browser storage can
be cleared or evicted, and changing the site's origin does not move its data.
The interface must not describe it as a permanent backup. After confirmation,
removal deletes the stored copy and position, not the original file. Recovery
after data loss requires reimporting original files and does not restore lost
positions.

### Navigation and rendering

Use the book's top-level table-of-contents entries as chapter boundaries,
including their nested entries. Resolve links to locations in the EPUB reading
order, which may require joining content from multiple internal sections or
splitting one section. The sidebar retains nested navigation. If there is no
usable top-level table of contents, use reading-order sections as a fallback
and tell the user that these boundaries may not match chapters.

Target unprotected EPUB 2 and EPUB 3 books. Investigate epubix to read metadata,
contents, reading order, and book resources, DOMPurify to clean markup, and
PostCSS to parse styles for filtering and scoping. These are candidates, not
validated security guarantees. Clean untrusted chapter content before
inserting it directly into the reader page. Block executable content and
unintended external resource requests, and prevent book styles from changing
application controls. Allow safe resources from the EPUB where practical.
DOMPurify does not sanitize CSS; a separate allowlist must filter and scope it.
Test the complete pipeline against complex books and Edge Read Aloud.

An initial check of epubix 0.2.7 found that it does not retain the manifest
property needed to find an EPUB 3 navigation document. The author chose to
retain epubix and add an adapter for that document. The author also chose a
streaming validation step before epubix. This step must enforce limits across
both archive expansion and repeated reads by epubix: a test archive with one
chapter referenced 30 times made epubix return about 3 MB of chapter text
despite a 200,000-byte archive-expansion limit.

Show the current chapter rather than automatically advancing to the next.
Validate whether Edge reads only the intended chapter and stops at its end.
If it cannot be made reliable, document how to stop Read Aloud manually.
Chapter changes do not require confirmation. Users should stop Edge Read Aloud
before changing chapters; the page must not claim to detect or control playback.

### Read Aloud and position

In the normal view, retain tables, charts, and figures visually while testing
whether Edge can skip them without hiding them from assistive technology or
missing surrounding prose. If that cannot be achieved, offer an explicitly
selected text-only view and a return to the full chapter. Remove visual
material only when it can be identified safely; warn when identification is
uncertain. Validate this fallback in Edge rather than assuming it works.

Investigate whether Edge exposes the spoken position to the page. If it does
not, let the user select and mark a passage and persist a book-specific location in
IndexedDB. Restore that mark on reopening; a scroll position is not evidence
of the exact spoken position. Define a visible fallback for a mark that can no
longer be resolved.

### Feasibility and privacy checks

Before committing to the rendering approach for implementation, test in Edge
with representative books, including chapters with text around tables,
figures, and charts, and with contents entries that cross file boundaries.
Record the Edge version and expected and observed visual, speech, chapter-end,
and position behavior separately. If direct rendering cannot meet the safety
requirements, bring the design back for a decision rather than silently
changing the architecture.

For Read Aloud cases that still miss prose or read it out of order, the author
allows release with a documented limitation and manual
reading instructions. Do not imply that the app can automatically identify
every affected book.

Inspect network activity to verify that the application does not send book
content to the host or load unintended external book resources. Edge's own
speech service may have different network and privacy behavior and must be
checked separately.

## Alternatives Considered

* **Use an existing reader instead of building one:** This could avoid
  maintaining a new application. The author chose to proceed with a custom
  reader without first comparing existing readers; their Edge Read Aloud and
  library capabilities have not been evaluated.
* **Store book files in OPFS and metadata in IndexedDB:** This may suit access
  to large files, but coordinating two stores adds interrupted-import
  recovery work and OPFS requires a supported, secure context. The author
  selected IndexedDB for both files and metadata; the trade-offs are recorded
  here without attributing a specific rationale to that choice.
* **Render chapter content in a sandboxed frame:** A frame adds a browser
  isolation boundary, but may complicate navigation, styling, and Edge Read
  Aloud. The author selected cleaned content in the reader page; this approach
  remains subject to safety and Edge testing.
* **Use internal reading-order sections as the primary chapter boundaries:**
  These are simpler to derive but do not always match chapters. The author
  selected top-level contents entries, with reading-order sections as the
  fallback when those entries are not usable.
* **Use a separate speech view for every book:** A separate view may offer more
  control over spoken content but can differ from the visible chapter. It has
  not been rejected as a fallback; the agreed text-only view is used when the
  normal view cannot meet the skipping requirement.
* **Restore only a manual bookmark:** This does not depend on access to Edge's
  spoken position but requires the user to mark a passage. Automatic position
  remains preferred if it is available and reliable; a bookmark is the
  fallback, not a rejected alternative.

## Detailed Implementation Plan

The following is a design for implementation, not a claim that the selected
libraries or Edge behavior have already passed testing. Do not proceed past a
failed safety gate by weakening it. Return to the author if a candidate cannot
meet the gate.

### Phase 1: Feasibility gates

1. Evaluate epubix against unprotected EPUB 2 and EPUB 3 fixtures, including
   nested contents, fragment links, multiple chapters in one internal file,
   chapters spanning files, covers, and resource paths. Verify that book content
   can be extracted without running it or fetching external resources.
2. Verify that the archive processing path can enforce the chosen 50 MiB
   compressed and 250 MiB total expanded limits even when archive size metadata
   is false. Reject an oversized file before extraction, count actual expanded
   bytes, and stop before retaining data beyond the expanded limit. The author
   approved a bounded temporary decompression chunk for detecting overflow;
   verify and document its bound rather than assuming it.
   If the selected library cannot enforce these limits, stop and seek a new
   dependency decision; a metadata-only check is not sufficient.
3. Test DOMPurify and the PostCSS-based filtering policy with scripts, event
   attributes, unsafe URLs, styles targeting app controls, CSS imports and
   network URLs, and embedded SVG. Verify both sanitization and the absence of
   unintended requests. Do not insert or load a resource before it has passed
   the applicable checks.
4. In Microsoft Edge, test the normal and text-only views for spoken order,
   chapter-end behavior, visual-content skipping, accessibility, and whether
   a page can obtain the actual spoken location. Record the Edge version,
   sample book, actions, and observed outcomes. Verify a known failure is
   clearly documented when applicable.

### Target files

All paths below are relative to the project root. Lock the dependency versions
in the package lockfile after the candidates pass the feasibility gates.

1. `./package.json` and `./package-lock.json` — Define and lock React,
   TypeScript, Vite, the approved EPUB and content-cleaning dependencies,
   Vitest, and Playwright. Provide development, build, unit-test, and
   browser-test commands.
2. `./tsconfig.json`, `./tsconfig.app.json`, and `./tsconfig.node.json` —
   Configure type checking for the application and its tooling.
3. `./vite.config.ts` — Configure the React build, Vitest, and a deployment
   base that also works when the site is hosted under a path prefix.
4. `./playwright.config.ts` — Configure the browser test server and browser
   test settings. Browser automation covers app behavior, not Edge's built-in
   Read Aloud controls.
5. `./index.html` — Provide the app entry point and a restrictive content
   security policy compatible with the approved local resource and style
   handling. Verify the policy in the built app; it supplements rather than
   replaces cleaning.
6. `./.gitignore` — Exclude dependencies, build output, and generated test
   results.
7. `./src/main.tsx` and `./src/App.tsx` — Start the app and coordinate library,
   reading, warnings, and error states. Use
   accessible controls and keep keyboard navigation available.
8. `./src/styles.css` — Style the library, contents sidebar, reader, dialogs,
   and reading modes without allowing book styles to alter app controls.
9. `./src/types.ts` — Define book metadata, chapter boundaries, resource
   references, stored positions, and explicit error types shared by the app.
10. `./src/storage.ts` — Define versioned IndexedDB records for book bytes,
    metadata, covers, and positions. Make imports and confirmed removals
    transactional; preserve existing records on failures. Reject incompatible
    newer schemas rather than overwriting them, and surface blocked upgrades.
11. `./src/epub.ts` — Check input size and archive expansion limits, detect
    known protection indicators, and adapt the validated EPUB library. Compute
    a content hash to identify byte-identical imports. Resolve contents entries
    and fragment anchors into reading-order ranges; include nested entries in
    the current top-level chapter. For missing, invalid, or non-monotonic
    boundaries, use reading-order sections and show the fallback warning.
    Clearly report unsupported or unreadable books.
12. `./src/content.ts` — Implement the tested markup-cleaning and PostCSS
    filtering pipeline. Strip scripts, event handlers, forms, unsafe URL
    schemes, external requests, and unsafe or unscoped CSS. Permit only
    validated book resources and safe style rules; block and report resources
    or rules that cannot be handled safely. Preserve nearby prose when removing
    unsafe or unidentifiable material.
13. `./src/position.ts` — Save a user-selected text passage with its book and
    chapter location and enough surrounding context to resolve it again.
    Restore only an unambiguous match; otherwise show a warning and let the
    user navigate manually. Do not label a scroll position as spoken progress.
    Add automatic spoken-position tracking only if Phase 1 proves Edge exposes
    it reliably.
14. `./src/components/Library.tsx` — Provide the file button, drag-and-drop
    area, book cards with cover fallbacks, reimport behavior, and confirmed
    removal. Make clear that removal affects browser storage, not original
    files.
15. `./src/components/Reader.tsx` — Show the contents sidebar and the cleaned
    current chapter, support nested navigation and the text-only fallback, and
    change chapters without a confirmation. Explain how to start and stop Edge Read
    Aloud and show relevant compatibility and storage warnings.
16. `./tests/fixtures.ts` — Construct small, original EPUB 2 and EPUB 3
    fixtures in test code, including split and joined chapters, nested
    contents, resources, protected or damaged data, and unsafe markup.
17. `./tests/epub.test.ts`, `./tests/content.test.ts`,
    `./tests/storage.test.ts`, and `./tests/position.test.ts` — Cover archive
    limits and malformed metadata; chapter ranges and duplicate imports;
    cleaning and blocked requests; transactional storage failures; and
    successful, missing, and ambiguous bookmark restoration.
18. `./tests/reader.spec.ts` — Use Playwright to cover file selection and drop,
    library persistence after reload, covers and missing-cover fallback,
    contents navigation, removal confirmation, text-only mode, visible
    warnings, and recovery from import or storage errors.
19. `./docs/edge-validation.md` — Record the manual Edge test procedure,
    tested Edge versions, fixture characteristics, actual speech and visual
    results, known limitations, and instructions for manual reading or stopping
    speech. Do not include private book text or reading history.
20. `./README.md` — Explain setup, build, static hosting including URL
    subpaths, local storage and data loss, supported unprotected EPUB versions,
    privacy limitations of Edge speech, manual bookmarking, and test commands.

### Verification

* Run the production build and TypeScript checks; build assets must work from
  the configured static-host path.
* Run all Vitest tests and Playwright browser tests; exercise quota failures,
  interrupted imports, bad archives, unsafe content, and duplicate imports.
* Test the 50 MiB compressed and 250 MiB expanded limits at and above each
  boundary. Verify actual decompression is bounded even when declared archive
  sizes are misleading.
* Manually run the Edge cases in `./docs/edge-validation.md`, including visual
  rendering and speech separately. A failure to read prose in order may be
  released only with the author-approved documented limitation and manual
  reading instructions. Safety failures block release.
* Check the built app's network activity while opening representative books;
  verify the application sends no book content to the host and makes no
  unintended external book-resource requests. Separately document any network
  behavior attributable to Edge's speech service.

## Additional Resources

* [Concepts brief](../../concepts_brief.md)
* [epubix documentation](https://github.com/henacodes/epubix)
* [DOMPurify security goals](https://github.com/cure53/DOMPurify/wiki/Security-Goals-%26-Threat-Model)

*Drafted with EGM*
