# Reader Hide Line Numbers

**Make review copies read like normal articles in Zotero's Reading Mode: no margin line numbers, no paragraphs cut to pieces.**

[Changelog](CHANGELOG.md) · [中文](README.md) · [All plugins](../../README.en.md)

Review copies (ACL, ICLR, bioRxiv and others) often number every line in the margin. In Reading Mode those numbers end up inside sentences and even split words.

| Off | On |
| --- | --- |
| remarkable progress in natural lan**027** guage processing | remarkable progress in natural language processing |
| generate tokens se- **042** quentially until | generate tokens sequentially until |

## How it works

1. Zotero keeps PDF coordinates for every character. The plugin looks for a column of numbers that is outside the body text, aligned, and counting up in fixed steps.
2. In a document with several pages, the column has to appear at the same place on at least two of them. Otherwise nothing changes.
3. Line numbers are hidden with a style. Words split at a number are joined, while real hyphens as in `domain-specific` stay.
4. With a column of numbers beside it, plain text can look like a table to Zotero, which then shows an image of the PDF. The plugin shows the text that Zotero has already extracted instead.
5. Real tables and formulas stay images. Only the line numbers at their edge are cut off.
6. References that were run together because of the line numbers are separated by their numbers or their hanging indent.
7. Line numbers often make Zotero split a paragraph, sometimes at every line. The plugin compares the printed page: without an indent, extra spacing or a short line before it, the text runs on in the same paragraph. When a figure, table or footnote stands in the middle of a sentence, the rest of it moves up before it, as Zotero does in ordinary papers.
8. Text that starts like "Table 2 shows" is sometimes taken for a caption. It is shown as text again.
9. In documents with line numbers, headers, footers, page numbers and watermarks that ended up in the text are hidden, too. They are recognised by the same content at the same place on many pages.

The plugin does not change the PDF, your library or existing annotations, and it does not send content anywhere. Turning it off restores the page at once.

## Also improved

- Text copied and highlights created in Reading Mode no longer contain line numbers.
- Find matches phrases that were interrupted by a line number.
- Abstracts and references that were taken for tables can be selected and highlighted, and follow the font and colours of Reading Mode.

## Limits

- Zotero desktop 10.0.x starting at 10.0.11. It relies on internal reader interfaces.
- Reading Mode only. The normal PDF view, the full-text index and the text of saved annotations stay as they are.
- Read Aloud uses Zotero's own extracted text and may still read the numbers.
- Now and then two short paragraphs may be joined by mistake. A sentence with a formula in it keeps its order.
- The saved text of a highlight across a joined place can contain an empty line. Its position is not affected. If a figure, table or footnote stood in between, the highlight in the PDF covers that as well. Highlight both parts separately to avoid it.
- Zotero creates the outline in the sidebar. Watermark text in it stays.
- Text shown in place of an image only has the formatting that Zotero recognised, so italics can be missing.
- When it is unclear whether something is a table, the image stays. A table with very narrow gaps and a number beside every row may still be shown as text.
- If you enable the plugin after using Find or selecting text, some numbers that share a text node with the body stay visible until you reopen Reading Mode.

## Development

Run from the repository root with Node.js 20+ and Python 3.9+.

```sh
node --test plugins/reader-hide-line-numbers/tests/line-numbers.test.cjs
python3 scripts/build.py reader-hide-line-numbers
python3 plugins/reader-hide-line-numbers/tests/make-example.py dist/inline.pdf inline
```

The generator can print `inline` numbers, `every5` lines, numbers in the body font (`samefont`), a separate column (`stack`), references that Zotero takes for a table (`bib`, should become separate text entries) and a real table with a number beside every row (`rows`, should stay an image). The line numbers should be hidden in all of these. `table` (an index column) and `refs` (numbered references) are controls and should not change.
