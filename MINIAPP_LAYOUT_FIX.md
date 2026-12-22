# AURÉVA mini-app layout fixes

The mini-app now uses one shared outer shell and one content width for Grow, Focus, Protect, Coach and Setup. Section changes only replace the content; they do not change the application width. The shell and content columns both expand to the available viewport width up to the desktop maximum.

## Narrow-view repairs

- The document root is the only vertical scroll owner. `body`, `#app`, `main`, and screen content remain visible-overflow containers, so section changes do not introduce nested vertical scrollbars.
- Removed the stable scrollbar gutter, which could reserve unnecessary blank space at the right edge. Main and screen content use the available width.
- The growth score and `GROWTH POINTS` label remain on one aligned line.
- The OUTSIDE NOW card uses a grid with a flexible text column (`min-width: 0`). At 360px and below, its guidance moves to a full-width row beneath the icon and reading. Normal words wrap at spaces and are not broken into arbitrary fragments.
- Bottom navigation uses five equal columns, compact labels and `white-space: nowrap` for Grow, Focus, Protect, Coach and Setup.
- Task titles receive the available width; the completion/reward badge moves onto a separate row at 360px and below.
- Header subtitle uses ellipsis instead of expanding or clipping the header.

## Verification

Static regression checks verify shell width consistency, scroll ownership, no reserved scrollbar gutter, growth-score wrapping, weather guidance layout and five-tab navigation. The complete extension and backend test suites pass; JavaScript syntax, JSON parsing and all stylesheets parse. A live visual check in Chrome is still required at 320px, 360px, 390px and desktop widths because the automated browser renderer did not produce a reliable screenshot in this environment.
