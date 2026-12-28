<h1 align="center">Reader Kit · 阅读工具箱</h1>

<p align="center">
  <b>一只猫，陪你在 Zotero 里把论文读完。</b><br />
  译文写在原文下面，看不懂就问，边读边记。
</p>

<p align="center">
  <a href="https://zotero.guzilab.com">官网</a> ·
  <a href="https://github.com/holamochi/ReaderKit/releases/download/reader-kit-v0.4.0/reader-kit.xpi">下载 0.4.0</a> ·
  <a href="plugins/reader-kit/README.md">使用说明</a> ·
  <a href="plugins/reader-kit/CHANGELOG.md">更新记录</a> ·
  <a href="https://github.com/holamochi/ReaderKit/issues">反馈问题</a> ·
  <a href="README.en.md">English</a>
</p>

https://github.com/user-attachments/assets/61cd5e92-aa4f-4ccf-b002-8a58eaa036e5

<p align="center"><sub>48 秒介绍，默认静音，点喇叭可以听配乐。画面按 0.3.0 的界面重画，等待时间有缩短，真实界面见下图。</sub></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="plugins/reader-kit/docs/reading-dark.zh-CN.webp">
  <img alt="阅读模式里每段原文下面是中文译文，右侧是针对这篇论文的提问和回答，回答里标着页码" src="plugins/reader-kit/docs/reading.zh-CN.webp">
</picture>

<p align="center"><sub>真实界面，译文来自 Google 翻译，回答来自 Codex。图中论文：<a href="https://hal.science/hal-05356724">Ratsimbazafindranahaka 等，2024</a>，CC BY 4.0。</sub></p>

## 它能做什么

- **对照翻译**：译文出现在每段原文下面，往下读时自动接着翻译。不用密钥，国内可以直连：默认用微软翻译，还有火山翻译和 Google 翻译，也可以沿用 Translate for Zotero 的设置，或者换成大模型。
- **划词翻译**：选中一个词或一段话，弹出的小窗里就是译文，字号和间距都能调，不需要时可以关掉。
- **论文问答**：在论文旁边提问，回答标出页码，点一下就跳过去。可以用 DeepSeek、通义、Kimi、OpenAI、Claude 等服务，也可以用你电脑上的 Codex、Claude Code 或 Ollama。
- **文献面板**：哪些读完了、哪些读到一半，一眼看清。给论文标状态、打星、写批注，按标签和文件夹筛选，都跟着 Zotero 同步。
- **阅读笔记**：边读边记，保存成普通的 Zotero 笔记，能带上原文和页码，也能导入和导出 Markdown。
- **干净的阅读模式**：隐藏审阅稿的行号，接回断开的段落，补上丢失的空格，点图片可以放大。
- **一只小猫**：住在窗口右下角，陪你看书，回答好了会告诉你。

每一项都可以单独关掉。完整用法和已知限制见[使用说明](plugins/reader-kit/README.md)。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="plugins/reader-kit/docs/library-dark.zh-CN.webp">
  <img alt="文库右侧的面板：一条进度条，已读 8 篇、在读 4 篇、未读 4 篇，下面是评级、标签和子文件夹的进度" src="plugins/reader-kit/docs/library.zh-CN.webp">
</picture>

## 安装

1. [下载 reader-kit.xpi](https://github.com/holamochi/ReaderKit/releases/download/reader-kit-v0.4.0/reader-kit.xpi)，保留原扩展名。
2. 打开 Zotero 桌面版，进入「工具 → 插件」，点击右上角的齿轮，选择「从文件安装插件…」。
3. 选择刚下载的文件，然后打开一篇 PDF，点工具栏上的翻译按钮或小猫就能开始。

支持 Zotero 11 和 Zotero 10（10.0.11 起）。这一版在 macOS 的 Zotero 11 上测试过，还没有在 Zotero 10、Windows 和 Linux 上测试。

## 数据与隐私

PDF 在本机处理。只有选中文字划词翻译、点了翻译或发送问题时，相关文字才会直接发给你选择的服务（翻译默认是微软，中英文以外的界面是 Google）。划词翻译可以改成点按钮后再发送，也可以关掉。译文、对话和加密后的密钥都保存在你的电脑上。插件每天向 `zotero.guzilab.com` 查一次有没有新版本，可以关掉。详细说明见[数据与隐私](plugins/reader-kit/README.md#数据与隐私)。

## 参与开发

源码和测试在 [plugins/reader-kit/](plugins/reader-kit/)，打包、测试和发版步骤见[贡献指南](CONTRIBUTING.md)。遇到问题欢迎[告诉我们](https://github.com/holamochi/ReaderKit/issues/new)，写明你在 Zotero 里做了什么、预期看到什么、实际发生了什么。

## 开源许可

采用 [MIT License](LICENSE)。参考和使用的其他项目见[致谢](plugins/reader-kit/README.md#致谢)。
