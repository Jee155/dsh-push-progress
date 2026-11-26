# Git 推送进度（DSH 插件）

DSH 桌面端的推送过程可视化插件：当当前会话的 **agent 调用 `git_push` 工具**推送仓库时，页面自动弹出一个磨砂玻璃全屏面板，实时显示阶段进度、对象数、已写入量、速度、约剩时间和 git 原始输出；运行中可取消，失败可重试，重试结果会通知回 agent。

## 工作机制

- **Host 半**（`index.js`）
  - 注册模型可调用的 `git_push` 工具（`repo`、`remote`、`branch`、`forceWithLease`、`setUpstream`）。
  - 用 `workingDirectory.ensure` 解析当前会话目录，`git rev-parse --show-toplevel` 校验仓库。
  - `spawn git -C <repo> push --progress ...`，解析 stderr（`lib/progress.js`），把状态写入 `StateStore`。
  - 通过 SSE `GET /git-push/stream` 推送状态；`POST /git-push/cancel` 终止进程树；`POST /git-push/retry` 用同一参数重跑，完成后 `agent.followup()` 通知该会话 agent。
  - 全局系统提示词增加一行：推送优先使用 `git_push`，不要直接在 shell 跑 `git push`。
- **Client 半**（`client.js`）
  - 注册 `shell.overlay` 全屏浮层（关闭时不渲染）。
  - 注册会话标题栏按钮（`conversation.session.header.utilities`），运行中显示百分比。
  - 自动打开：收到 `status: running` 的快照时展开；手动关闭后本次推送不再自动弹出。
  - 全部颜色来自 DSH 主题 token（`--dsw-alias-*`），进度条与主按钮使用 `--dsw-alias-brand-primary`；面板为 `backdrop-filter` 磨砂玻璃。

## 安装

在 DSH 中由插件管理器安装本目录：

```text
plugin_manager install_bundle → target: E:\工程文档\dsh-git-push-visualizer
```

安装后建议刷新页面或重启 DSH，使客户端 bundle 生效。插件启停影响整个 profile。

## 配置

profile 的 `cordis.patch.yml` 中该行的 `config`（全部可选）：

```yaml
- id: git-push-visualizer
  config:
    gitPath: git            # git 可执行文件
    autoOpen: true          # 推送开始自动打开面板
    maxLogLines: 300        # 面板保留的原始输出行数
    notifyAgentOnRetry: true # 面板重试结束后通知 agent
    runTimeoutMs: 600000    # 单次推送超时（毫秒）
```

## 行为细节

- 同一时刻只允许一个推送；第二个 `git_push` 会直接报错。
- 取消使用 `taskkill /PID <pid> /T /F`（Windows），能结束 `git-remote-*`、`ssh` 等子进程。
- 失败时向 agent 返回 git 的错误原文与日志尾部；面板显示“重试”按钮。
- 推送参数由 agent 决定；插件不提供手动推送入口，也不做推送历史。
- 认证依赖系统 Git 配置（SSH agent / Git Credential Manager）。插件设置 `GIT_TERMINAL_PROMPT=0`，终端型密码提示会直接失败并在面板中显示错误。

## 已知限制

- 只覆盖 `git_push` 工具：agent 若坚持在 shell 里执行 `git push`，不会出现面板（提示词只是引导，不拦截）。
- 只做 push，不做 fetch/pull/clone。
- 推送历史不落盘；刷新页面后只能看到当前/最近一次运行状态。
- 极小推送可能只有 `done` 行，面板会从 running 很快跳到成功。

## 远端兼容性（Gitee / GitLab / GitHub）

`git_push` 只做一件事：在本机运行 `git push --progress`，因此不与任何托管平台绑定：

- Gitee、GitLab、GitHub、自建 Gitea 等任何 Git 远端都能用；计数、压缩、传输阶段、字节和速度直接来自本机 git 的 stderr。
- 远端处理阶段（`remote:` 行）取决于服务端；Gitee 可能只返回简短横幅或拒绝原因，面板会自动进入完成/失败状态，不影响使用。
- HTTPS 远端需要事先在系统 Git 里配置凭据（凭据管理器、凭据文件或 SSH key）。插件设置 `GIT_TERMINAL_PROMPT=0`，不会在终端里等待密码；认证失败会作为错误显示在面板中。
- 默认分支叫 `master` 还是 `main`、`origin` 指向哪里，都由仓库自身决定，插件不写死。

## 路由与安全

均为本机同源，要求请求头 `x-dsh-git-push: 1`：

- `GET /git-push/stream`（SSE 状态流）
- `GET /git-push/state`（JSON 快照，调试用）
- `POST /git-push/cancel`
- `POST /git-push/retry`

没有“启动推送”的 HTTP 路由，推送只能由 agent 的工具调用发起。

## 开发

```powershell
cd E:\工程文档\dsh-git-push-visualizer
node --check index.js
node --check client.js
node --test
```

测试使用临时本地 bare 仓库，不会访问任何远端。
