# <img src="assets/icon.svg" width="28" align="top" alt=""> Reader Kit

**A better Reading Mode for Zotero: translations below each paragraph, no line numbers, no broken sentences, no missing spaces, captions beside their figure, and images that open with a click.**

[Download](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-kit-v0.2.0/reader-kit.xpi) · [Changelog](CHANGELOG.md) · [中文](README.md) · [All plugins](../../README.en.md)

![Settings](docs/settings.png)

In Zotero desktop choose **Tools → Plugins → gear icon → Install Plugin From File…** and select the downloaded `.xpi`. Then open a PDF and switch to Reading Mode.

Every feature has its own switch in **Settings → Reader Kit**. Open papers update at once, and switching one off restores the page. The plugin does not change the PDF, your library or annotations. Apart from translation, everything happens on your computer. Zotero visits GitHub to check for updates.

## Translation

1. In **Settings → Reader Kit** choose a service, enter your API key and click **Check**. If it works you see a translated sentence, and you can pick a model from the list.
2. Open a PDF and click the translate button in the reader toolbar. Translations appear below each paragraph and continue while you scroll.
3. Click again to hide them. The small arrow next to the button translates the whole paper, stops, retries or starts over.

- **Services.** DeepSeek, Qwen, Zhipu GLM, SiliconFlow, Kimi, OpenAI, Claude, OpenRouter, Ollama on your computer, and any other address with the OpenAI format.
- **Clean text first.** What is sent has no line numbers, whole paragraphs and its spaces back. References and tables are not translated.
- **Paid for once.** Translations are kept in `reader-kit.sqlite` in the Zotero data directory and shown again when you reopen the paper. They are not part of Zotero sync.
- **Privacy.** Nothing is sent before you click the button. Then the title, abstract and text of the paper go to the service you chose. For papers with line numbers, which are usually under review, you are asked first. Keys are encrypted with the keychain of your system.

## Text

- **Restore missing spaces.** Separates English words that run together, using the text layer of the PDF. Only the display changes, so Copy and Find may still see joined words. This feature comes from [Reader Word Spacing](../reader-word-spacing/README.en.md), which you no longer need with Reader Kit. While both are installed, only that plugin does the work.

## Review copies

Review copies (ACL, ICLR, bioRxiv and others) often number every line in the margin. In Reading Mode those numbers end up inside sentences, split words and can turn a paragraph into one paragraph per line. These features only act where such line numbers are found.

| Off | On |
| --- | --- |
| remarkable progress in natural lan**027** guage processing | remarkable progress in natural language processing |
| generate tokens se- **042** quentially until | generate tokens sequentially until |

- **Hide line numbers.** Finds columns of numbers outside the text that are aligned and count up in fixed steps, using the coordinates in the PDF. They are hidden in the text and cut off the edge of tables and formulas. In longer documents a column has to appear on at least two pages. Copying, new highlights and Find are free of line numbers, too.
- **Join broken paragraphs.** Without an indent, extra spacing or a short line before it in print, text runs on in the same paragraph. When a figure, table or footnote stands in the middle of a sentence, the rest of it moves up before it. References that were run together are separated.
- **Show text that was taken for a table.** With a column of numbers beside them, abstracts and references can look like a table and appear as an image. The plugin shows the text that Zotero has already extracted. Real tables stay images.
- **Hide repeated headers, page numbers and watermarks.** Only what stands at the same place on many pages.

## Figures and tables

- **Keep captions next to their figure.** Zotero reads a page column by column, so a caption can end up several paragraphs away. The plugin pairs both by their place in the PDF and moves the caption back. Sentences such as "Table 2 shows …" that were taken for a caption look like text again.
- **Enlarge an image with a click.** Works for figures, tables and formulas.

| Action | Result |
| --- | --- |
| Click an image | Opens it over the whole reader, drawn again from the PDF in more detail |
| `Esc`, or a click beside the image | Closes it and returns to the same place in the text |
| Click the image again | Zooms in around the pointer, once more to go back |
| Pinch, `Ctrl` / `Cmd` and the wheel, or `+` `-` `0` | Zooms and resets |
| Drag, or scroll with two fingers | Moves an enlarged image |

## Limits

- Formulas in translated paragraphs are treated as plain text, so superscripts and subscripts can become flat. Paragraphs translated after you used Find are only found once you reopen Reading Mode.
- Scanned PDFs have no text, and PDFs with a garbled text layer cannot be translated. The plugin tells you so.
- Zotero desktop 10.0.x starting at 10.0.11. It relies on internal reader interfaces.
- Reading Mode of PDF files only. The normal PDF view, the full-text index, the outline in the sidebar and the text of saved annotations stay as they are. Read Aloud may still read line numbers.
- Now and then two short paragraphs may be joined by mistake. A sentence with a formula in it keeps its order.
- The saved text of a highlight across a joined place can contain an empty line. If a figure, table or footnote stood in between, the highlight in the PDF covers that as well. Highlight both parts separately to avoid it.
- Text shown in place of an image only has the formatting that Zotero recognised, so italics can be missing. A table with very narrow gaps and a number beside every row may still be shown as text.
- A click does not enlarge an image while text is selected or an annotation tool is active. A picture that has a low resolution in the PDF does not get sharper.
- If you switch a feature on after using Find or selecting text, some numbers that share a text node with the body stay visible until you reopen Reading Mode.

## Development

Run from the repository root with Node.js 20+ and Python 3.9+.

```sh
node --test plugins/reader-kit/tests/*.test.cjs
python3 scripts/build.py reader-kit
python3 plugins/reader-kit/tests/make-example.py dist/inline.pdf inline
```

`bootstrap.js` follows the open readers and the switches, `assets/cleanup.js` repairs text and captions, `assets/zoom.js` enlarges images and `assets/settings.*` is the settings page.

The generator can print `inline` numbers, `every5` lines, numbers in the body font (`samefont`), a separate column (`stack`), references that Zotero takes for a table (`bib`, should become separate text entries) and a real table with a number beside every row (`rows`, should stay an image). The line numbers should be hidden in all of these. `table` (an index column) and `refs` (numbered references) are controls and should not change.
