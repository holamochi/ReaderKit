# 参与开发

## 目录约定

一个插件对应 `plugins/<slug>/` 下的一个目录。目录名使用小写英文、数字和连字符，它也决定了安装包名、更新地址和版本标签。下图是 Reader Word Spacing 在仓库中的位置。

```text
plugins/
  reader-word-spacing/
    manifest.json           Zotero 插件 ID、版本、兼容范围和更新地址
    bootstrap.js            插件入口
    docs/                   使用说明中的截图与可公开的示例
    tests/                  插件自己的测试和样例生成器
    README.md               中文使用说明
    README.en.md            英文使用说明
    CHANGELOG.md            版本记录
upstream/                   社区插件的上游补丁、提交清单和原许可证
scripts/build.py            共用打包脚本
updates/                    每个插件一份公开更新清单
```

新增插件应选择唯一且稳定的 Zotero ID。保留已发布的 ID 和目录名，用户才能继续收到对应的更新。运行时资源放在插件的 `assets/` 下，界面文案按语言放在 `locale/<语言>/` 下。打包脚本只收录插件入口、插件清单、根目录的许可证和这两个目录。

社区插件的贡献放在 [upstream/](upstream/)，不参与 XPI 构建。保存补丁时附上原许可证、上游 PR 链接和对应的基线提交，在 [commits.json](upstream/commits.json) 中记录提交编号、文件树及补丁的 SHA-256。按[复现步骤](upstream/#如何复现)确认应用结果与 PR 提交的文件树一致。

## 本地检查

使用 Python 3.9+ 和 Node.js 20+，无需安装本项目之外的依赖。以下命令在仓库根目录运行。

```sh
node --test plugins/*/tests/*.test.cjs
python3 -m unittest discover -s scripts -p 'test_*.py'
python3 scripts/build.py reader-word-spacing
python3 scripts/build.py
```

指定目录名时只构建该插件，省略时构建全部。输出保存在 `dist/<slug>/`，构建过程不会修改已发布的更新清单。

在独立的 Zotero 测试文库里检查安装、启用、停用和重新打开。涉及阅读器时，建议同时测试已有批注、选区、搜索和长文档。请使用自制或可公开分享的 PDF，截图中不要包含个人文库、对话、路径或密钥。

## 发版

1. 更新对应目录里的版本号、兼容范围、更新记录和中英文说明。在首页表格里更新该插件的下载链接。
2. 运行上面的检查，核对 `dist/<slug>/updates.json` 中的插件 ID、版本、下载地址和 SHA-256。
3. 在通过验证的提交上打标签 `<slug>-v<version>`，例如 `reader-word-spacing-v1.0.1`。创建对应的 GitHub Release，上传 `<slug>.xpi`、`updates.json` 和 `SHA256SUMS`。
4. 确认匿名下载可用且校验值一致，再把这次的 `updates.json` 复制到 `updates/<slug>.json`，单独提交这份清单。其他插件的清单保持不变。

每个插件清单的 `update_url` 应指向 `https://raw.githubusercontent.com/holamochi/awesome-zotero-plugin/main/updates/<slug>.json`。仓库的最新 Release 可能属于其他插件，因此每份清单里的安装包链接都指向具体版本。

参考 [Zotero 插件更新清单](https://www.zotero.org/support/dev/zotero_7_for_developers#updaterdf_updatesjson) 和 [Zotero 10 兼容范围](https://www.zotero.org/support/dev/zotero_10_for_developers#updating_plugin_compatibility)。

## 提交问题与改动

在标题里写明插件名，给出系统、Zotero 和插件版本、复现步骤，以及预期与实际结果。提交代码时请简述改动的用途、测试方法和已知限制。与单个插件有关的改动尽量放在它自己的目录中。
