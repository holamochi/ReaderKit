# 参与开发

## 目录约定

```text
plugins/reader-kit/
  manifest.json             Zotero 插件 ID、版本、兼容范围和更新地址
  bootstrap.js              插件入口
  assets/                   运行时资源
  notes/<版本>.json         更新提示里给用户看的内容
  compatible.json           旧版本实际能用到哪一版 Zotero
  docs/                     使用说明中的截图
  tests/                    测试和样例生成器
  README.md、README.en.md   使用说明
  CHANGELOG.md              版本记录
scripts/build.py            打包
scripts/sign-update.mjs     给更新说明签名
updates/                    公开的更新清单
```

`plugins/reader-kit/` 这个路径和插件 ID `reader-kit@local` 不要改：已经安装的插件会链接到这里的使用说明和更新记录，也靠这个 ID 收到更新。打包脚本只收录插件入口、插件清单、根目录的许可证，以及 `assets/`。界面文字用 `say(中文, English)` 写在用到它的地方，显示哪种语言由 `assets/words.js` 决定。

## 本地检查

使用 Python 3.9+ 和 Node.js 20+，无需安装其他依赖。以下命令在仓库根目录运行。

```sh
node --test plugins/reader-kit/tests/*.test.cjs
python3 -m unittest discover -s scripts -p 'test_*.py'
python3 scripts/build.py reader-kit
```

输出保存在 `dist/reader-kit/`，构建过程不会修改已发布的更新清单。

在独立的 Zotero 测试文库里检查安装、启用、停用和重新打开。涉及阅读器时，建议同时测试已有批注、选区、搜索和长文档。请使用自制或可公开分享的 PDF，截图中不要包含个人文库、对话、路径或密钥。

## 发版

1. 更新版本号、兼容范围、更新记录和中英文说明，以及首页的下载链接。
2. 运行上面的检查，核对 `dist/reader-kit/updates.json` 中的插件 ID、版本、下载地址和 SHA-256。
3. 在通过验证的提交上打标签 `reader-kit-v<version>`，例如 `reader-kit-v0.2.0`。创建对应的 GitHub Release，上传 `reader-kit.xpi`、`updates.json` 和 `SHA256SUMS`。
4. 确认匿名下载可用且校验值一致，再把这次的 `updates.json` 复制到 `updates/reader-kit.json`，单独提交。

Zotero 升级后会停用没有声明支持新版的插件，被停用的插件没法提示更新。如果旧版本在新的 Zotero 里能运行，就在 `compatible.json` 里写上，打包时会一起放进更新清单。Zotero 查到后会重新启用它，它再提示用户升级。

这个仓库在 2026-12-23 之前叫 `awesome-zotero-plugin`。已经发布的 0.2.0 仍用旧地址查更新，GitHub 会自动转到这里。**不要再建一个叫 `awesome-zotero-plugin` 的仓库**，否则自动转向会失效。

### 更新提示

Reader Kit 自己检查新版本，由用户决定是否安装。它读的是一份带签名的说明，先问 `zotero.guzilab.com`，连不上再读本仓库的 `updates/reader-kit.signed.json`。签名不对、安装包和说明不一致，都不会安装，所以存放这些文件的服务器不需要被信任。

1. 在 `plugins/reader-kit/notes/<version>.json` 里用中英文各写几条更新内容，用户会在更新提示里看到。
2. 打包之后运行 `node scripts/sign-update.mjs sign reader-kit`，再用 `node scripts/sign-update.mjs verify dist/reader-kit/update.json` 检查。签完名不能再重新打包。
3. 先发布 GitHub Release，再上传 `reader-kit-<version>.xpi` 到服务器，确认两处都能下载、校验值一致。
4. 最后才发布说明：把 `update.json` 放到服务器，并复制成 `updates/reader-kit.signed.json` 提交。它一上线，用户就会收到提示。

私钥在维护者电脑的 `~/.config/reader-kit/update-key.pem`，不进仓库，也不放到服务器。丢了它就无法再给已安装的用户发更新，请另外保存一份。

参考 [Zotero 插件更新清单](https://www.zotero.org/support/dev/zotero_7_for_developers#updaterdf_updatesjson) 和 [Zotero 10 兼容范围](https://www.zotero.org/support/dev/zotero_10_for_developers#updating_plugin_compatibility)。

## 提交问题与改动

给出系统、Zotero 和插件版本、复现步骤，以及预期与实际结果。提交代码时请简述改动的用途、测试方法和已知限制。
