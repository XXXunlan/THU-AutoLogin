# 架构与技术交接 (v1.4.0)

本项目处理 Windows 桌面端前台 Edge 下清华统一身份认证的自动登录，涵盖 Info/学堂未登录页自动触发与统一认证页自动填充，不定时访问网站续期，也不要求将账号写入代码。

## 代码定位

| 需求或问题 | 优先检查 | 注意事项 |
| --- | --- | --- |
| 页面未触发 | `extension/manifest.json`、`extension/page.js` 开头、`extension/worker.js` 的 `handle` | 三处来源与路径判断必须保持一致 |
| 业务名或控件不匹配 | `page.js` 的 `heading`、`inspect`、`official`、`infoLanding`、`learnExpiredBtn` | 补充真实 DOM 结构到 `extension.test.mjs` |
| 等待、暂停、冷却、重复提交 | `worker.js` 的 `handle` / `getLastSent`、`page.js` 的 `run` | 核对 `tab`、`documentId`、`phase`、`lastSent` 与焦点 |
| 弹窗与本机账号 | `extension/popup.html`、`extension/popup.js`、`native/ThuLocal.cs` | 核对状态文案与 Native Messaging 消息格式 |
| 本机组件连接异常 | `native/install.ps1`、`native/test.mjs` | 先核对扩展 ID 与 `host.json` 中的 `allowed_origins` |

## 四条入口路径

| 入口 | 识别与触发方式 | 成功标志 |
| --- | --- | --- |
| 清华大学信息门户（Info） | `info.tsinghua.edu.cn` 的 `/`、`/f/login`、`/f/info/xxfb_fg/xnzx/index`、`/f/info/xxfb_fg/xnzx/stu/index`；未登录时点击可见 `.onload`（桌面 `.tab_line > .onload` 或窄屏 `#subnavmini .onload`） | 存在 `#userLoginedTag`、`#logout`、`.tab.active` 或退出链接（常见落点为「我的工作台」`/f/info/gxfw_fg/common/index`） |
| 网络学堂 | `learn.tsinghua.edu.cn` 的 `/` 或 `/f/login`（点击 `#loginButtonId`），以及 `/f/wlxt/...` 登录超时页（标题含「登录超时」或 `.infoo` 含「您未登录或登录失效」且 `a.chongxin` 的 `onclick` 指向 `top.document.location='/'`，经 `relogin -> start` 衔接） | 学生首页 `/f/wlxt/index/course/student/` 出现指向同源 `allcourse` 的「全部课程内容」 |
| 业务统一认证页 | `id.tsinghua.edu.cn/do/off/ui/auth/login/form/<id>[/0]`；提取「您即将登录」后的完整业务名，匹配内置「清华大学信息门户」「网络学堂2018」或弹窗 `extra` 精确名单 | 跳转回 Info 或学堂后自动确认成功，其余自选系统由目标页确认 |
| 统一账号独立登录 | `id.tsinghua.edu.cn/f/login`（标题含「用户电子身份服务系统」且存在 `form#zhmi`，内部代号 `@id`，不可用于业务页） | 进入 `/f/account/settings`；退出后停留在 `/f/welcome`，不自动触发 |

### 密码表单校验条件

Edge 自动填充通过 `inspect` 与 `:autofill` 判断；本机 DPAPI 补填额外要求通过 `official`（POST、同源、唯一可见控件与官方提交调用）：

| 表单 | 用户名 | 密码 | 提交控件 |
| --- | --- | --- | --- |
| `#theform`（业务认证页） | `#i_user` | `#i_pass` | `a[type=button]`，`doLogin()` |
| `#zhmi`（独立登录页） | `#username` | `#password` | `button[type=button]`，`$.submitForm()` |

## 页面与后台状态流

1. `page.js` 仅在顶层页面运行；`worker.js` 从 `sender` 读取来源、标签页与 `documentId`，通过 `enqueue` 串行更新状态。
2. `storage.session` 维护 `flow`（60 秒有效期）、`status`、`skip`（15 秒一次性退出跳过）与按业务名独立计时的 `lastSent`（15 秒提交冷却）。
3. 状态流转为 `relogin`（仅学堂超时页）→ `start` → `form` → `sent` / `blocked` → `success`。新前台认证页可接替等待中的 `form`；已进入 `sent` 的提交受冷却保护，且不同业务互不阻塞。
4. 认证页每 300ms 采样，连续两次为同一组控件后才动作：优先使用 Edge `:autofill`；约 1.2 秒后密码仍空且未发生用户交互时，向后台请求一次 `vault`，提交前先获取 `submit` 许可并复核 DOM。
5. 点击 Info `#logout` 或学堂「退出登录」时，记录同标签同业务 15 秒 `skip` 并清除该业务 `lastSent`，保证退出后停留公开页不立即回弹；点击弹窗「暂停」全局停用，保存本机账号时自动恢复并重置状态。

## Windows 本机组件

- `native/install.ps1` 用 .NET Framework 编译器将 `native/ThuLocal.cs` 编译为 `%LOCALAPPDATA%\THU-Login-Design\host\ThuLocal.exe`，按扩展绝对路径（盘符大写、UTF-16LE、SHA-256 前 16 字节映射 `a-p`）生成固定扩展 ID 写入 `Allowed.cs` 与 `host.json`，并注册到 `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\cn.thu.local_login`。
- 组件按标准输入输出处理 4 字节小端长度前缀的 UTF-8 JSON（`ping` / `seal` / `open`），单次请求即退出，禁止向标准输出打印调试内容。
- 弹窗保存前先 `seal` 再 `open` 回读校验，仅将密文 `sealed`、暂停状态 `paused` 和额外名单 `extra` 写入仅限受信任上下文访问的 `storage.local`。

## 排查与后续方向

- **已有密码不点击**：检查弹窗状态、窗口焦点、表单内可见按钮是否唯一、密码框是否匹配 `:autofill`。
- **本机组件未连接**：核对弹窗显示的扩展 ID 与 `host.json` 的 `allowed_origins`，并运行 `node native/test.mjs`。
- **后续改进**：区分 `submit` 已许可与已点击状态；在不记录字段值前提下展示最近一次填充来源（Edge / 本机）。锁屏、后台定时与多账号尚未纳入实机验收。
