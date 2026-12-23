<h1 align="center">Awesome Zotero Plugin</h1>

<p align="center">
  <b>Plugins that make reading papers in Zotero easier.</b><br />
  Translations below each paragraph, answers with page numbers, notes beside the text, and a cat that reads along.
</p>

<p align="center">
  <a href="#plugins">Plugins</a> ·
  <a href="#installation">Installation</a> ·
  <a href="upstream/README.en.md">Upstream contributions</a> ·
  <a href="https://github.com/holamochi/awesome-zotero-plugin/releases">Releases</a> ·
  <a href="https://github.com/holamochi/awesome-zotero-plugin/issues">Issues</a> ·
  <a href="README.md">简体中文</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="plugins/reader-kit/docs/reading-dark.webp">
  <img alt="Reading Mode with a German translation below each paragraph and, on the right, a question about the paper with an answer that names the pages" src="plugins/reader-kit/docs/reading.webp">
</picture>

<p align="center"><sub><a href="plugins/reader-kit/README.en.md">Reader Kit</a> translates without a key and names the pages in its answers. The paper is <a href="https://hal.science/hal-05356724">Ratsimbazafindranahaka et al., 2024</a>, CC BY 4.0.</sub></p>

## Plugins

Each plugin has its own download, version and update feed. Install only the ones you need.

| Plugin | What it does | Compatibility | Download |
| --- | --- | --- | --- |
| <img src="plugins/reader-kit/assets/icon.svg" width="20" align="top" alt=""> [Reader Kit](plugins/reader-kit/README.en.md) | All in one for reading papers: translations below each paragraph, questions about the paper, notes, a clean Reading Mode and a manager for all plugins. Every feature has its own switch | Zotero desktop 10.0.x, starting at 10.0.11 | [Download 0.2.0](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-kit-v0.2.0/reader-kit.xpi) |
| [Reader Word Spacing](plugins/reader-word-spacing/README.en.md) | Only restores visible gaps between English words in Reading Mode. Reader Kit does this as well | Zotero desktop 10.0.x, starting at 10.0.11 | [Download 1.0.1](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-word-spacing-v1.0.1/reader-word-spacing.xpi) |

## Upstream contributions

We also contribute fixes to other Zotero plugins. Follow the pull requests below for the latest decisions or see the [patch archive](upstream/README.en.md) for diffs, base versions and reproduction steps.

| Community plugin | Proposed changes |
| --- | --- |
| [Bilingual Reader](https://github.com/quillamio/bilingual-reader) | [Preserve rates and ranges when PDF text runs into the next word #36](https://github.com/quillamio/bilingual-reader/pull/36) |
| [Zusia](https://github.com/firekern/zusia) | [List and switch models with agents using the older ACP interface #11](https://github.com/firekern/zusia/pull/11) |
| [SideMark](https://github.com/wuok0618/zotero-sidemark) | [Fix false save errors and protect drafts in other views #5](https://github.com/wuok0618/zotero-sidemark/pull/5) · [Make the separate reader pane optional #6](https://github.com/wuok0618/zotero-sidemark/pull/6) |

## Why this collection exists

Small distractions add up over a long paper. Take the words *the river until*. In the original PDF, the spaces are easy to see. Switch to Reading Mode and the italic word can run into its neighbors. Increasing word spacing only widens the spaces that survived extraction.

Reader Word Spacing was written for this. It checks the original PDF text layer for evidence of missing gaps. Translation, chat, notes and a cleaner layout came later, and together they became Reader Kit. Compare the highlighted words in these two views of the same [sample PDF](plugins/reader-word-spacing/docs/example.pdf).

**Plugin off**

![The highlighted words river, tea and bread run into adjacent words.](plugins/reader-word-spacing/docs/before.png)

**Plugin on**

![The words are separated while the highlights stay on river, tea and bread.](plugins/reader-word-spacing/docs/after.png)

<sub>Captured in Zotero 10.0.11 on macOS with a synthetic PDF and test highlights. The correction is visual. Copy, Find and Read Aloud still use the underlying text.</sub>

## Installation

1. Download an `.xpi` from the [plugin table](#plugins). Keep the original extension.
2. In Zotero desktop, open **Tools → Plugins**, click the gear icon, then choose **Install Plugin From File…**.
3. Select the downloaded file. Then open an English PDF and turn on **Reading Mode**. The arrow beside the cat in the reader toolbar opens the settings of Reader Kit.

Disable a plugin in the same window to restore the original view. For manual updates, find the plugin by name on the [Releases page](https://github.com/holamochi/awesome-zotero-plugin/releases) and install its new `.xpi`.

## Privacy

The plugins here process PDFs locally. Only translation and chat in Reader Kit go online: once you click, the text of the paper is sent to the service you chose (Google for translation at first). Your key is stored encrypted on your computer. Zotero contacts GitHub when it checks for plugin updates. Reader Kit also asks `zotero.guzilab.com` for its own new versions, which you can switch off.

## Development

Each directory in [plugins/](plugins/) contains one plugin's source, documentation, tests and changelog. All plugins use the same [build script](scripts/build.py) and publish independent tags and [update feeds](updates/).

Read the [contribution guide](CONTRIBUTING.md) to build or add a plugin. [Report an issue](https://github.com/holamochi/awesome-zotero-plugin/issues/new) with your Zotero version, a short reproduction and what you expected to see.

## Topic / Keywords

Zotero plugins · paper translation · chat with papers · notes · PDF Reading Mode · academic reading

## TL;DR

> Reader Kit is all you need for reading papers. Take Reader Word Spacing if you only want to repair English words that run together.

## Link

[Repository](https://github.com/holamochi/awesome-zotero-plugin) · [All releases](https://github.com/holamochi/awesome-zotero-plugin/releases) · [Zotero](https://www.zotero.org/) · [Zotero plugin directory](https://www.zotero.org/support/plugins)

## License

The original plugins and build tools use the [MIT License](LICENSE). [Upstream patches](upstream/README.en.md#sources-and-licenses) retain their respective project licenses.
