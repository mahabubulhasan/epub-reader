## epub-reader.md

*   **[High] Missing implementation**: The design requires Playwright browser-test configuration and a browser test suite, but neither exists in the repository.
    *   Design: `spec/designs/epub-reader.md:233` specifies `./playwright.config.ts`; `spec/designs/epub-reader.md:292-309` also requires `./tests/reader.spec.ts` and browser verification of file, library, navigation, removal, text-only, warnings, and recovery flows.
    *   Code: Repository search found no `playwright.config.ts` and no `tests/reader.spec.ts`; the available reader coverage is Vitest in `tests/reader.test.ts`, and Playwright is not configured.
    *   Priority: High because the design's required browser behavior is not covered and can fail in real browser flows despite passing unit tests.
    *   Proposed action: Code change

*   **[Medium] Unexplained deviation**: The design requires the Edge validation record at `./docs/edge-validation.md`, but the validation document is located in `spec/edge-validation.md` and no `docs/edge-validation.md` exists.
    *   Design: `spec/designs/epub-reader.md:292` and `spec/designs/epub-reader.md:309` specify `./docs/edge-validation.md`.
    *   Code: Repository search found `spec/edge-validation.md` and no `docs/edge-validation.md`; `README.md:5` also links to the missing `docs/edge-validation.md` path.
    *   Priority: Medium because the missing path makes setup and validation guidance harder to find, but it does not block the implemented reader itself.
    *   Proposed action: Design correction

## edge-validation.md

No drift detected.
