# 我的浏览器扩展与实用工具

这里收录四个可独立运行的小工具。

| 项目 | 用途 | 源码 | 安装包 |
|---|---|---|---|
| ChatGPT 长对话插件 | 会话时间线、折叠恢复、历史搜索、书签、回复对照和离线导出。 | [1.4.0 源码](projects/chatgpt-conversation-toolkit/) | [下载 ZIP](packages/chatgpt-conversation-toolkit-1.4.0.zip?raw=true) |
| 随身 WiFi 智能诊断 V4 | Windows 本地网络诊断工具，支持延迟和速度对比。 | [4.0 源码](projects/wifi-diagnostics-v4/) | [下载 ZIP](packages/wifi-diagnostics-v4-4.0.zip?raw=true) |
| 随听 | Edge 音乐小窗，支持开放曲库搜索、随机播放和下载。 | [1.0.0 源码](projects/music-popup/) | [下载 ZIP](packages/music-popup-1.0.0.zip?raw=true) |
| 网页复制助手 | Edge 网页复制工具，支持恢复选中及复制已加载的页面内容。 | [1.0.0 源码](projects/page-copy-assistant/) | [下载 ZIP](packages/page-copy-assistant-1.0.0.zip?raw=true) |

## 安装

- **Edge 扩展**。解压对应的 ZIP。在 Edge 打开 \`edge://extensions/\`，开启开发人员模式，点击「加载解压缩的扩展」，选择包含 \`manifest.json\` 的文件夹。
- **随身 WiFi 智能诊断**。在装有 Python 3 的 Windows 电脑上解压，双击 \`start.bat\`。

## 上游与许可

ChatGPT 长对话插件基于 [bujue3709/GPT-Conversation-Toolkit](https://github.com/bujue3709/GPT-Conversation-Toolkit)，目录中保留上游 MIT 许可证。
