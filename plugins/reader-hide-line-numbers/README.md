# Reader Hide Line Numbers

**让审阅版论文在 Zotero 阅读模式里读起来像正常文章：去掉页边行号，接回被切断的段落。**

[更新记录](CHANGELOG.md) · [English](README.en.md) · [返回插件目录](../../README.md)

投稿审阅版（ACL、ICLR、bioRxiv 等）常在页边给每行编号。切到阅读模式后，这些数字会插进句子，甚至把单词拆开。

| 关闭 | 开启 |
| --- | --- |
| remarkable progress in natural lan**027** guage processing | remarkable progress in natural language processing |
| generate tokens se- **042** quentially until | generate tokens sequentially until |

## 工作方式

1. 读取 Zotero 为每个字符保存的 PDF 坐标，找出位于正文之外、上下对齐、从上到下按固定步长递增的数字列。
2. 多页文档里，同一位置的数字列至少要在两页出现才会处理。不满足条件就保持原样。
3. 用样式隐藏行号。行号处的单词拆分会接回去，`domain-specific` 这类本来就有的连字符会保留。
4. 正文旁边多了一列行号，Zotero 有时会把它误认成表格，显示成 PDF 截图。插件会换回 Zotero 已经提取的文字。
5. 真正的表格和公式仍显示为截图，插件只裁掉边缘的行号。
6. 参考文献被行号连成一段时，插件按编号或悬挂缩进逐条分开。
7. 行号常让 Zotero 把一段话拆成几段，甚至一行一段。插件对照原版面判断：没有缩进、没有额外行距、上一行也写满了，就把它们接回同一段。句子被图表或脚注隔开时，后半句会提到它们前面，和 Zotero 处理普通论文的方式一致。
8. 以“Table 2 shows”开头的正文有时会被 Zotero 当成表题，插件把它恢复成正文样式。
9. 带行号的文档里，如果页眉、页脚、页码和水印混进了正文，也会一并隐藏。判断依据是同样的内容在多页的同一位置重复出现。

插件不修改 PDF、文献数据和已有批注，也不联网处理内容。停用后立即恢复原样。

## 开启后还会改善什么

- 在阅读模式里复制的文字和新建的高亮，不再带行号。
- 查找可以匹配被行号隔开的词句。
- 被误认成表格的摘要和参考文献可以选中、高亮，也会跟随阅读模式的字体和配色。

## 使用边界

- 支持桌面版 Zotero 10.0.11 及之后的 10.0.x 版本，依赖阅读器内部接口。
- 只作用于阅读模式。普通 PDF 视图、全文索引和已经保存的批注文字不变。
- 朗读直接使用 Zotero 提取的原文，仍可能读出行号。
- 个别本来分开的短段落可能被接在一起。隔着公式的句子保持原来的顺序。
- 跨越两段接缝做高亮时，保存的文字中间可能多一个空行，高亮位置不受影响。如果两段之间原本隔着图表或脚注，PDF 上的高亮会把它们也盖住，需要时请分两次高亮。
- 左侧大纲由 Zotero 生成，其中的水印文字不会消失。
- 截图换成文字后，只保留 Zotero 识别出的格式，斜体可能丢失。
- 判断不了是不是表格时，保留截图。列距很窄、每行又都有行号的表格仍可能被当成文字。
- 使用查找或选中文字之后再启用插件，个别与正文连在一起的行号可能要重新进入阅读模式才会隐藏。

## 开发与复现

在仓库根目录用 Node.js 20+ 和 Python 3.9+ 运行。

```sh
node --test plugins/reader-hide-line-numbers/tests/line-numbers.test.cjs
python3 scripts/build.py reader-hide-line-numbers
python3 plugins/reader-hide-line-numbers/tests/make-example.py dist/inline.pdf inline
```

样例生成器支持 `inline`（逐行编号）、`every5`（每 5 行编号）、`samefont`（与正文同字体）、`stack`（整列数字）、`bib`（被误认成表格的参考文献，应变成逐条的文字）和 `rows`（每行都有行号的真表格，应保持截图），行号都应被隐藏。`table`（表格序号列）和 `refs`（参考文献编号）是对照，应保持不变。
