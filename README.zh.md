# dsh-run-scripts

<div align="center">

<a href="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml/badge.svg" /></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
<img alt="DSH: 0.2.x" src="https://img.shields.io/badge/DSH-0.2.x-4d6bfe" />

[English](README.md) · 中文

</div>

在 [DeepSeek (DSH)](https://github.com/deepseek-ai/deepseek-harness) 的工作区里跑遍所有 Git 仓库的 `package.json` 脚本：选择器定位到包，面板只显示这个包的脚本，所有运行集中在一张卡片里，全程不开终端。

一个工作区通常有十几个仓库，其中还有单仓库多应用的 monorepo：一个仓库里同时放着几个应用和共享包，每个都有自己的 `package.json`。想跑其中某个应用的 `dev`，得先想起它在哪个目录、用的是 pnpm 还是 npm、再在终端里 `cd` 过去。这个插件把这些都省掉：**扫描工作区 → 选包 → 每个脚本一个运行按钮 → 所有运行跟踪在一张卡片里。**

![运行脚本面板：工作区与存储库选择器、脚本搜索、「最近运行」分组、选中包的脚本列表，右上角运行卡片跟踪一个正在运行的脚本](docs/screenshots/panel.png)

## ✨ 功能

- **先选包，再看脚本。** 存储库选择器列出每个仓库的每个包——多子项目仓库的每个子应用各占一条——面板随后只显示该包的脚本。脚本在拥有该 `package.json` 的目录里执行，所以 `apps/web` 的 `dev` 不会跑到仓库根上。
- **最近运行排在最前。** 可折叠的「最近运行」分组按时间倒序列出本工作区跨项目跑过的命令，带相对时间和仓库名；选中包的脚本紧跟在下面。
- **搜索同时过滤两段。** 一个搜索框同时收窄「最近运行」和脚本列表；输入时「最近运行」会自动展开。
- **每个脚本一个运行按钮。** 点脚本名不会启动任何东西，只有旁边那个圆形按钮会；已在运行的脚本，按钮换成运行中的圆点并禁用，不会重复启动。
- **一张卡片跟踪所有运行。** 仓库名、脚本名、从输出里识别到的预览地址，以及输出、重新运行和关闭。脚本一停就从卡片消失；卡片头部的 `×` 一次停掉全部脚本。

  ![运行卡片：仓库、脚本、识别到的预览地址、重新运行与关闭](docs/screenshots/card.png)

- **报错有地方看。** 脚本失败时面板顶部留一条横幅，点「查看输出」就能读到这次运行的完整输出尾部：stderr 单独着色，带退出码、状态和实际执行的命令，运行中的脚本也能实时看。失败记录默认保留 15 分钟，刷新页面也还在。

- **纯键盘可用。** 四个方向键都是移动（搜索框内 `←`/`→` 仍用于移动光标）、回车运行或收起展开「最近运行」、`Esc` 清空搜索；长按方向键可以连续移动。四个快捷键分别打开弹窗并跳转到各控件，且都可在插件配置里改键。
- **同一份内容，两个入口。** 侧栏的【运行脚本】把同一个视图当页面打开；`⌘⇧R` 把它当弹窗盖在当前界面上。两边显示同一个包、同一个搜索词，并记住上次的工作区。

## 📦 安装

若 `dsh` 已在 `PATH` 中：

```sh
dsh plugin --profile <name> add dsh-run-scripts
```

若通过 npx 启动 harness：

```sh
npx @deepseek-ai/dsh plugin --profile <name> add dsh-run-scripts
```

或手动：把本包加入 profile 的 `package.json` 依赖，并在该 profile 的 `cordis.patch.yml` 中加入：

```yaml
- insert:
    - id: run-scripts
      name: dsh-run-scripts
```

本包声明了 `dsh.bundle`，profile 会把它作为一层加载并挂载。**装完要重载窗口**（`Cmd/Ctrl+R`）——浏览器半是 client bundle，已打开的页面不会自己加载新代码。

在包发布到 npm 之前，用本地目录安装：**插件** → **添加插件** → 选择本目录。profile 会链接这个 checkout，所以这里 `npm run build` 的产物就是运行中的应用加载的代码。

### 兼容性

- [DeepSeek (DSH)](https://github.com/deepseek-ai/deepseek-harness) `>=0.2.1 <0.3.0-0 || ^0.3.0-rc.1`
- Node.js 24 或更高版本

## 🚀 用法

1. 侧栏点【运行脚本】，或按 `⌘⇧R` 在任何位置叫出弹窗，包括输入框里。
2. 用存储库选择器挑一个包——它列出每个仓库的每个 `package.json`，多子项目仓库的每个子应用各占一条。
3. 在下面找到脚本，点它左边的圆形运行按钮。面板先给出「test 已启动。」这类提示，脚本随后出现在右上角卡片里。
4. 在卡片里点预览地址打开本地服务、点输出按钮读日志、重新运行，或关闭这一行；点卡片头部的 `×` 一次停掉全部脚本。脚本一停就自动从卡片移除。
5. 脚本失败时回到面板，失败横幅上的「查看输出」是同一个日志视图。

想换包回到第 2 步；搜索框会同时收窄「最近运行」和脚本列表。

### 键盘

| 按键 | 动作 |
| --- | --- |
| `Cmd/Ctrl+Shift+R` | 从任何位置打开或关闭运行脚本弹窗，包括输入框里 |
| `Cmd/Ctrl+Shift+E` | 聚焦工作区选择器 |
| `Cmd/Ctrl+Shift+K` | 聚焦存储库选择器 |
| `Cmd/Ctrl+Shift+S` | 聚焦脚本搜索 |
| `↑` / `↓` / `←` / `→` | 沿行链移动（工具栏控件 → 最近运行分组 → 最近命令 → 脚本）；在搜索框内 `←`/`→` 移动光标 |
| `Enter` / `Space` | 运行当前命令，或收起展开「最近运行」分组 |
| `Esc` | 清空搜索，再按回到搜索框 |
| `Home` / `End` | 第一行 / 最后一行 |

第一个快捷键在任何位置都生效；后三个只在弹窗或侧栏页面显示时生效。列表是一条扁平行链 +
roving tabindex，所以 `Tab` 只进出它一次，不会逐行跳。

四个快捷键都能在 **插件** → **运行脚本** → **配置** 里改，面板会显示当前生效的键帽。
如果某个组合被拒绝（例如与别的命令冲突），面板会写明原因而不是静默失效。

## ⚙️ 配置

**插件** → **运行脚本** → **配置** 可以直接改常用项。保存会写入当前 profile 的插件配置并重新加载这一行，正在运行的脚本会被停止——表单在按钮前就写明了这一点。

当 profile 无法写配置（没有 config editor，或没有所属的 Loader 行）时，同一个表单会变成只读，并指向 `cordis.patch.yml`。

### 配置项

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `scanDepth` | `4` | 仓库内扫描 `package.json` 的目录层数。 |
| `maxRepos` | `80` | 单个工作区最多报告的仓库数。 |
| `maxPackagesPerRepo` | `100` | 单个仓库最多报告的包数。 |
| `maxScriptsPerPackage` | `200` | 单个包最多报告的脚本数。 |
| `maxConcurrentRuns` | `4` | 同时运行的脚本上限。 |
| `maxRetainedRuns` | `20` | 内存中保留的已结束运行数量。 |
| `includeNonGitFolders` | `false` | 是否把没有 `.git` 但有 `package.json` 的顶层目录也算作仓库。 |
| `packageManager` | `auto` | `auto`、`npm`、`pnpm`、`yarn` 或 `bun`；自动识别失败时使用。 |
| `scanTimeoutMs` | `12000` | 单次工作区扫描的时间上限。 |
| `scanCacheSeconds` | `20` | 扫描结果的复用时长。 |
| `retainFinishedSeconds` | `60` | 已结束运行在内存中保留多久。 |
| `retainFailedSeconds` | `900` | 失败的运行在内存中保留多久，其输出随之可查。 |
| `logLines` | `400` | 每个运行保留的输出行数上限（另受 256 KiB 字节上限约束）。 |
| `shortcutPanel` | `primary+shift+KeyR` | 从任何位置打开运行脚本弹窗的快捷键。 |
| `shortcutWorkspace` | `primary+shift+KeyE` | 视图打开时聚焦工作区选择器的快捷键。 |
| `shortcutRepo` | `primary+shift+KeyK` | 视图打开时聚焦存储库选择器的快捷键。 |
| `shortcutSearch` | `primary+shift+KeyS` | 视图打开时聚焦脚本搜索的快捷键。 |

快捷键写法是 `修饰键+…+Key`：`primary` 在 macOS 上是 ⌘、其他平台是 Ctrl，其余修饰键为
`control`、`alt`、`shift`、`meta`。无效组合、以及两个命令共用同一组合，保存时都会被拒绝。

要手动改，patch 本插件在 profile `cordis.patch.yml` 里的这一行：

```yaml
- id: run-scripts
  config:
    scanDepth: 6
    maxConcurrentRuns: 6
```

## 🏗 工作原理

在 DSH 里接起三个面：

- **`main` 页面与 frame-overlay 弹窗**：渲染同一个视图——选择器、搜索、「最近运行」分组与脚本列表。扫描由 Host 通过自己的路由回答，浏览器半不碰文件系统。
- **Host 进程里的运行表**：在包目录里 `spawn` `<包管理器> run <脚本>`，保留最后一行输出和它打印的回环地址，收到停止请求时结束整个进程组。
- **浮动卡片**：挂在 frame 覆盖层里，对齐对话头部的角落，读的就是这张运行表。

所有判断都在 Host：扫描根必须是 Host 已注册的工作区，启动目录必须在其内部且确实声明了该脚本，并且只执行 `<包管理器> run <脚本>`——浏览器从不发送命令字符串。

## 📝 注意事项

- **不支持交互式脚本。** 子进程没有 stdin 也没有 TTY，需要输入的命令、全屏工具都不适用。长时间运行的服务可以：从卡片停止或重新运行。
- **只枚举 `package.json` 脚本。** `just`、`make`、`turbo` 流水线等不会被列出。
- **只在已注册工作区内操作。** 扫描根必须是 Host 已注册的工作区，脚本目录必须在其内部。
- **Host 不持久化。** 运行记录只在内存中，重启 DSH 后卡片清空。最近运行、上次工作区与上次选中的包保存在浏览器 `localStorage`。
- **输出只在内存里。** 每个运行最多保留最后 `logLines` 行、256 KiB；更早的行被丢弃时日志顶部会说明。重启 DSH 后所有输出清空。
- **预览地址是启发式识别。** 只识别进程输出的回环地址（`localhost`、`127.0.0.1`、`[::1]`、`0.0.0.0`）。
- **Linux 浏览器没有默认快捷键。** 宿主对 Linux Web 只放行固定的几种组合，四个快捷键在该平台默认都不绑定；Linux 浏览器需要在 **设置** → **快捷键** 里自行绑定。
- **面板一次只显示一个包。** 这是选择器的目的，代价是无法一屏看到整个工作区的所有脚本；换包用存储库选择器切换。

## 🛠 开发

```sh
npm install
npm run verify     # 类型检查、测试、构建、打包断言
npm pack --dry-run # 查看将会发布的文件
```

`npm run build` 产出 `lib/index.js`（Host）与 `lib/client.js`（浏览器端）。浏览器端是 CommonJS 模块，外层包成 Harness 页面期望的 loader 调用；React 保持外部依赖，不会打包第二份。

测试覆盖扫描、输出解析、运行监督、HTTP 面、行链、偏好设置，以及文案与样式一致性。

### 发布

`.github/workflows/release.yml` 在 `v*` tag 上发布 npm，然后同步仓库 topics（含 `dsh-plugin`），让按 topic 自动发现的社区目录能收录。需要两个仓库 Secrets：

- `NPM_TOKEN` —— 只含本包发布权限的 npm Granular Access Token。
- `GH_TOKEN` —— 允许修改仓库管理（topics）的令牌：classic PAT 勾 `public_repo`，或 fine-grained token 勾 `Administration: write`。

仓库中不保存任何令牌。

## 参与贡献

发现问题和改进建议请开 [Issue](https://github.com/mentu420/dsh-run-scripts/issues)；改代码前先跑一遍 `npm run verify`，PR 带上它通过的结果即可。

## 许可

MIT
