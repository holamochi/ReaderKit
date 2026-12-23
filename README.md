<h1 align="center">Awesome Zotero Plugin</h1>

<p align="center">
  <b>让 Zotero 读论文更省力的插件合集。</b><br />
  译文写在原文下面，看不懂就问，边读边记，还有一只陪你看书的小猫。
</p>

<p align="center">
  <a href="#插件目录">插件目录</a> ·
  <a href="#下载安装">下载安装</a> ·
  <a href="upstream/">上游贡献</a> ·
  <a href="https://github.com/holamochi/awesome-zotero-plugin/releases">版本下载</a> ·
  <a href="https://github.com/holamochi/awesome-zotero-plugin/issues">反馈问题</a> ·
  <a href="README.en.md">English</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="plugins/reader-kit/docs/reading-dark.zh-CN.webp">
  <img alt="阅读模式里每段原文下面是中文译文，右侧是针对这篇论文的提问和回答，回答里标着页码" src="plugins/reader-kit/docs/reading.zh-CN.webp">
</picture>

<p align="center"><sub><a href="plugins/reader-kit/">Reader Kit</a>：不用密钥就能翻译，回答会标出页码。图中论文：<a href="https://hal.science/hal-05356724">Ratsimbazafindranahaka 等，2024</a>，CC BY 4.0。</sub></p>

## 插件目录

每个插件都能独立安装、更新和停用。按需下载表格里的 `.xpi` 文件即可。

| 插件 | 解决什么问题 | 适用版本 | 下载 |
| --- | --- | --- | --- |
| <img src="plugins/reader-kit/assets/icon.svg" width="20" align="top" alt=""> [Reader Kit · 阅读工具箱](plugins/reader-kit/) | 读论文的一体化插件：逐段对照翻译、针对论文提问、边读边记笔记、整理阅读模式的版面，并统一管理所有插件，每项都可单独开关 | Zotero 桌面版 10.0.11 起，限 10.0.x | [下载 0.2.0](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-kit-v0.2.0/reader-kit.xpi) |
| [Reader Word Spacing](plugins/reader-word-spacing/) | 只补回阅读模式里粘连英文单词之间的间距。Reader Kit 已经包含这项功能 | Zotero 桌面版 10.0.11 起，限 10.0.x | [下载 1.0.1](https://github.com/holamochi/awesome-zotero-plugin/releases/download/reader-word-spacing-v1.0.1/reader-word-spacing.xpi) |

## 上游贡献

我们也为其他 Zotero 插件提交了改动。下面的链接指向原项目的 PR，开发者可以在[补丁目录](upstream/)查看源码差异、适用版本和复现方法。

| 社区插件 | 我们提交的改动 |
| --- | --- |
| [Bilingual Reader](https://github.com/quillamio/bilingual-reader) | [保留与英文粘连的百分比、千分比和区间，减少译文误判 #36](https://github.com/quillamio/bilingual-reader/pull/36) |
| [Zusia](https://github.com/firekern/zusia) | [让使用旧版 ACP 接口的本地助手也能列出和切换模型 #11](https://github.com/firekern/zusia/pull/11) |
| [SideMark](https://github.com/wuok0618/zotero-sidemark) | [修复保存成功后仍报错的问题，保留其他窗口的草稿 #5](https://github.com/wuok0618/zotero-sidemark/pull/5) · [允许关闭独立的阅读器侧栏 #6](https://github.com/wuok0618/zotero-sidemark/pull/6) |

## 为什么做这个合集

读英文论文时，有些问题很小，却会在每一页反复出现。比如，原 PDF 里明明写的是 *the river until*，切到阅读模式，斜体单词前后的空格却消失了。把词间距调大，也只能拉开原本就有空格的地方。

Reader Word Spacing 就是为这个问题写的，它会对照原 PDF 的文字层，找到缺失的间距。后来我们把翻译、提问、笔记和版面整理也做了进来，合成了 Reader Kit。下面两张图来自同一份[示例 PDF](plugins/reader-word-spacing/docs/example.pdf)，留意黄色高亮两侧的空隙。

**关闭插件**

![关闭插件时，river 和相邻单词粘在一起，下一行的 for tea and bread 也连成了一串](plugins/reader-word-spacing/docs/before.png)

**开启插件**

![开启插件后，river、tea 和 bread 两侧有了间距，高亮仍然落在原来的三个单词上](plugins/reader-word-spacing/docs/after.png)

<sub>截图来自 macOS 上的 Zotero 10.0.11，使用自制英文样例和测试高亮。插件只调整显示，复制、查找和朗读仍使用 Zotero 提取的原文。</sub>

## 下载安装

1. 从[插件目录](#插件目录)下载需要的 `.xpi` 文件，保留原扩展名。
2. 打开 Zotero 桌面版，进入「工具 → 插件」，点击右上角的齿轮，选择「从文件安装插件…」（Install Plugin From File…）。
3. 选择刚下载的文件。安装后打开一篇英文 PDF，点击工具栏的「阅读模式」即可。Reader Kit 的设置在阅读工具栏上小猫旁边的箭头里。

想恢复原来的显示，在插件管理器里关掉对应插件即可。手动更新时，按插件名选择相应的[发布版本](https://github.com/holamochi/awesome-zotero-plugin/releases)，安装新版 `.xpi`。

## 数据与隐私

这里的插件都在本机处理 PDF。只有 Reader Kit 的翻译和对话会联网：点击之后，论文文字才会发送到你选择的服务（翻译默认是 Google），密钥加密保存在本机。Zotero 检查插件更新时会访问 GitHub，Reader Kit 还会向 `zotero.guzilab.com` 查询自己的新版本，可以关掉。每个插件的使用范围和限制都写在各自的说明里。

## 参与开发

[plugins/](plugins/) 下的每个目录都是一个独立插件，包含源码、使用说明、测试和更新记录。仓库共用[打包脚本](scripts/build.py)，每个插件使用独立的版本号、发布标签和[更新清单](updates/)。

欢迎[提交问题](https://github.com/holamochi/awesome-zotero-plugin/issues/new)，描述你在 Zotero 里做了什么、预期看到什么、实际发生了什么。开发和新增插件请看[贡献指南](CONTRIBUTING.md)。

## Topic / Keywords

Zotero 插件 · 论文阅读 · 对照翻译 · 论文问答 · 阅读笔记 · PDF 阅读模式<br />
Zotero plugins · paper translation · chat with papers · notes · PDF Reading Mode · academic reading

## TL;DR

> 这里收集我们自己开发的 Zotero 插件。读论文装 Reader Kit 一个就够，只想修复英文单词粘连可以单独装 Reader Word Spacing。

## Link

[仓库主页](https://github.com/holamochi/awesome-zotero-plugin) · [所有版本](https://github.com/holamochi/awesome-zotero-plugin/releases) · [Zotero 官网](https://www.zotero.org/) · [Zotero 插件目录](https://www.zotero.org/support/plugins)

## 开源许可

本项目的原创插件和打包工具采用 [MIT License](LICENSE)。[上游补丁](upstream/#来源与许可)分别沿用对应项目的许可证。
