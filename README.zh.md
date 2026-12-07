[English](README.md) | 中文

# dsh-run-scripts

在 DeepSeek Harness 的工作区里直接运行各个仓库的 `package.json` 脚本，不用打开终端。

![运行脚本面板：工作区选择、仓库列表，以及每个脚本自己的运行按钮](docs/screenshots/panel.png)

## 功能

- **扫描工作区，而不是维护一份固定清单。** 自动发现工作区根目录下的每个 Git 仓库，以及每个仓库里所有声明了脚本的 `package.json`。像营销助手 H5 这种多子项目仓库是一个仓库，子应用作为它的包出现——因为脚本必须在拥有该 `package.json` 的目录里执行。
- **按需运行单个脚本。** 每个脚本行前面有独立的圆形运行按钮，点脚本名本身不会启动任何东西。
- **只保留一张卡片。** 浮动卡片固定在对话区右上角，列出所有正在运行的脚本，包含仓库名、脚本名、从输出里识别到的预览地址，以及重新运行/关闭按钮。脚本一结束就自动从卡片移除，没有内容时卡片消失；最小化后只剩图标与运行数量，并保持最小化直到你还原。
- **可控制展示哪些仓库。** 仓库自动扫描；工作区选择器旁的「查看」按钮会弹出全部仓库清单，从列表移除过的仓库随时勾回来即可恢复。选择按工作区记忆，并会记住上次打开的工作区，重启后自动打开。
- **记住跑过的命令。** 展开仓库时，最近运行过的命令会显示在完整脚本列表上方，每条都可以用垃圾桶按钮删除。多子项目仓库的子应用是可折叠的包分组。
- **纯键盘可用。** 在列表里 `↑`/`↓` 移动、`←`/`→` 收起或展开仓库与包分组、`Enter` 运行当前脚本或切换分组、`Esc` 收起当前仓库；任何位置都可以用 `Cmd/Ctrl+Shift+R` 打开面板。

![对话区右上角的运行卡片：每个正在运行的脚本一行，含预览、重新运行与关闭](docs/screenshots/card.png)

## 安装

npm 上发布之后可以直接：

```sh
dsh plugin add dsh-run-scripts
```

在此之前，用本地目录安装：**插件** → **添加插件** → 选择本目录。profile 会链接这个 checkout，
所以这里 `npm run build` 的产物就是运行中的应用加载的代码。

然后重载窗口，在侧栏打开**运行脚本**。

需要 DeepSeek Harness `>=0.2.1 <0.3.0`，Node.js 24 或更高版本。

## 使用

1. 从侧栏打开**运行脚本**，或按 `Cmd/Ctrl+Shift+R`。
2. 打开了多个工作区时，在工具栏切换。
3. 展开仓库，点脚本前的圆形运行按钮。
4. 看右下角的卡片。预览按钮上直接显示识别到的地址；点击它（或按住 `Cmd`/`Ctrl` 点击）用浏览器打开。
5. 用停止按钮结束脚本，或用关闭按钮结束并移除。两者都会终止进程，进程结束后该行即从卡片移除。卡片贴着对话区右边缘，打开右侧栏时它会跟着移动而不是被盖住。

## 配置

**插件** → **运行脚本** → **配置** 可以直接改常用项；保存会写入 profile 并重新加载插件，
正在运行的脚本会停止。同样的配置项，手动改 profile 时是：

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

## 限制

- **不支持交互式脚本。** 子进程没有 stdin 也没有 TTY，需要输入的命令、`read`、全屏工具都不适用。长时间运行的服务可以：从卡片停止即可。
- **只枚举 `package.json` 脚本。** `just`、`make`、`turbo` 流水线等不会被列出。
- **只在已注册工作区内操作。** 扫描根必须是 Host 已注册的工作区，脚本目录必须在其内部。
- **Host 不持久化。** 运行记录只在内存中，重启 DeepSeek Harness 后卡片清空。隐藏仓库与最近运行保存在浏览器 `localStorage`。
- **预览地址是启发式识别。** 只识别进程输出的回环地址（`localhost`、`127.0.0.1`、`[::1]`、`0.0.0.0`）。

## 开发

```sh
npm install
npm run verify     # 类型检查、测试、构建、打包断言
npm pack --dry-run # 查看将会发布的文件
```

`npm run build` 产出 `lib/index.js`（Host）与 `lib/client.js`（浏览器端）。浏览器端是 CommonJS 模块，外层包成 Harness 页面期望的 loader 调用；React 保持外部依赖，不会打包第二份。

## 发布

`.github/workflows/release.yml` 在 `v*` tag 上发布 npm，然后同步仓库 topics（含 `dsh-plugin`），让按 topic 自动发现的社区目录能收录。需要两个仓库 Secrets：

- `NPM_TOKEN` —— 只含本包发布权限的 npm Granular Access Token。
- `GH_TOKEN` —— 允许修改仓库管理（topics）的令牌：classic PAT 勾 `public_repo`，或 fine-grained token 勾 `Administration: write`。

仓库中不保存任何令牌。

## 许可

MIT