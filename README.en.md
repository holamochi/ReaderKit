<h1 align="center">Reader Kit</h1>

<p align="center">
  <b>Read papers in Zotero, with a cat for company.</b><br />
  Translations below each paragraph, answers with page numbers, notes beside the text.
</p>

<p align="center">
  <a href="https://zotero.guzilab.com">Website (Chinese)</a> ·
  <a href="https://github.com/holamochi/ReaderKit/releases/download/reader-kit-v0.4.1/reader-kit.xpi">Download 0.4.1</a> ·
  <a href="plugins/reader-kit/README.en.md">Guide</a> ·
  <a href="plugins/reader-kit/CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/holamochi/ReaderKit/issues">Issues</a> ·
  <a href="README.md">简体中文</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="plugins/reader-kit/docs/reading-dark.webp">
  <img alt="Reading Mode with a German translation below each paragraph and, on the right, a question about the paper with an answer that names the pages" src="plugins/reader-kit/docs/reading.webp">
</picture>

<p align="center"><sub>Translated by Google, answered by Codex. The paper is <a href="https://hal.science/hal-05356724">Ratsimbazafindranahaka et al., 2024</a>, CC BY 4.0.</sub></p>

## What it does

- **Translation.** Appears below each paragraph and continues while you scroll. Google, Microsoft and Volcengine work without a key. You can also use your setup of Translate for Zotero, or a language model.
- **Selected text.** Select a word or a passage and read its translation in the popup, in the size you like. It has a switch of its own.
- **Questions about the paper.** Answers name the pages, and a click takes you there. Use DeepSeek, Qwen, Kimi, OpenAI, Claude and others, or Codex, Claude Code and Ollama on your own computer.
- **A panel for the library.** See what you have read and where you stopped. Give papers a status, stars and remarks, and filter by tag and collection. Zotero syncs all of it.
- **Notes.** Write beside the paper. They are ordinary Zotero notes, can hold quotes with their page, and can be imported from Markdown and exported to it.
- **A clean Reading Mode.** Hides line numbers of manuscripts, joins broken paragraphs, restores missing spaces and enlarges images.
- **A cat.** It lives in the corner of the window, reads along and tells you when an answer is ready.

Every part can be switched off. The [guide](plugins/reader-kit/README.en.md) has the details and the known limits.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="plugins/reader-kit/docs/library-dark.webp">
  <img alt="The panel beside the library: a bar with 8 papers read, 4 being read and 4 unread, then ratings, tags and the progress of the subcollections" src="plugins/reader-kit/docs/library.webp">
</picture>

## Installation

1. [Download reader-kit.xpi](https://github.com/holamochi/ReaderKit/releases/download/reader-kit-v0.4.1/reader-kit.xpi). Keep the extension.
2. In Zotero desktop, open **Tools → Plugins**, click the gear icon, then choose **Install Plugin From File…**.
3. Select the file. Then open a PDF and click the translate button or the cat in the toolbar.

For Zotero 11 and for Zotero 10 from 10.0.11 on. This version was tested with Zotero 11 on macOS, not yet with Zotero 10 or on Windows or Linux.

## Privacy

PDFs are processed on your computer. Text leaves it only when you select it to be translated, click translate or send a question, and goes straight to the service you chose, at first Microsoft for translation, or Google if Zotero is in a language other than English and Simplified Chinese. Selections can wait for a click instead, or not be translated at all. Translations, chats and your encrypted keys stay on your computer. Once a day the plugin asks `zotero.guzilab.com` for a new version, which you can switch off. More under [data and privacy](plugins/reader-kit/README.en.md).

## Development

Source and tests are in [plugins/reader-kit/](plugins/reader-kit/). The [contribution guide](CONTRIBUTING.md) (Chinese) explains how to build, test and release. [Report a problem](https://github.com/holamochi/ReaderKit/issues/new) with what you did, what you expected and what happened.

## License

[MIT License](LICENSE). The [guide](plugins/reader-kit/README.en.md#thanks) names the projects it learned from and uses.
