# Reader Image Zoom

**在 Zotero 阅读模式里点一下图片就能放大，按 `Esc` 关闭。**

[更新记录](CHANGELOG.md) · [English](README.en.md) · [返回插件目录](../../README.md)

阅读模式会把论文里的图、表格和公式显示成图片，宽度受正文栏限制，坐标轴和表格里的小字常常看不清。

## 用法

| 操作 | 效果 |
| --- | --- |
| 点击图片、表格或公式 | 放大到整个阅读窗口 |
| `Esc`，或点击图片以外的地方 | 关闭，回到原来的阅读位置 |
| 再点一下图片 | 以点击处为中心继续放大，再点一次还原 |
| 触控板双指张合，或按住 `Ctrl` / `Cmd` 滚动滚轮 | 连续缩放 |
| `+`、`-`、`0` | 放大、缩小、还原 |
| 拖动，或双指滑动 | 放大后移动图片 |

图片会先直接显示，随后从 PDF 重新绘制一份更清晰的，放大后小字依然清楚。

## 使用边界

- 支持桌面版 Zotero 10.0.11 及之后的 10.0.x 版本，依赖阅读器内部接口。
- 只作用于 PDF 的阅读模式，普通 PDF 视图不变。
- 选中了文字，或正在使用高亮、笔记等批注工具时，点击图片不会放大。
- 如果 PDF 里的图本身就是低分辨率图片，放大后也不会更清楚。
- 与 [Reader Hide Line Numbers](../reader-hide-line-numbers/) 一起使用时，放大的图片同样不带行号。

插件不修改 PDF、文献数据和批注，也不联网。

## 开发与复现

在仓库根目录用 Node.js 20+ 和 Python 3.9+ 运行。

```sh
node --test plugins/reader-image-zoom/tests/image-zoom.test.cjs
python3 scripts/build.py reader-image-zoom
```
