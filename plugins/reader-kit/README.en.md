# <img src="assets/icon.svg" width="28" align="top" alt=""> Reader Kit

**One plugin for reading papers in Zotero: an overview of what you have read, translations below each paragraph and of what you select, questions about the paper, notes while you read, and a Reading Mode that is clean and easy to read.**

[Website (Chinese)](https://zotero.guzilab.com) · [Download](https://github.com/holamochi/ReaderKit/releases/download/reader-kit-v0.4.1/reader-kit.xpi) · [Changelog](CHANGELOG.md) · [中文](README.md) · [Repository](../../README.en.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/reading-dark.webp">
  <img alt="Reading Mode with a German translation below each paragraph and, on the right, a question about the paper with an answer that names the pages" src="docs/reading.webp">
</picture>

<sub>Translated by Google, answered by Codex. The paper is Ratsimbazafindranahaka et al., [Behavioural context of call production in humpback whale calves](https://hal.science/hal-05356724), 2024, CC BY 4.0.</sub>

In Zotero desktop choose **Tools → Plugins → gear icon → Install Plugin From File…** and select the downloaded `.xpi`. Then open a PDF and switch to Reading Mode.

All settings are in one window. Click the arrow beside the cat in the reader toolbar and choose **Settings…**, or use **Tools → Reader Kit Settings…**. Every feature has its own switch. Open papers update at once, and switching one off restores the page. Everything follows the light or dark look of Zotero, and its language. To have it always in Chinese or English, choose one under **Language** in the overview, which changes it at once. The language that papers are translated into is set in the same place and does not depend on it. The plugin does not change the PDF or the annotations you have. Only translation, chat and looking up an institution go online. What you select is sent to be translated at once, which you can change to a click or switch off. Everything else is sent only after you clicked.

## Translation

1. Open a PDF and click the translate button in the reader toolbar. Translations appear below each paragraph and continue while you scroll.
2. Click again to hide them. The small arrow next to the button translates the whole paper, stops, retries and opens the glossary.
3. Rest the pointer on a translation to copy it, translate it again or fold it.

Translation works without any setup. The small arrow lets you change the way at any time:

| Translate with | What to expect |
| --- | --- |
| Microsoft Translator (default if Zotero is in English or Simplified Chinese) | Free, no key, a screen in one or two seconds. Works in mainland China |
| Google Translate (default in other languages) | Free, no key, a screen in two or three seconds. Cannot be reached from mainland China |
| Volcengine Translate | Free, no key. Works in mainland China, a little slower |
| Translate for Zotero | Offered if you have this plugin. Uses the service and key you chose there. Superscripts become plain text and the glossary has no effect |
| A language model | Knows the context and gets more terms right. Uses the service you set up below |

The first three are used through public interfaces made for web pages and browsers. These come without any guarantee and may fail or limit how much you send, so switch to another one if that happens. If you have translated with Google so far, it stays with Google. The plugin protects citations, symbols and addresses from them and corrects a few usual mistakes.

- **Clean text first.** What is sent has no line numbers, whole paragraphs and its spaces back. References and tables are not translated.
- **Citations and superscripts stay.** Citations in a translation can be clicked and show their reference on hover.
- **Glossary.** Write one “term = translation” per line, for this paper or for all. Only paragraphs with a changed term are translated again.
- **Numbers are checked.** If a number of the original is missing, “123?” appears at the end of the paragraph. Other units and orders of magnitude are fine.
- **Its look.** The text size, the line height and the distance to the text are under **Settings → Translation → Look of the paragraphs**.
- **Paid for once.** Translations stay on your computer and are shown again when you reopen the paper.

## Selected text

Select a word or a passage and the popup shows its translation, without a click. This works in the normal PDF view, in Reading Mode and in snapshots, without any setup.

- **Single words.** Google Translate adds how the word is spoken and its other meanings. With Microsoft and Volcengine the dictionary of Youdao does that for translations into Simplified Chinese. A language model says what the word means in this paper.
- **At once or on a click.** What you select is sent to the service at once. Under **Settings → Translation → Selected text** you can choose a button instead. More than 3000 characters wait for a click as well, and for a paper that looks like one under review you are asked first.
- **Who has translated it.** The lower right corner has the mark and the name of the service, and names Youdao for the meanings of a word. Click it for a list of the other services. The one you choose translates at once and from then on. Paragraphs keep their own.
- **Its look.** Click the gear in the popup to open the settings and change the font, the text size, the line height, the letter spacing, the width and the greatest height. The settings show an example that follows the sliders.
- **A service of its own.** It is the one for paragraphs unless you choose another, for example a language model for paragraphs and one of the free services, which are faster, for selections.
- **Add it to the highlight.** Off at first. If you highlight the text after translating it, the translation becomes the comment of the highlight and is synced by Zotero.
- **Together with Translate for Zotero.** Reader Kit steps back whenever the other plugin shows its box in the popup. To use Reader Kit instead, switch that popup off or disable the plugin.

The glossary applies here too, and translations stay on your computer. If you do not need any of this, switch off **Translate what you select**.

## The library panel

Click the cat at the top right of the library. The panel lies on Zotero's item pane, which is there again after another click.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/library-dark.webp">
  <img alt="The panel beside the library: a bar with 8 papers read, 4 being read and 4 unread, then ratings, tags and the progress of the subcollections" src="docs/library.webp">
</picture>

**With nothing selected** it shows how much is read. The cat sits where the read papers end. Click a status, a rating or a tag to narrow down the list of Zotero. Choices can be combined, and the words in the search field count as well.

**Collections within collections.** The overview shows the path to the open collection, and each step leads back up. Below are the subcollections with their progress. **Include below** decides whether the numbers and the list contain what is further down. It is the same switch as **Show Items from Subcollections** in Zotero's menu.

**With one paper selected** you see where to continue, its status, rating, tags and your remark, then authors, institution, venue, year, DOI and collections. Click a value to change it in place. The abstract can be translated. The file can be renamed with Zotero's rule, with undo.

**With several papers selected** you change status, rating and tags of all of them, with undo, or ask about them in one chat.

- **Your own arrangement.** The sliders icon lets you sort and hide everything, and add properties with one choice, several choices, stars or words.
- **Unread needs no mark.** A paper without a status is unread. After ten seconds in the reader it counts as being read, unless you switch that off. Finished is up to you.
- **Papers you read long ago.** On the first start after installing or updating, with ten or more unread papers in My Library, the panel opens once and asks. Mark all of them as read, or only those you have opened in Zotero. Later, **Settings → Library panel → Mark many papers** gives any status to the library or to a collection. Both can be undone, and the date of change stays as it was.
- **Two columns** in the list show the status and the rating. They can be sorted and hidden.
- **PDFs on their own.** A PDF without an entry shows its title, authors, institution, venue, year, DOI and abstract as well. They are read from its first page on this computer. Check them and click **Save as entry**, or just change one of them, and the PDF gets its entry, with undo. Several can be saved at once. Anonymous review copies are marked as such. Nothing is saved by itself, because the reading can be wrong.
- **Institution.** Zotero has no field for it. **Look up** asks [OpenAlex](https://openalex.org) with the DOI, then searches the first page of the PDF.

Status, rating and your own properties are lines in the field Extra, for example `rk.rating: 4/5`. Zotero syncs them, Reader Kit shows them on your other computers, and they stay when you remove the plugin. The status is written as `Read_Status`, as [Zotero Reading List](https://github.com/Dominic-DallOsto/zotero-reading-list) does. The order and the colours are kept on this computer only. A PDF on its own has no field Extra. There the lines are in the note of the file, which is synced as well, and they move to the entry once there is one.

## Language models

Chat needs a language model, and translation can use it as well. Choose a service under **Language model** in the settings window and click **Check**. Codex or Claude Code are offered at once if you are signed in to them on this computer. If it works you see a translated sentence. Skip this if you only want to translate.

| Kind | Services | What you need |
| --- | --- | --- |
| Online | DeepSeek, Qwen, Zhipu GLM, SiliconFlow, Kimi, OpenAI, Claude, OpenRouter, or any other address with the OpenAI format | An API key |
| Programs on your computer | Claude Code, Codex | Installed and signed in, no key |
| Models on your computer | Ollama | A model that can hold a conversation |

For a program the settings show its version, its path and whether it is signed in, and which command to run if it is not. These programs only answer. The plugin switches off their commands, file access and web tools, so that the text of a paper cannot make them do anything else.

## Sidebar

Open it with the cat in the reader toolbar. Drag its edge to change the width. It has pages for the paper, chat and notes, and so has the panel in the library.

**Zoom.** Click in the sidebar and press `⌘ +` or `⌘ −` to make it larger or smaller, and `⌘ 0` for the normal size. On Windows and Linux it is `Ctrl`. After a click in the paper the same keys change the paper. It goes from 70% to 200%, and the settings have a slider as well. For a large size the sidebar gets wider by itself. The panel in the library keeps the width of Zotero's item pane and gets as large as fits.

**Chat.** The paper you open is attached by itself, with its whole text. Answers name the pages, and a click takes you there.

- **Select and ask.** A passage you select in the paper appears in the question box. Just type. To take several passages, click **Ask AI** in the popup to pin each one.
- **Attachments.** Click the name of the paper to send only the pages nearby. The paper clip adds other papers, to compare them, or images, which you can also paste. **Ask AI** on an enlarged image attaches that image.
- **Model and thinking** are chosen below the question. The models of Codex are read from the program itself, with your usual one first.
- **Thinking** is shown before the answer. It closes when the answer begins, and a click opens it again. How much there is depends on the model: DeepSeek and others like it show all of it, Claude a summary, Codex only short points and sometimes nothing. The options can hide it.
- **Drawing.** Answers may include a sketch where it helps. It goes into your note with the answer.
- **The gear** sets the language and length of the answers and wishes that go with every question, and shows which services are ready.

Below each answer you see the model, the pages and the time it took. A long question with much thinking can take several minutes. The chat shows how long it has been thinking. You can stop it, or read another paper meanwhile. A paper can have several chats, all stored on your computer. **History** opens them.

**Notes.** Type `# `, `- `, `1. ` or `> ` to format a line and `$formula$` for a formula. Select text for a toolbar, type `/` at the start of a line for more, or paste an image. Select text in the paper and click **Add to note** to quote it with its page, which leads back to the place. Notes are Zotero notes below the paper, so they are synced and found by search.

Click `···` at the top right of a note to **import and export Markdown**. Each imported file becomes a new note and leaves the others alone. Images beside the file are stored in Zotero, and `![[image]]` and `==highlights==` from Obsidian are understood. Images on the web are not loaded, their links stay. Of the properties between `---` at the top of a file only the title is used. An export puts images into a folder with the name of the file and `.assets`. Citations and highlights become links back to Zotero, colours and underlines are written as HTML, and merged table cells are split.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/notes-dark.webp">
  <img alt="An answer that was added to a note. Its page numbers can be clicked" src="docs/notes.webp">
</picture>

## Reading

- **Restore missing spaces.** Separates English words that run together, using the text layer of the PDF. Only the display changes, so Copy and Find may still see joined words. This comes from Reader Word Spacing, which you no longer need.
- **Show references on hover.** Rest the pointer on a citation or on “Figure 3” to see the reference or the figure.
- **Return to where you stopped.** A paper that you closed in Reading Mode opens there again, at the same place.

## Review copies

Review copies (ACL, ICLR, bioRxiv and others) often number every line in the margin. In Reading Mode those numbers end up inside sentences, split words and can turn a paragraph into one paragraph per line. These features only act where such line numbers are found.

| Off | On |
| --- | --- |
| remarkable progress in natural lan**027** guage processing | remarkable progress in natural language processing |
| generate tokens se- **042** quentially until | generate tokens sequentially until |

- **Hide line numbers.** Finds columns of numbers outside the text that are aligned and count up in fixed steps, using the coordinates in the PDF. They are hidden in the text and cut off the edge of tables and formulas. In longer documents a column has to appear on at least two pages. Copying, new highlights and Find are no longer disturbed either.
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

## The cat

A cat lives in the corner of the window. It reads along, turns pages while you wait for an answer or a translation, celebrates when it is there, and naps when nothing happens. Fast asleep it stops moving to save power. It keeps its place when the sidebar opens, and sits on top of the buttons at its foot. What it covers elsewhere in the panel comes out when you scroll a little. Click to pet it, drag it anywhere, double-click to send it back, right-click to ask or to hide it. Its size, its coat, how lively and talkative it is and when it falls asleep can be set.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/settings-dark.webp">
  <img alt="The settings window with the size and the coat of the cat" src="docs/settings.webp">
</picture>

## Updates

When there is a new version the cat says so and a red dot appears on the cat in the toolbar. **Overview** in the settings window tells you what is new, and you choose **Update**, **Later** or **Skip this version**. You can also have updates installed for you or not check at all. Packages are signed, and one from elsewhere or with other contents is not installed.

## Managing plugins

**Plugins** in the settings window lists all plugins. Switch them on and off, update or remove them, open their settings and see the errors they had since Zotero started. You are told about plugins that are known to do the same as Reader Kit, for example when two of them insert translations. Only the plugins on a short list are recognised, so this does not find every conflict.

## Data and privacy

- **What is sent.** Translation sends the title, the abstract and the paragraphs or the selection to translate. Google, Microsoft and Volcengine only get the text to translate. Chat sends the attached papers (title, authors and text), your highlights and comments in the open one, what you selected and your question. A selection is sent to be translated at once, unless you choose a click for that or switch it off. Chat does not send it before you click Send. Both go only to the service you chose. For translation that is Microsoft at first if Zotero is in English or Simplified Chinese, and Google in other languages. A word you look up with Microsoft or Volcengine also goes to the dictionary of Youdao if it is translated into Simplified Chinese.
- **Papers under review.** Papers with line numbers are usually confidential, so you are asked before their text is sent for the first time. With Ollama on your computer nothing leaves it, and you are not asked.
- **Institutions.** **Look up** sends the DOI of the paper to openalex.org.
- **Where it is kept.** Translations, glossaries, chats and reading places are in `reader-kit.sqlite` in the Zotero data directory, which is not part of Zotero sync. Notes are ordinary Zotero notes. What you set in the library panel is in the field Extra of the entries, is synced, and appears in the note of a BibTeX export.
- **Keys** are encrypted with the keychain of your system.
- **Checking for updates.** Once a day Reader Kit asks `zotero.guzilab.com` for a new version, or GitHub if that does not answer. The request says nothing about your papers, your account or what you do. The server only sees your IP address. You can switch this off in the settings.

## Limits

- Zotero desktop 11, and 10 from 10.0.11 on. It relies on internal reader interfaces. 0.4.1 was tested on macOS with 11.0. On 10.0.11, everything up to 0.3.1 was tested. For the new parts of 0.4.0 only the interfaces were compared there, and those of 0.4.1 have not been checked. Not tested on Windows or Linux.
- The Reading Mode features work in PDF files only. The normal PDF view, the full-text index, the outline in the sidebar and the text of saved annotations stay as they are. Read Aloud may still read line numbers.
- The library panel steps aside in the trash, in duplicates and in feeds, and when a note is selected, so that Zotero's own pane can be used.
- In Zotero 10 the sidebar is available in tabs of the main window, not for papers in a window of their own. In Zotero 11 every window has it.
- Zotero 11 can show the library in several tabs. Each tab has a filter of its own, which goes when the tab is closed.
- With two views side by side, the translate button works on the one you clicked last. So you can keep the original on one side and the translation on the other.
- Scanned PDFs have no text to translate or to ask about. PDFs with a garbled text layer cannot be translated either. The plugin tells you so.
- Formulas on lines of their own are images and are not translated. Paragraphs translated after you used Find are only found once you reopen Reading Mode.
- For a very long paper, chat takes the beginning and the pages around the current one first, then the rest in order, and shows which pages before you ask. Models on your computer have less room.
- Now and then two short paragraphs may be joined by mistake. A sentence with a formula in it keeps its order.
- The saved text of a highlight across a joined place can contain an empty line. If a figure, table or footnote stood in between, the highlight in the PDF covers that as well. Highlight both parts separately to avoid it.
- Text shown in place of an image only has the formatting that Zotero recognised, so italics can be missing. A table with very narrow gaps and a number beside every row may still be shown as text.
- A click does not enlarge an image while text is selected or an annotation tool is active. A picture that has a low resolution in the PDF does not get sharper.
- If you switch a feature on after using Find or selecting text, some numbers that share a text node with the body stay visible until you reopen Reading Mode.

## Development

Run these in the root folder of the repository with Node.js 20+ and Python 3.9+.

```sh
node --test plugins/reader-kit/tests/*.test.cjs
python3 scripts/build.py reader-kit
python3 plugins/reader-kit/tests/make-example.py dist/inline.pdf inline
```

`bootstrap.js` keeps track of readers and switches. Every feature is a file in `assets/`, and one that fails does not stop the others.

| Part | Files |
| --- | --- |
| Reading Mode | `cleanup.js`, `spacing.js`, `zoom.js`, `citations.js`, `resume.js` |
| Translation | `segments.js` makes clean paragraphs, `translate.js` runs and shows the translation, `selection.js` translates what is selected, `translators.js` holds the ways that need no key, `engines.js` draws the marks of the services |
| Services | `services.js` for online services, `local.js` for programs, `config.js` for the setup, `store.js` for the database and keys |
| Library panel | `marks.js` reads and writes the field Extra and counts, `bulk.js` marks many papers and takes it back, `firstpage.js` reads title and authors from the first page of a PDF, `library.js` connects the library and the list of Zotero, `panel/library.js` draws the pages |
| Sidebar | `sidebar.js` and `paper.js` run in the plugin, `panel/` is a web page without any rights |
| Settings and manager | `settings/` is the settings window, `words.js` decides between Chinese and English, `plugins.js` manages plugins, `popup.js` shows the menus of the toolbar |
| Updates | `updates.js` looks for, checks and installs them, [scripts/sign-update.mjs](../../scripts/sign-update.mjs) signs them |
| The cat | `pet.js` decides what it does, `panel/cat.js` and `panel/cat.css` draw and move it |
| Motion and looks | `panel/motion.js` brings things in and out, `panel/theme.css` has the shared colours, corners and controls. Their rules are at the top of the files |

The example generator knows `inline` (every line numbered), `every5` (every fifth line), `samefont` (same font as the text), `stack` (one column of numbers), `bib` (references taken for a table, which should become separate lines of text) and `rows` (a real table with a number beside every row, which should stay an image). All their line numbers should be hidden. `table` (a table with a number column) and `refs` (numbered references) are controls and should not change.

## Thanks

- [Guzi Assistant](https://github.com/holamochi/Guzi-Assistant) and [Guzi Scholar](https://github.com/holamochi/Guzi-Scholar) (Apache-2.0): formats, undo and Markdown conversion of the note editor. The page about a paper follows the details in Guzi Scholar.
- [Zusia](https://github.com/firekern/zusia) by Andrea Porcelli (MIT): how to find and start programs on this computer, how to dock a column in the main window, and the layout of the chat.
- [ArcMD](https://github.com/Ciao1019/ArcMD) (MIT): when the cat does what follows its beaver. Pictures and code are our own.
- [KaTeX](https://katex.org) (MIT): formulas. [Marked](https://github.com/markedjs/marked) (MIT): reads imported Markdown files. [Phosphor Icons](https://phosphoricons.com) (MIT): icons of the sidebar.
- The marks of Google, Microsoft and Volcengine belong to these companies. They only say which service has made a translation.

Their licences are in [assets/licenses/](assets/licenses/). Translate for Zotero is only called through its public interface if you have it, none of its code is here. How a selection is translated was inspired by it, the code is our own. The translation contains no code of [Bilingual Reader](https://github.com/quillamio/bilingual-reader) (AGPL-3.0). Using it taught us which problems a translation between paragraphs has to solve.
