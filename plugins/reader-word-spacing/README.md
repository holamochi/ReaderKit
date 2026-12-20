# Reader Word Spacing

**让 Zotero 阅读模式里连在一起的英文单词重新分开。**

[下载安装包](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-word-spacing-v1.0.1/reader-word-spacing.xpi) · [更新记录](CHANGELOG.md) · [English](README.en.md) · [返回插件目录](../../README.md)

## 试试看

在 Zotero 桌面版的「工具 → 插件 → 齿轮 → 从文件安装插件…」里选择下载的 `.xpi`。打开[示例 PDF](docs/example.pdf)，切换到阅读模式。如果原文中 *river* 两边的空格消失了，启用插件后会看到下面的变化。

| 关闭 | 开启 |
| --- | --- |
| ![关闭时斜体与相邻单词粘连](docs/before.png) | ![开启后斜体与相邻单词分开](docs/after.png) |

图中的高亮用来标记对照位置，示例 PDF 本身没有预置批注。可在「工具 → 插件」里随时停用。若页面未刷新，退出再进入阅读模式即可。

## 工作方式

1. 读取普通 PDF 视图中 PDF.js 已经识别出的同一行空白，排除明显的跨栏间隔和旋转文字。
2. 在同一页里匹配空白两侧的上下文。匹配结果不唯一时，扩大范围再试。仍有歧义就跳过。
3. 在阅读模式里插入只负责显示间距的空元素，让文字内容和批注的字符偏移保持不变。关闭插件时会移除这些元素。

文档超过 60 页时，插件先看当前页和前后各 3 页，滚动后再处理其他区域。排版会在本地完成，插件不上传文献。Zotero 检查更新时会访问 GitHub。

## 使用边界

- 支持桌面版 Zotero 10.0.11 及之后的 10.0.x 版本。在 macOS 的 10.0.11 上实测，依赖阅读器内部接口。
- **只修复视觉间距。** 复制、查找、朗读、划词翻译和 AI 引用仍可能拿到粘连的文字。插件不会重写 PDF、全文索引、批注或译文。
- 普通 PDF 文字层也缺少间距、扫描件没有文字层、段落跨页或上下文太短时，插件可能找不到可靠的补空格位置。公式、表格和代码不属于处理目标。
- 为了保留选区，正在选择或记录了光标位置的段落可能被跳过。第一次使用查找后，插件会暂停该阅读视图的新修复，防止查找结果错位。重新进入阅读模式即可继续。

## 开发与复现

在仓库根目录用 Node.js 20+ 和 Python 3.9+ 运行以下命令。

```sh
node --test plugins/reader-word-spacing/tests/spacing.test.cjs
python3 scripts/build.py reader-word-spacing
python3 plugins/reader-word-spacing/tests/make-example.py dist/long.pdf 65
```

用 `dist/long.pdf` 验证跳页。先打开阅读模式，再跳到第 54 页观察斜体单词两侧的词距。使用查找后，检查匹配结果能否正常定位。对短样例可反复停用和启用插件，检查相同高亮是否仍对应原词。
