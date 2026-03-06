# 网页动作录制器 Chrome扩展 v1.4.2

一个简单易用的Chrome扩展，用于录制和重放网页上的操作，特别适合数据标注等重复性工作。

[English](#english) | [中文](#中文)

## 中文

### 📋 版本信息

当前版本：**v1.4.2** (2024-03-06)
- 查看 [更新日志](CHANGELOG.md) 了解详细更新内容

### 功能特点

- 🔴 **录制功能**：记录点击、输入、按键（Enter/Tab/Esc）等操作
- 🎨 **Canvas支持**：完整支持Canvas画布元素的点击录制和重放
- ▶️ **播放功能**：自动重放录制的动作序列
- ⏸️ **暂停/继续**：可随时暂停播放并从断点继续
- 🔄 **自定义重复**：支持设置重复次数（1-999次）
- ⏱️ **可调节速度**：设置动作间隔时间（100-5000毫秒）
- ⏸️ **轮次间隔**：每轮播放完成后的独立等待时间（500-30000毫秒）
- 💾 **持久保存**：录制的动作会自动保存，刷新页面后仍然可用

### 安装方法

1. 下载或克隆此仓库到本地
   ```bash
   git clone https://github.com/xzc-cz/web-action-recorder.git
   ```
2. 打开Chrome浏览器
3. 在地址栏输入 `chrome://extensions/` 并回车
4. 打开右上角的"开发者模式"开关
5. 点击"加载已解压的扩展程序"按钮
6. 选择 `web-action-recorder` 文件夹
7. 扩展安装成功后，会在浏览器右上角显示扩展图标

### 使用方法

#### 录制动作
1. 打开需要录制动作的网页
2. 点击扩展图标打开控制面板
3. 点击"开始录制"按钮
4. 在网页上执行你想要录制的操作（点击、输入文字等）
5. 点击"停止录制"按钮结束录制

#### 播放动作
1. 确保已有录制的动作
2. 设置重复次数（默认为1次）
3. 设置动作间隔（默认500毫秒）- 每个动作之间的等待时间
4. 设置轮次间隔（默认2000毫秒）- 每轮结束后的等待时间
5. 点击"播放"按钮开始执行
6. 播放中可以：
   - 点击"暂停"暂停播放
   - 暂停后点击"继续"从断点继续
   - 暂停后点击"停止"完全停止播放
7. 扩展会自动执行录制的动作序列

---

## English

### 📋 Version Info

Current Version: **v1.4.2** (2024-03-06)
- See [CHANGELOG](CHANGELOG.md) for detailed updates

### Features

- 🔴 **Recording**: Record clicks, inputs, and keystrokes (Enter/Tab/Esc)
- 🎨 **Canvas Support**: Full support for Canvas element click recording and replay
- ▶️ **Playback**: Automatically replay recorded action sequences
- ⏸️ **Pause/Resume**: Pause playback anytime and resume from breakpoint
- 🔄 **Custom Repeat**: Set repeat count (1-999 times)
- ⏱️ **Adjustable Speed**: Set action intervals (100-5000ms)
- ⏸️ **Round Intervals**: Independent wait time after each round (500-30000ms)
- 💾 **Persistent Storage**: Recorded actions are saved automatically

### Installation

1. Download or clone this repository
   ```bash
   git clone https://github.com/xzc-cz/web-action-recorder.git
   ```
2. Open Chrome browser
3. Navigate to `chrome://extensions/`
4. Enable "Developer mode" in the top right
5. Click "Load unpacked" button
6. Select the `web-action-recorder` folder
7. The extension icon will appear in the browser toolbar

### Usage

#### Recording Actions
1. Open the webpage you want to record
2. Click the extension icon to open control panel
3. Click "Start Recording" button
4. Perform actions on the webpage (clicks, inputs, etc.)
5. Click "Stop Recording" to finish

#### Playing Actions
1. Ensure actions are recorded
2. Set repeat count (default: 1)
3. Set action delay (default: 500ms) - delay between actions
4. Set round delay (default: 2000ms) - delay between rounds
5. Click "Play" to start execution
6. During playback:
   - Click "Pause" to pause playback
   - Click "Continue" to resume from pause
   - Click "Stop" to completely stop
7. The extension will automatically execute the recorded sequence

### License

MIT License - See [LICENSE](LICENSE) file for details

### Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

### Support

If you find this extension helpful, please give it a star ⭐