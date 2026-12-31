---
description: "在一个键盘优先的面板里运行 DSH 工作区中每个仓库的 package.json 脚本，所有运行中的脚本汇总在一张浮动卡片上。"
kind: "package-bundle"
---

# dsh-run-scripts

[English](README.md) | 中文

<a href="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml/badge.svg" /></a>
<a href="https://github.com/mentu420/dsh-run-scripts/releases"><img alt="Release" src="https://img.shields.io/github/v/release/mentu420/dsh-run-scripts" /></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
<img alt="DSH: 0.4" src="https://img.shields.io/badge/DSH-0.4-4d6bfe" />

## 概述

当工作区就是工作单位时安装本包：十几个仓库，其中还有单仓库多应用的项目，几个应用的 `dev` 只有目录不同。面板列出当前工作区中每个仓库的每个 `package.json`——monorepo 的每个子应用各占一条——在拥有该 `package.json` 的目录里，用该仓库本来就在用的包管理器运行任意脚本，并把每次运行收在一张卡片上：它的输出、重新运行、进程打印的回环地址，以及一次关掉全部。脚本启动时没有终端也没有 stdin，所以目标是长时间运行的服务，交互式提示不在其列。当「这个脚本在哪个目录」已经变成负担时选择它；只有一个仓库的项目从中获益不大。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

当一个工作区里不止一个仓库时，在 Web 或 Desktop 的 **插件** 页启用 **运行脚本**。本包声明了 `dsh.bundle`，profile 会把它作为一层加载并挂载：侧栏的一个 `main` 页面、一个 frame-overlay 弹窗，以及一张默认出现在对话头部、拖拽后会吸附到左右边缘的浮动运行卡片。扫描由 Host 通过自己的路由回答，浏览器半不碰文件系统。

### 安装 Bundle

从 npm 安装：

```sh
dsh plugin --profile <profile> add dsh-run-scripts
```

pnpm 的新版本冷却窗口可能跳过发布不足 24 小时的版本；需要立即安装或可复现安装时写明确版本：

```sh
dsh plugin --profile <profile> add dsh-run-scripts@0.3.1
```

发布流程还会把预构建的 `dsh-run-scripts-<version>.tgz` 与不带版本号的 `dsh-run-scripts.tgz` 附在 GitHub Release 上，作为不依赖 registry 的备选：

```sh
dsh plugin --profile <profile> add https://github.com/mentu420/dsh-run-scripts/releases/latest/download/dsh-run-scripts.tgz
```

如果通过 npx 启动 harness，在同一条命令前加 `npx @deepseek-ai/dsh`。Desktop 自己管理 profile：在 **插件** → **添加插件** 里粘贴同一个 URL，或完全退出应用后用 `--profile desktop` 运行 CLI——装进 `web` profile 的包不会出现在 Desktop 应用里。

装完要重载窗口（`Cmd/Ctrl+R`）：浏览器半是 client bundle，已打开的页面不会自己加载新代码。

从源码 checkout 安装时改为装目录——`npm install && npm run build` 之后，**插件** → **添加插件** → 选择本目录。profile 会链接这个 checkout，所以这里构建出的产物就是运行中的应用加载的代码。

要手动挂载，把本包加入 profile 的 `package.json` 依赖，并在该 profile 的 `cordis.patch.yml` 中插入：

```yaml
- insert:
    - id: run-scripts
      name: dsh-run-scripts
```

### 升级与移除

升级用 `dsh plugin --profile <profile> add dsh-run-scripts@<version>`（或插件管理器里的更新操作）；tarball 安装改为安装下一个 release 的 URL；移除用 `dsh plugin --profile <profile> remove dsh-run-scripts`。在 **插件** 页把本 bundle 关掉只会取消选择配置层，包仍然装着。

### 兼容性

