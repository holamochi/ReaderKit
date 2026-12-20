# 上游贡献

[返回插件目录](../README.md) · [English](README.en.md) · [提交清单](commits.json)

这里保存我们向其他 Zotero 项目提交的源码补丁，每份对应一笔 Git 提交。要安装插件，请使用原项目的发布页。改动是否被采纳、何时发布，以上游 PR 和版本记录为准。

| 项目 | 改动 | 上游 PR | 补丁 | 许可 |
| --- | --- | --- | --- | --- |
| [Bilingual Reader 0.6.3](https://github.com/quillamio/bilingual-reader/releases) | 让译文校验保留紧贴英文的百分比、千分比和数值区间 | [#36](https://github.com/quillamio/bilingual-reader/pull/36) | [pr-36.patch](bilingual-reader/pr-36.patch) | [AGPL-3.0-or-later](bilingual-reader/LICENSE) |
| [Zusia 1.9.0](https://github.com/firekern/zusia/releases) | 识别返回旧式 ACP 模型列表的客户端，让用户切换模型 | [#11](https://github.com/firekern/zusia/pull/11) | [pr-11.patch](zusia/pr-11.patch) | [MIT](zusia/LICENSE) |
| [SideMark 1.1.0](https://github.com/wuok0618/zotero-sidemark/releases) | 修复已保存仍提示失败的问题，保护其他视图里的草稿 | [#5](https://github.com/wuok0618/zotero-sidemark/pull/5) | [pr-5.patch](zotero-sidemark/pr-5.patch) | [MIT](zotero-sidemark/LICENSE) |
| [SideMark 1.1.0](https://github.com/wuok0618/zotero-sidemark/releases) | 支持关闭额外的阅读器侧栏，保留条目面板中的笔记 | [#6](https://github.com/wuok0618/zotero-sidemark/pull/6) | [pr-6.patch](zotero-sidemark/pr-6.patch) | [MIT](zotero-sidemark/LICENSE) |

## 如何复现

[提交清单](commits.json) 记录每个上游仓库、PR、原始分支、基线提交（base）、PR 提交（head）、文件树（tree）和补丁的 SHA-256。提案状态可能变化，以对应的 PR 为准。

以下命令从合集仓库根目录开始，在临时目录中复现 SideMark 的保存修复，不会修改你现有的上游工作区。

```sh
patch="$PWD/upstream/zotero-sidemark/pr-5.patch"
work=$(mktemp -d)
git clone https://github.com/wuok0618/zotero-sidemark.git "$work"
git -C "$work" switch --detach 52df0702a2813cbe7ebcc9b32d045f9a0df0bb2e
git -C "$work" apply --check "$patch"
git -C "$work" apply --index "$patch"
git -C "$work" write-tree
```

最后一行应输出 `5c921d13b05451700fc764733b88631dcc4506b0`。其他补丁可用同样的方法核对。SideMark 两个 PR 从同一笔基线分别提交，单独验证时都从原始基线开始。两份补丁也可依次应用，先 #5 后 #6。组合后的文件树为 `5876e021ba52bda85e400e1f5bf2dda1350846cd`。

## 来源与许可

每个子目录保留对应上游的许可与版权声明。Bilingual Reader 沿用原项目 [package.json](https://github.com/quillamio/bilingual-reader/blob/0ccc7faa6f206f64a838958ce29a9cf6b8459243/package.json) 中的 AGPL-3.0-or-later。Zusia 和 SideMark 沿用各自的 MIT 许可。另见 [Zusia 第三方声明](zusia/THIRD_PARTY_NOTICES.md)。补丁目录与本合集的插件发布流程相互独立。
