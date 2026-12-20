# Reader Word Spacing

**Restore visible gaps between English words in Zotero PDF Reading Mode.**

[Download the XPI](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-word-spacing-v1.0.1/reader-word-spacing.xpi) · [Changelog](CHANGELOG.md) · [简体中文](README.md) · [All plugins](../../README.en.md)

## Try it

In Zotero desktop, choose **Tools → Plugins → gear icon → Install Plugin From File…** and select the downloaded `.xpi`. Open the [sample PDF](docs/example.pdf), switch to Reading Mode and look at the spaces around *river*.

| Off | On |
| --- | --- |
| ![Italic words touch the neighboring words](docs/before.png) | ![Gaps restored around the same words](docs/after.png) |

The screenshots include test highlights. The PDF itself contains no annotations. Disable the plugin to restore the original view. Reopen Reading Mode if the view needs refreshing.

## How it works

1. Read explicit space items from the ordinary PDF.js text layer. Exclude obvious column gaps, rotated text and mismatched baselines.
2. Locate both sides of each possible word boundary on the same page. Expand the context on repeated phrases and skip ambiguous matches.
3. Insert empty inline elements with a CSS space. This keeps the text content and character offsets intact. Disabling the plugin removes those elements.

For documents over 60 pages, the plugin starts within three pages of the current page and processes other areas as you scroll. All document processing happens locally. Zotero contacts GitHub for plugin updates.

## Limits

- Targets Zotero desktop 10.0.x starting at 10.0.11. Tested on macOS with Zotero 10.0.11. The plugin relies on internal reader interfaces.
- **Only the visual spacing changes.** Copy, Find, Read Aloud, translation tools and AI assistants may still receive joined words. The plugin does not rewrite PDFs, the full-text index, annotations or translations.
- Missing text layers, ambiguous context, short fragments and paragraphs spanning multiple pages can leave gaps unresolved. Tables, formulas and code are outside the intended scope.
- The plugin may skip a paragraph containing a selection or a remembered caret. After Find indexes the document, new corrections pause in that view to protect search positions. Reopen Reading Mode to resume.

## Development

Run these commands at the repository root with Node.js 20+ and Python 3.9+.

```sh
node --test plugins/reader-word-spacing/tests/spacing.test.cjs
python3 scripts/build.py reader-word-spacing
python3 plugins/reader-word-spacing/tests/make-example.py dist/long.pdf 65
```

Open the long fixture, enter Reading Mode and jump to page 54. Check the italic word boundaries, then use Find and navigate between matches. With the short fixture, highlight a few words and check that disabling and re-enabling the plugin preserves their positions.