- [DeepSeek (DSH)](https://github.com/deepseek-ai/deepseek-harness) `^0.4.0-rc.1`
- Node.js 24 或更高版本

### 用法

![运行脚本面板：工作区与存储库选择器、脚本搜索、「最近运行」分组、选中包的脚本列表，右上角运行卡片跟踪一个正在运行的脚本](docs/screenshots/panel.png)

1. 侧栏点 **运行脚本**，或按 `Cmd/Ctrl+Shift+R` 在任何位置叫出弹窗，包括输入框里。
2. 用存储库选择器挑一个包——它列出每个仓库的每个 `package.json`，monorepo 的每个子应用各占一条。
3. 找到脚本，点它旁边的圆形运行按钮。面板会给出「test 已启动」这类提示，脚本随后出现在右上角卡片里。按住卡片头部可以拖到任意位置，松手后自动吸附到较近的左右边缘，并记住当前位置。
4. 在卡片里打开识别到的预览地址、读输出、重新运行，或关闭这一行；卡片头部的 `×` 一次停掉全部脚本。脚本一停就自动从卡片移除。
5. 脚本失败时回到面板：失败横幅上的 **查看输出** 是同一个日志视图。

想换包回到第 2 步。搜索框会同时收窄「最近运行」和脚本列表。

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

第一个快捷键在任何位置都生效；三个聚焦快捷键只在弹窗或侧栏页面显示时生效。列表是一条扁平行链加 roving tabindex，所以 `Tab` 只进出它一次，不会逐行跳。

### 配置

**插件** → **运行脚本** → **配置** 可以直接改常用项。保存会写入当前 profile 的插件配置并重新加载这一行，正在运行的脚本会被停止——表单在按钮前就写明了这一点。

当 profile 无法写配置（没有 config editor，或没有所属的 Loader 行）时，同一个表单会变成只读，并指向 `cordis.patch.yml`。

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `scanDepth` | `4` | 仓库内扫描 `package.json` 的目录层数。 |
| `maxRepos` | `80` | 单个工作区最多报告的仓库数。 |
| `maxPackagesPerRepo` | `100` | 单个仓库最多报告的包数。 |
| `maxScriptsPerPackage` | `200` | 单个包最多报告的脚本数。 |
| `maxConcurrentRuns` | `4` | 同时运行的脚本上限。 |
| `maxRetainedRuns` | `20` | 内存中保留的已结束运行数量，供浏览器观察。 |
| `includeNonGitFolders` | `false` | 是否把没有 `.git` 但有 `package.json` 的顶层目录也算作仓库。 |
| `packageManager` | `auto` | `auto`、`npm`、`pnpm`、`yarn` 或 `bun`；自动识别失败时使用。 |
| `scanTimeoutMs` | `12000` | 单次工作区扫描的时间上限。 |
| `scanCacheSeconds` | `20` | 扫描结果的复用时长。 |
| `retainFinishedSeconds` | `60` | 已结束运行在内存中保留多久。 |
| `retainFailedSeconds` | `900` | 失败的运行在内存中保留多久，其输出随之可查。 |
| `logLines` | `400` | 每个运行保留的输出行数上限（另受 256 KiB 字节上限约束）。 |
| `orphanPolicy` | `reap` | `off`、`notify` 或 `reap`；上一次 Host 留下的进程如何处理。`reap` 在启动时回收已验证的残留，`notify` 不处理，`off` 关闭账本与检测。 |
| `orphanGraceMs` | `2000` | 回收残留进程时 `SIGTERM` 之后等多久才升级为 `SIGKILL`。 |
| `orphanRetentionHours` | `72` | 运行账本保留多久，用于残留进程识别。 |
| `shortcutPanel` | `primary+shift+KeyR` | 从任何位置打开运行脚本弹窗的快捷键。 |
| `shortcutWorkspace` | `primary+shift+KeyE` | 视图打开时聚焦工作区选择器的快捷键。 |
| `shortcutRepo` | `primary+shift+KeyK` | 视图打开时聚焦存储库选择器的快捷键。 |
| `shortcutSearch` | `primary+shift+KeyS` | 视图打开时聚焦脚本搜索的快捷键。 |

快捷键写法是 `修饰键+…+Key`：`primary` 在 macOS 上是 ⌘、其他平台是 Ctrl，其余修饰键为 `control`、`alt`、`shift`、`meta`。无效组合、以及两个命令共用同一组合，保存时都会被拒绝。面板显示当前生效的键帽；某个组合被拒绝时会写明原因，而不是静默失效。

要手动改配置，patch 本插件在 profile `cordis.patch.yml` 里的这一行：

```yaml
- id: run-scripts
  config:
    scanDepth: 6
    maxConcurrentRuns: 6
```

### 你会得到什么

- **先选包，再看脚本。** 存储库选择器列出每个仓库的每个包，所以脚本总在拥有它 `package.json` 的目录里执行；`apps/web` 的 `dev` 不会跑到仓库根上。
- **最近运行排在最前。** 可折叠的「最近运行」分组按时间倒序列出本工作区跨项目跑过的命令，带相对时间和仓库名；选中包的脚本紧跟在下面。一个搜索框同时过滤两者，输入时分组自动展开。
- **每个脚本一个运行按钮。** 点脚本名不会启动任何东西，只有旁边那个圆形按钮会；已在运行的脚本，按钮换成运行中的圆点并禁用。
- **一张卡片跟踪所有运行，也能拖动。** 仓库名、脚本名、从输出里识别到的预览地址，以及输出、重新运行和关闭。按住卡片头部可以移动卡片，松手后吸附到左边缘或右边缘，下次打开仍回到保存的位置。脚本一停就从卡片消失，卡片头部的 `×` 一次停掉全部脚本。

  ![运行卡片：仓库、脚本、识别到的预览地址、重新运行与关闭](docs/screenshots/card.png)

- **报错有地方看。** 面板为失败的脚本保留一条横幅，**查看输出** 打开这次运行的输出尾部：stderr 单独着色，带退出码、状态和实际执行的命令。运行中的脚本也能同样实时看。
- **可选桌面通知。** 安装 `dsh-notify-plus` 并打开其中的「脚本运行」开关后，脚本进入终态会弹系统通知：成功、失败（带退出码；打开「正文显示详情」时再带最后一行输出）或停止。点击通知打开该次运行的日志，运行已回收时回到面板。插件本身不需要额外配置。
- **键盘优先，两个入口。** 四个方向键都沿行移动，长按可以连续移动。侧栏条目把运行脚本当页面打开；`Cmd/Ctrl+Shift+R` 把同一个视图当弹窗盖在当前界面上。两边显示同一个包、同一个搜索词，并记住上次的工作区。

### 失败与恢复

退出码非零的脚本会在内存里保留 `retainFailedSeconds`（默认 900 秒），刷新页面也还在，而且面板的失败横幅是从运行表推导出来的——失败之后才打开的页面同样看得到。日志视图会写明实际执行的命令、退出码和状态，可以复制日志，也可以从它重新运行。

某个组合已被别的命令占用时，保存即被拒绝，面板会写明失败原因。扫描超时会报告时间上限而不是空列表；工作区很大时调高 `scanTimeoutMs`。profile 里没有 Workspace registry 或没有 connection fetch 服务时，插件保持惰性：不抛错，面板明确报告扫描不可用。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内幕 —— 点击展开</summary>

本节说明哪一半拥有哪个决策，以及可观测行为从哪来；契约在上文[使用本包](#use-this-package)里。

### 设计理念

- **所有判断都在 Host。** 扫描根必须是 Host 已注册的工作区；启动目录必须在其内部且确实声明了该脚本；并且只执行 `<包管理器> run <脚本>`——浏览器从不发送命令字符串。
- **三个面，一份视图。** 侧栏页面与 frame-overlay 弹窗是同一套组件树、同一份共享 UI 状态，所以包、搜索和「最近运行」不可能各自漂移；卡片读的是 Host 运行表，而不是面板。
- **监督而非交互。** 运行没有 PTY 也没有 stdin，保留最后一行输出和它打印的回环地址，停止时结束整个进程组——先 `SIGTERM`，捕获它的子进程再补 `SIGKILL`。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | Host 入口：读配置、持有运行表、注册面向浏览器的路由 |
| [`src/routes.ts`](src/routes.ts) | Host fetch 路由：扫描、启动、停止、状态、预览与日志，各自回答一个 JSON 信封 |
| [`src/scan.ts`](src/scan.ts) | 工作区扫描：根下每个 Git 仓库，以及每个声明了脚本的 `package.json` |
| [`src/runs.ts`](src/runs.ts) | 启动并监督 `<包管理器> run <脚本>`，含进程组终止 |
| [`src/log.ts`](src/log.ts) | 有界的单次运行输出历史，按行数与字节预算裁剪 |
| [`src/preview.ts`](src/preview.ts) | 去转义序列、行缓冲与回环地址识别 |
| [`src/config.ts`](src/config.ts) | Schemastery 配置项、默认值与校验 |
| [`src/chord.ts`](src/chord.ts) | 键位组合的解析与格式化，两半共用，所以「校验通过」等于「注册得进去」 |
| [`src/protocol.ts`](src/protocol.ts) | 两半交换的纯 JSON 词汇表 |
| [`src/client.ts`](src/client.ts) | 浏览器入口：侧栏页面、弹窗、卡片、运行时词典、快捷键 |
| [`src/client/store.ts`](src/client/store.ts) | 面板与卡片共用的一个可观察 store；运行的真值仍在 Host |
| [`src/client/types.ts`](src/client/types.ts) | 结构化的服务面，含供其它 client 插件消费的只读 `runScripts` 运行表 |
| [`src/client/rows.ts`](src/client/rows.ts) | 扁平行链与移动规则，不依赖 DOM 即可测试 |
| [`src/client/prefs.ts`](src/client/prefs.ts) | 浏览器本地偏好：每个工作区上次的包、最近命令、卡片状态 |
| [`src/client/styles.ts`](src/client/styles.ts) | 一份基于宿主主题 token 的样式表，明暗主题自动跟随 |
| [`cordis.patch.yml`](cordis.patch.yml) | 挂载本插件的 Profile 配置层 |
| [`build.mjs`](build.mjs) | 两半的 esbuild 打包，React 保持外部依赖 |

### 运行流程

扫描从工作区根出发，跳过 `node_modules`、构建产物、缓存、符号链接目录和嵌套仓库，并把每个仓库的包归在它名下。一次启动带着目标目录和脚本名到达；Host 解析真实路径，确认它位于已注册工作区内、且其 `package.json` 声明了该脚本，然后在那个目录里 spawn 包管理器。运行表保存状态、退出码、最后一行、识别到的回环地址和有界日志；浏览器轮询这张表并渲染。停止一次运行会给整个进程组发信号，子进程屏蔽 `SIGTERM` 时升级为 `SIGKILL`。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

上文契约不够时读这些：

- [插件索引与 Discover 页](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md) —— 一个 bundle 怎样变得可被发现，以及索引允许的两种来源形式。
- [插件管理器](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/boot/plugin-manager/README.md) —— 本包依赖的安装目标、更新资格与移除检查。
- [功能预览](docs/DETAIL.md) —— 插件页为这个 bundle 展示的那张单图文档。
- [变更日志](CHANGELOG.md) —— 逐版本的变化。

-----

<a id="model-experience"></a>
## 模型体验

### 模型看到什么

什么也没有。本插件不贡献工具、不写指令、不注入上下文消息，也没有模型会读的宿主行：扫描、启动与监督只通过本插件自己的路由回答浏览器半，面板、弹窗和卡片都活在页面里。

### Token 影响

零。本 bundle 不增加任何工具声明，所以没有请求会因为它多出 schema；面板自身的通信也从不进入 Session。

### KV Cache 影响

无。没有任何内容被追加到请求，所以每个请求可复用的前缀在启用与不启用本 bundle 时完全一致。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

这些限制说明了本 bundle 什么时候不合适、什么时候需要额外照看。它们是当前的包约束，不是与其他脚本运行器的对比。

- **不支持交互式脚本** —— 子进程没有 stdin 也没有 TTY，需要输入的命令、全屏工具都不适用。长时间运行的服务可以：从卡片停止或重新运行。
- **只枚举 `package.json` 脚本** —— `just`、`make`、`turbo` 流水线等不会被列出。
- **只在已注册工作区内操作** —— 扫描根必须是 Host 已注册的工作区，脚本目录必须在其内部。
- **运行表只在内存中** —— 重启 DSH 后卡片清空。最近运行、上次工作区、上次选中的包与卡片吸附位置保存在浏览器 `localStorage`。唯一落盘的是 `~/.dsh/cache/dsh-run-scripts/runs` 下的运行账本，它的唯一用途是让上一次会话留下的进程能被认出来。
- **残留清理依赖账本** —— 卸载插件时会停掉所有运行中的脚本（先 `SIGTERM`，宽限期后再 `SIGKILL`）；退出 DSH 时向脚本发送 `SIGTERM`，并在进程退出后移除本 Host 的账本记录。默认 `orphanPolicy: reap` 会在下次启动时回收崩溃 Host 留下的已验证残留；如果 Host 在写出账本之前就被杀掉，它留下的进程无法被找到。把 `orphanPolicy` 设为 `off` 可以让插件完全不读写账本。
- **输出只在内存里** —— 每个运行最多保留最后 `logLines` 行、256 KiB；更早的行被丢弃时日志会说明，重启 DSH 后所有输出清空。
- **预览地址是启发式识别** —— 只识别进程输出的回环地址（`localhost`、`127.0.0.1`、`[::1]`、`0.0.0.0`）。
- **Linux 浏览器没有默认快捷键** —— 宿主对 Linux Web 只放行固定的几种组合，四个快捷键在该平台默认都不绑定；需要在 **设置** → **快捷键** 里自行绑定。
- **面板一次只显示一个包** —— 这是选择器的目的，代价是无法一屏看到整个工作区的所有脚本；换包用存储库选择器切换。
- **尚未发布到 npm** —— 发布产物只有 release 上的预构建 tarball，所以 `dsh plugin add dsh-run-scripts` 会失败，没有下载量数据，只收录 npm 包的目录也无法提供版本。
- **tarball 安装没有更新路径** —— 换版本就是装下一个 release 的 URL；插件管理器对 tarball 依赖不提供 registry 或 Git 更新。
- **延期：Discover 索引条目** —— 索引格式只能填 npm 包或 Git commit，而本仓库是在发版时构建而非在 Git 安装上构建，所以条目要等包上了 npm。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文 —— 点击展开</summary>

本开发备注是维护者的工作上下文。已发布的行为与限制以上文章节和源码为准。

```sh
npm install
npm run verify     # 类型检查、测试、构建、打包断言
npm pack --dry-run # 查看将会发布的文件
```

`npm run build` 产出 `lib/index.js`（Host）与 `lib/client.js`（浏览器端）。浏览器端是 CommonJS 模块，外层包成 Harness 页面期望的 loader 调用；React 保持外部依赖，不会打包第二份。这两个 `lib/` 文件是构建产物、不入 Git，所以 `github:` 源码安装拿不到可加载的 bundle，不是受支持的安装路径——它需要 `prepare` 脚本再加上 pnpm 的构建授权。

发版由 tag 驱动：推送 `v<version>` 会运行 `.github/workflows/release.yml`，依次校验、打出 `dsh-run-scripts-<version>.tgz` 与稳定名副本 `dsh-run-scripts.tgz`、把两者附到 GitHub Release，并同步仓库 topics（含 `dsh-plugin`）。npm 发布与 registry 确认两步只在配置了 `NPM_TOKEN` 时运行，所以没有 registry 账号也能发版；provenance 需要 `id-token: write`，已经授予。`GH_TOKEN` 需要仓库管理权限来调 topics API——classic PAT 勾 `public_repo`，或 fine-grained token 勾 `Administration: write`。仓库中不保存任何令牌。

测试覆盖扫描、输出解析、运行监督、HTTP 面、行链、偏好设置，以及文案与样式一致性。CI 未验证的部分：装进真实运行中 profile 的安装结果，以及 Desktop 的 **添加插件** 路径；对外宣布发版前请手动核对这两项。

</details>

## 参与贡献

发现问题和改进建议请开 [Issue](https://github.com/mentu420/dsh-run-scripts/issues)；改代码前先跑一遍 `npm run verify`，PR 带上它通过的结果即可。

## 许可

MIT
