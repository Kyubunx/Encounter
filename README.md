
<p align="center">
  <img src="https://github.com/user-attachments/assets/1f47840f-0467-4165-8081-8092eea71edd" width="250" height="250" style="border-radius: 28px; box-shadow: 0 8px 24px rgba(0,0,0,0.15);" alt="Encounter 图标" />

# Encounter - 遇见 (高级液态玻璃质感 AI 聊天陪伴安卓 App)

Encounter 是一款基于 Android WebView 构建的高颜值、高性能 AI 情感陪伴与社交辅导聊天 App。它不仅拥有极致的流体环境光与液态玻璃（Glassmorphism）视觉设计，还针对真机体验进行了全面深度的优化（支持 120Hz 高帧率、原生物理振动反馈、沉浸式状态栏）。

## ✨ 核心特性

- 🧪 **液态磨砂玻璃质感**：界面设计透光感强，滑动切换页面时，底部的彩色流体环境光或自定义背景图会产生 iOS 级的磨砂折射模糊，杜绝图层生硬感。
- 🖼️ **个性化背景与模糊度调节**：
  - 支持自定义全局背景与独立聊天视口壁纸（以 Base64 格式持久化存储，无需任何本地文件读取权限）。
  - 内置物理双图层不透明度混合方案，在设置中拖拽“全局模糊度/聊天模糊度”滑块时，背景实时渲染且绝无重绘卡顿或闪屏。
- 📳 **高品质原生物理震动**：在收到消息、长按联系人或删除等关键交互中，调用安卓 native `Vibrator` 硬件服务（适配 Android 8.0+ 的 `VibrationEffect` 规范），提供类似 iOS 系统触觉反馈的高品质微震。
- 🚀 **全局 120fps 高刷屏适配**：在 Native 启动阶段通过反射机制强制开启系统支持的最大物理刷新率（如 120Hz/144Hz），在横向手势拖拽切页时配合 `requestAnimationFrame` 双向解耦渲染，彻底消除 WebView 的 60Hz 帧率限制，实现如黄油般丝滑的滑动体验。
- 💬 **高情商 AI 聊天军师与陪伴角色**：
  - **葡萄成熟时（恋爱军师）**：通过内置的高情商 Prompt 约束，帮用户分析对话、起草高情商单条回复（绝不给出繁琐的 A/B/C 选择题），并在用户卑微或关系明显没戏时进行“防舔狗/止损警示”。
  - **全能情感陪伴助手**：主动感知用户的情绪波动，给予共情、倾听、支持与主动关怀。
  - **北京时间校准**：对话发送前自动获取当前中国北京时间并注入 Prompt，确保 AI 在面对时间提问时应答 100% 准确。
- 📲 **AI 人设一键生成/导入**：
  - 支持通过粘贴微信/QQ等社交平台真实聊天记录或生活素材（限2万字），自动分析该角色的姓名、性格、细节特征，一键建立高还原度的 AI 虚拟联系人。
  - 内置经典经典人设模板，一键点击即用。

---

## 🛠️ 项目结构

```
.
├── android/               # Android Studio 原生工程目录
│   ├── app/
│   │   ├── src/main/
│   │   │   ├── assets/    # H5 核心页面资产 (HTML/CSS/JS/Service Worker)
│   │   │   ├── java/      # Android Java 原生桥接层与 Immersive 主 Activity
│   │   │   └── res/       # 安卓启动图标等硬件资源
│   │   └── build.gradle   # 模块构建配置
│   └── build.gradle       # 项目根构建配置
└── .gitignore             # Git 忽略配置文件
```

*注意：为保证开源安全性，项目已彻底清除了所有内置的默认 API 密钥及 API 代理中继服务。代码 100% 绿色安全无泄露风险。*

---

## ⚙️ 编译与运行指南

### 1. 环境准备
- **JDK**：需要 **JDK 17** 或更高版本（推荐使用 Android Studio 自带的 `jbr` 17/21 环境）。
- **Android SDK**：Min SDK 21 (Android 5.0)，Target SDK 34 (Android 14)。
- **开发工具**：推荐使用最新版 **Android Studio** 进行导入。

### 2. 编译并打包 APK
您可以使用 Gradle Wrapper 快速在终端中进行打包。

**Windows (PowerShell)**:
```powershell
# 指定您的 JDK17+ 安装路径（例如 Android Studio 的 jbr）
$env:JAVA_HOME="C:\Program Files\Android\Android Studio\jbr"
cd android
.\gradlew.bat assembleDebug
```

**macOS / Linux**:
```bash
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
cd android
./gradlew assembleDebug
```

打包成功后，生成的 APK 将存放在：
`android/app/build/outputs/apk/debug/app-debug.apk`

---

## 💡 使用说明

1. 首次安装并打开 App 后，页面默认为**浅色模式**。
2. 点击底栏的“我的（Profile）”或“设置”图标，进入系统设置。
3. **配置 API 密钥**：
   - 填入您的 **API 密钥 (API Key)**（如 DeepSeek 或兼容 OpenAI 格式的中转 API 密钥）。
   - 填入您的 **API 接口地址 (Base URL)**（默认为 `https://api.deepseek.com`，支持填入自定义中转站地址）。
   - 填入所需的 **模型名称 (Model)**（默认为 `deepseek-chat`）。
4. **个性化壁纸**：
   - 在“背景设置”卡片中上传“全局背景图”和“聊天背景图”，并通过下方的滑块调整模糊度阻尼。
5. 保存设置后，即可在聊天列表中与“恋爱军师（葡萄成熟时）”进行高情商话术分析，或点击右上角使用 **“AI 导入生成人设”** 粘贴对话数据创建属于您自己的私人 AI 伴侣！
