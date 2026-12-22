# <img src="assets/icon.svg" width="28" align="top" alt=""> Reader Patches · 阅读补丁

**给 Zotero 阅读模式打补丁：去掉行号，接回断句，让图注回到图旁边，点一下图片就能放大。**

[下载安装包](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-patches-v0.1.0/reader-patches.xpi) · [更新记录](CHANGELOG.md) · [English](README.en.md) · [返回插件目录](../../README.md)

![设置页](docs/settings.zh-CN.png)

在 Zotero 桌面版的「工具 → 插件 → 齿轮 → 从文件安装插件…」里选择下载的 `.xpi`，打开 PDF 并切换到阅读模式即可。

每个功能都可以在「设置 → 阅读补丁」里单独开关，已打开的论文会立即更新，关闭后恢复原样。处理都在本机完成，不修改 PDF、文献数据和批注，也不上传内容。Zotero 检查更新时会访问 GitHub。

## 审阅稿

投稿审阅版（ACL、ICLR、bioRxiv 等）常在页边给每行编号。切到阅读模式后，这些数字会插进句子，拆开单词，还会让一段话变成一行一段。以下功能只在检测到这种行号时生效。

| 关闭 | 开启 |
| --- | --- |
| remarkable progress in natural lan**027** guage processing | remarkable progress in natural language processing |
| generate tokens se- **042** quentially until | generate tokens sequentially until |

- **隐藏行号**：按 PDF 坐标找出正文之外、上下对齐、按固定步长递增的数字列，从文字里隐藏，并从表格和公式的图片边缘裁掉。多页文档里，同一位置至少两页都有才会处理。复制、新建高亮和查找也不再受行号影响。
- **接回被切断的段落**：对照原版面，没有缩进、没有额外行距、上一行也写满了，就接回同一段。句子被图表或脚注隔开时，后半句会提到它们前面。连在一起的参考文献会逐条分开。
- **把误认成表格的正文还原成文字**：摘要和参考文献旁边多了一列行号，可能被当成表格显示成截图，插件换回 Zotero 已经提取的文字。真正的表格仍是图片。
- **隐藏重复的页眉、页码和水印**：只处理在多页同一位置重复出现的内容。

## 图和表

- **让图注紧跟对应的图表**：Zotero 逐栏读取页面，图和图注有时会被隔开好几段。插件按它们在 PDF 上的位置重新配对，把图注移回图的旁边。“Table 2 shows…”这类被当成表题的正文也会恢复正文样式。
- **点击图片放大**：图片、表格和公式都可以。

| 操作 | 效果 |
| --- | --- |
| 点击图片 | 放大到整个阅读窗口，并从 PDF 重绘更清晰的版本 |
| `Esc`，或点击图片以外的地方 | 关闭，回到原来的阅读位置 |
| 再点一下图片 | 以点击处为中心继续放大，再点一次还原 |
| 双指张合，或 `Ctrl` / `Cmd` 加滚轮，或 `+` `-` `0` | 缩放、还原 |
| 拖动，或双指滑动 | 移动放大后的图片 |

## 使用边界

- 支持桌面版 Zotero 10.0.11 及之后的 10.0.x 版本，依赖阅读器内部接口。
- 只作用于 PDF 的阅读模式。普通 PDF 视图、全文索引、左侧大纲和已经保存的批注文字不变，朗读仍可能读出行号。
- 个别本来分开的短段落可能被接在一起。隔着公式的句子保持原来的顺序。
- 跨越两段接缝做高亮时，保存的文字中间可能多一个空行。如果两段之间原本隔着图表或脚注，PDF 上的高亮会把它们也盖住，需要时请分两次高亮。
- 截图换成文字后，只保留 Zotero 识别出的格式，斜体可能丢失。列距很窄、每行又都有行号的表格仍可能被当成文字。
- 选中了文字，或正在使用批注工具时，点击图片不会放大。PDF 里本身分辨率低的图，放大后也不会更清楚。
- 使用查找或选中文字之后再打开开关，个别与正文连在一起的行号可能要重新进入阅读模式才会隐藏。

## 开发与复现

在仓库根目录用 Node.js 20+ 和 Python 3.9+ 运行。

```sh
node --test plugins/reader-patches/tests/*.test.cjs
python3 scripts/build.py reader-patches
python3 plugins/reader-patches/tests/make-example.py dist/inline.pdf inline
```

`bootstrap.js` 负责跟踪阅读器和开关，`assets/cleanup.js` 整理文字和图注，`assets/zoom.js` 负责放大图片，`assets/settings.*` 是设置页。

样例生成器支持 `inline`（逐行编号）、`every5`（每 5 行编号）、`samefont`（与正文同字体）、`stack`（整列数字）、`bib`（被误认成表格的参考文献，应变成逐条的文字）和 `rows`（每行都有行号的真表格，应保持图片），行号都应被隐藏。`table`（表格序号列）和 `refs`（参考文献编号）是对照，应保持不变。
