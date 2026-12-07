# dsh-run-scripts

<div align="center">

<a href="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml/badge.svg" /></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
<img alt="DSH: 0.2.x" src="https://img.shields.io/badge/DSH-0.2.x-4d6bfe" />

[English](README.md) · 中文

</div>

在 [DSH] 的工作区里，用一个面板跑遍所有 Git 仓库的 `package.json` 脚本，不用开终端。

一个工作区通常有十几个仓库，其中还有单仓库多应用的 monorepo：一个仓库里同时放着几个应用和共享包，每个都有自己的 `package.json`。想跑其中某个应用的 `dev`，得先想起它在哪个目录、用的是 pnpm 还是 npm、再在终端里 `cd` 过去。这个插件把这些都省掉：**扫描工作区 → 按仓库分组 → 每个脚本一个运行按钮 → 所有运行集中在一张卡片里。**

- **先按仓库分组，再按包分组。** 多子项目仓库是一个条目，子应用作为它下面可折叠的包分组。脚本在拥有该 `package.json` 的目录里执行，所以 `apps/web` 的 `dev` 不会跑到仓库根上。
- **每个脚本一个运行按钮。** 点脚本名不会启动任何东西，只有旁边那个圆形按钮会。
- **一张卡片跟踪所有运行。** 仓库名、脚本名、从输出里识别到的预览地址，以及重新运行/关闭。脚本一停就从卡片消失。
- **可控可见范围。** 仓库自动扫描，眼睛按钮挑选面板要列出哪些，选择按工作区记忆；上次打开的工作区下次自动打开。
- **纯键盘可用。** `↑↓` 移动、`←→` 收展、回车运行、`Esc` 收起仓库；`Cmd/Ctrl+Shift+R` 从任何位置打开面板。

## 展示

> 面板：工作区选择、可搜索的仓库列表，以及每个脚本自己的运行按钮。
>
> ![运行脚本面板：过滤后的仓库列表与脚本](docs/screenshots/panel.png)

> 运行卡片，固定在对话区右上角：每个正在运行的脚本一行，含识别到的预览地址、重新运行与关闭。
>
> ![运行卡片：仓库、脚本、预览、重新运行与关闭](docs/screenshots/card.png)

## 安装

```sh
dsh plugin --profile <name> add dsh-run-scripts
```

本包声明了 `dsh.bundle`，profile 会把它作为一层加载并挂载。**装完要重载窗口**（`Cmd/Ctrl+R`）——浏览器半是 client bundle，已打开的页面不会自己加载新代码。

在包发布到 npm 之前，用本地目录安装：**插件** → **添加插件** → 选择本目录。profile 会链接这个 checkout，所以这里 `npm run build` 的产物就是运行中的应用加载的代码。

需要 [DSH] `>=0.2.1 <0.3.0`，Node.js 24 或更高版本。

## 配置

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

要手动改，patch 本插件在 profile `cordis.patch.yml` 里的这一行：

```yaml
- id: run-scripts
  config:
    scanDepth: 6
    maxConcurrentRuns: 6
```

## 工作原理

在 [DSH] 里接起三个面：

- **`main` 面板**：扫描工作区并渲染仓库树。扫描由 Host 通过自己的路由回答，浏览器半不碰文件系统。
- **Host 进程里的运行表**：在包目录里 `spawn` `<包管理器> run <脚本>`，保留最后一行输出和它打印的回环地址，收到停止请求时结束整个进程组。
- **浮动卡片**：挂在 frame 覆盖层里，对齐对话头部的角落，读的就是这张运行表。

所有判断都在 Host：扫描根必须是 Host 已注册的工作区，启动目录必须在其内部且确实声明了该脚本，并且只执行 `<包管理器> run <脚本>`——浏览器从不发送命令字符串。

## 键盘

| 按键 | 动作 |
| --- | --- |
| `Cmd/Ctrl+Shift+R` | 从任何位置打开面板，包括输入框里 |
| `↑` / `↓` | 沿行链移动（仓库 → 最近运行 → 包 → 脚本） |
| `←` / `→` | 收起或展开当前聚焦的仓库 / 包分组 |
| `Enter` / `Space` | 运行当前脚本，或切换当前分组 |
| `Esc` | 收起当前仓库并回到它的头部 |
| `Home` / `End` | 第一行 / 最后一行 |

整棵树是一条扁平行链 + roving tabindex，所以 `Tab` 只进出它一次，不会逐个仓库跳。快捷键可在 **设置** → **快捷键** 里重绑；万一注册失败，面板会显示原因而不是静默失效。

## 限制

- **不支持交互式脚本。** 子进程没有 stdin 也没有 TTY，需要输入的命令、`read`、全屏工具都不适用。长时间运行的服务可以：从卡片停止或重新运行。
- **只枚举 `package.json` 脚本。** `just`、`make`、`turbo` 流水线等不会被列出。
- **只在已注册工作区内操作。** 扫描根必须是 Host 已注册的工作区，脚本目录必须在其内部。
- **Host 不持久化。** 运行记录只在内存中，重启 [DSH] 后卡片清空。隐藏仓库、最近运行和上次工作区保存在浏览器 `localStorage`。
- **预览地址是启发式识别。** 只识别进程输出的回环地址（`localhost`、`127.0.0.1`、`[::1]`、`0.0.0.0`）。
- **Linux 浏览器没有默认快捷键。** 宿主对 Linux Web 只放行固定的几种组合，所以 `Cmd/Ctrl+Shift+R` 在 macOS、Windows 和桌面端可用；Linux 浏览器需要在 **设置** → **快捷键** 里自行绑定。

## 开发

```sh
npm install
npm run verify     # 类型检查、测试、构建、打包断言
npm pack --dry-run # 查看将会发布的文件
```

`npm run build` 产出 `lib/index.js`（Host）与 `lib/client.js`（浏览器端）。浏览器端是 CommonJS 模块，外层包成 Harness 页面期望的 loader 调用；React 保持外部依赖，不会打包第二份。

测试覆盖扫描、输出解析、运行监督、HTTP 面、行链、偏好设置，以及文案与样式一致性。

## 发布

`.github/workflows/release.yml` 在 `v*` tag 上发布 npm，然后同步仓库 topics（含 `dsh-plugin`），让按 topic 自动发现的社区目录能收录。需要两个仓库 Secrets：

- `NPM_TOKEN` —— 只含本包发布权限的 npm Granular Access Token。
- `GH_TOKEN` —— 允许修改仓库管理（topics）的令牌：classic PAT 勾 `public_repo`，或 fine-grained token 勾 `Administration: write`。

仓库中不保存任何令牌。

## 许可

MIT
