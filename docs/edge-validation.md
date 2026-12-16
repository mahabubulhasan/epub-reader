# Edge validation

Status: incomplete. The prototype is not ready for deployment or untrusted
books. Archive memory bounds, comprehensive sanitization and network checks,
browser-flow tests, and representative complex books remain to be verified.

## Observed

Microsoft Edge 159.0.4402.55 on Windows was tested with an original synthetic
EPUB 3 containing nested contents, two chapters in one file, a continuation
in a second file, a table, and a figure.

* File selection opened the book. Its library entry remained after a reload
  and reopened successfully.
* The full view exposed the table and figure. Text-only view removed them from
  the displayed chapter while retaining nearby prose.
* After confirmation, the second contents entry displayed the second chapter
  and its continuation. A nested target initially failed because sanitization
  removed its ID; the mapping was fixed and regression-tested.
* Read Aloud was started in text-only view. Edge reported audio playing and
  highlighted text in the second chapter. This does not establish that every
  passage was read in order or that playback stopped at the chapter boundary.
* A separate local HTML probe showed Edge highlighting a footer after the
  chapter. Marking visual content `aria-hidden` also removed it from the
  accessibility tree. Stop Read Aloud manually; use text-only view to omit
  identified visual material without hiding it from full view.

Bookmarks, complete spoken order, chapter-end stopping in the app, complex
layouts, speech-service network traffic, and all required Edge scenarios have
not been fully checked. No conclusion about exact spoken-position access is
claimed from these observations.

## Manual procedure

With an original test EPUB, open it in Edge, confirm its contents and chapter
boundaries, select a passage, and press Ctrl+Shift+U to start Read Aloud. Stop
or close Read Aloud manually before switching chapters or views. Compare spoken
order with visible prose in both full and text-only views; verify that visual
content remains accessible in full view. Mark a passage, reload, reopen the
book, and check that the correct selection returns. Repeat with representative
EPUB 2 and 3 files, including complex layouts, and independently inspect
application and Edge speech-service network activity.
