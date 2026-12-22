# Reader Image Zoom

**Click an image in Zotero's Reading Mode to enlarge it, press `Esc` to close it.**

[Changelog](CHANGELOG.md) · [中文](README.md) · [All plugins](../../README.en.md)

Reading Mode shows the figures, tables and formulas of a paper as images. They are no wider than the text, so axis labels and small print in tables are often hard to read.

## How to use it

| Action | Result |
| --- | --- |
| Click a figure, table or formula | Enlarge it to the whole reader window |
| `Esc`, or a click beside the image | Close it and return to the same place in the text |
| Click the image again | Zoom in around the pointer, once more to go back |
| Pinch, or `Ctrl` / `Cmd` and the wheel | Zoom continuously |
| `+`, `-`, `0` | Zoom in, zoom out, reset |
| Drag, or scroll with two fingers | Move an enlarged image |

The image appears at once. It is then drawn again from the PDF in more detail, so small print stays sharp.

## Limits

- Zotero desktop 10.0.x starting at 10.0.11. It relies on internal reader interfaces.
- Reading Mode of PDF files only. The normal PDF view does not change.
- A click does nothing while text is selected or an annotation tool is active.
- A picture that has a low resolution in the PDF does not get sharper.
- Together with [Reader Hide Line Numbers](../reader-hide-line-numbers/README.en.md) the enlarged image has no line numbers either.

The plugin does not change the PDF, your library or annotations, and it does not send content anywhere.

## Development

Run from the repository root with Node.js 20+ and Python 3.9+.

```sh
node --test plugins/reader-image-zoom/tests/image-zoom.test.cjs
python3 scripts/build.py reader-image-zoom
```
