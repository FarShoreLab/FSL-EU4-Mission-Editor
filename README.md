# FSL EU4任务树编辑器

本工具支持与本地 Mod 目录实时同步，可自动读回外部改动并预览效果，也能复制任务引用给任意可读写同一文件夹的 Agent。编辑器草稿默认点击“发送同步”后才写入 Mod，也可勾选“自动同步”。

## 来源与现状

本项目在 [pikachu 的任务树编辑器](https://steamcommunity.com/sharedfiles/filedetails/?id=3814193920)（EU4 Mission Forge 1.1.8）基础上改动，感谢原作者。

FarShoreLab 改动的这部分由 Vibe Coding 完成，FSL 改版作者本人没玩过 EU4，FSL 这部分代码的严谨性和实际操作体验有待验证，建议先备份或用副本试用。

目前的实际反馈来自 Mod 制作者，确认可以实时同步并显示效果。项目尚未经过完整游戏实机验证。

## 安装与使用

请在 Windows 10/11 64 位环境准备原版 1.1.8 与 Python 3.10+。

1. 从 [Releases](https://github.com/FarShoreLab/FSL-EU4-Mission-Editor/releases/latest) 下载并解压 FSL 源码包。
2. 双击 `安装.cmd`，选择原版 `EU4MissionForge.exe` 所在目录。
3. 完成后运行 `FSL-EU4/FSL EU4任务树编辑器.exe`，选择含 `missions` 的 Mod 目录。

更多操作见 [使用指南](src/使用指南.md)。

## 发布范围与许可

本仓库只发布 FSL 自有代码与安装工具，不含 Mod、原版程序、游戏素材或汉化。仅 FSL 的代码和文档采用 [MIT](LICENSE)，原版和第三方另见 [来源与许可](NOTICE.md)。
