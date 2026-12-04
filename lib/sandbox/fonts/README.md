# 中文字体

为了解决 Linux 服务器上 matplotlib 中文显示为方块的问题，请将中文字体文件放入此目录。

## 支持的字体文件名（按优先级排序）

1. `SourceHanSansSC-Regular.otf` - 思源黑体（推荐，开源可商用）
2. `SimHei.ttf` - 黑体
3. `NotoSansCJK-Regular.ttc` - Noto Sans CJK

## 字体下载

### 思源黑体（推荐）
- 下载地址：https://github.com/adobe-fonts/source-han-sans/releases
- 下载 `SourceHanSansSC-Regular.otf` 放入此目录

### Noto Sans CJK
- 下载地址：https://fonts.google.com/noto
- 搜索 "Noto Sans CJK SC" 并下载 Regular 版本

## 工作原理

Python 运行器会优先检查此目录中的字体文件，如果存在则使用项目内字体，否则回退到系统字体。
