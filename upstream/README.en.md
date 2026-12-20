# Upstream contributions

[All plugins](../README.en.md) · [简体中文](README.md) · [Commit manifest](commits.json)

Each source patch captures one commit submitted to a community project. Get installable builds from the original projects. Follow the upstream pull requests and release notes to find out which changes have shipped.

| Project and base version | Proposed change | Pull request | Patch | License |
| --- | --- | --- | --- | --- |
| [Bilingual Reader 0.6.3](https://github.com/quillamio/bilingual-reader/releases) | Preserve percentages, per mille signs and ranges joined to English words. | [#36](https://github.com/quillamio/bilingual-reader/pull/36) | [pr-36.patch](bilingual-reader/pr-36.patch) | [AGPL-3.0-or-later](bilingual-reader/LICENSE) |
| [Zusia 1.9.0](https://github.com/firekern/zusia/releases) | List and switch models with local agents using the older ACP interface. | [#11](https://github.com/firekern/zusia/pull/11) | [pr-11.patch](zusia/pr-11.patch) | [MIT](zusia/LICENSE) |
| [SideMark 1.1.0](https://github.com/wuok0618/zotero-sidemark/releases) | Fix false save errors and protect unsaved edits in other views. | [#5](https://github.com/wuok0618/zotero-sidemark/pull/5) | [pr-5.patch](zotero-sidemark/pr-5.patch) | [MIT](zotero-sidemark/LICENSE) |
| [SideMark 1.1.0](https://github.com/wuok0618/zotero-sidemark/releases) | Make the separate reader pane optional while keeping notes in the item pane. | [#6](https://github.com/wuok0618/zotero-sidemark/pull/6) | [pr-6.patch](zotero-sidemark/pr-6.patch) | [MIT](zotero-sidemark/LICENSE) |

## Reproduce a change

The [manifest](commits.json) records the upstream repository, PR number, branch, base commit, submitted commit, expected Git tree and SHA-256 of the patch. To reproduce the SideMark save fix, run these commands from the collection's root directory.

```sh
patch="$PWD/upstream/zotero-sidemark/pr-5.patch"
work=$(mktemp -d)
git clone https://github.com/wuok0618/zotero-sidemark.git "$work"
git -C "$work" switch --detach 52df0702a2813cbe7ebcc9b32d045f9a0df0bb2e
git -C "$work" apply --check "$patch"
git -C "$work" apply --index "$patch"
git -C "$work" write-tree
```

The expected tree is `5c921d13b05451700fc764733b88631dcc4506b0`. Use a clean copy of the specified base for each independent check. Both SideMark patches share the same base. Applying #5 followed by #6 produces tree `5876e021ba52bda85e400e1f5bf2dda1350846cd`.

## Sources and licenses

Each directory preserves its upstream license and copyright notices. Bilingual Reader specifies AGPL-3.0-or-later in its [package manifest](https://github.com/quillamio/bilingual-reader/blob/0ccc7faa6f206f64a838958ce29a9cf6b8459243/package.json). Zusia and SideMark each use their own MIT license. See also [Zusia's third-party notices](zusia/THIRD_PARTY_NOTICES.md). The collection's packaging and update scripts do not publish these patches as plugins.
