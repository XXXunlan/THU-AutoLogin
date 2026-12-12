# 测试与验收 (v1.4.0)

## 本地自动化测试

在仓库根目录执行（Node.js 24）：

```powershell
npm ci --ignore-scripts --no-audit --no-fund
node --test extension.test.mjs
node native/test.mjs
```

- `extension.test.mjs`（63 项）：基于 jsdom 与模拟扩展接口，实际运行 `extension/page.js`、`extension/worker.js` 和 `extension/popup.js`，覆盖 Info/学堂首页自动触发、学堂登录超时续登、两类统一认证表单、Edge 自动填充与本机 DPAPI 补填、退出跳过、防循环、按业务冷却隔离、验证码/报错停手及弹窗交互。
- `native/test.mjs`：使用随机测试数据验证当前 Windows 用户已安装的本机组件（扩展来源限制、`ping`、DPAPI 加解密往返与篡改密文拒绝）。切勿为跑此测试在另一份克隆中重新执行 `native/install.ps1`。
- `decision.test.mjs`（23 项，可选运行）：覆盖早期 `decision.mjs` 状态机原型，当前扩展行为以 `extension.test.mjs` 为准。

## 真实 Edge 验收清单

修改扩展后，在 `edge://extensions/` 重新加载扩展并确认无错误。每轮仅操作一个前台标签，遇验证码或报错立即停止，不记录任何账号、密码、Cookie、完整跳转参数或含个人资料的截图；验收后保持账号可用。

1. **Info 公开首页冷启动 + 退出跳过**：在统一账号未登录（`id.tsinghua.edu.cn/f/welcome`）且 Info 未登录状态下访问 `https://info.tsinghua.edu.cn/`，确认自动触发 `.onload` 完成统一认证并进入「我的工作台」；点击「退出」后确认停留在公开首页不回弹。
2. **网络学堂公开页 + 登录超时页 + 退出跳过**：退出学堂后打开 `https://learn.tsinghua.edu.cn/`，确认自动点击登录完成认证进入学生首页并出现「全部课程内容」；点击「退出登录」后停留在 `/f/login`；未登录状态下直接访问 `/f/wlxt/index/course/student/` 触发登录超时页，确认自动跳转并完成重新登录。
3. **统一账号独立登录**：在 `https://id.tsinghua.edu.cn/f/welcome` 手动点击「登录」进入 `/f/login`，确认不操作表单即自动进入 `/f/account/settings`。

## v1.4.0 验收记录 (2026-12-12)

- **本地模拟测试**：`extension.test.mjs` 63/63 通过，`decision.test.mjs` 23/23 通过。
- **Windows 本机组件测试**：`node native/test.mjs` 通过。
- **Windows 前台 Edge 实机验收**：在统一账号未登录（`/f/welcome`）条件下验证 Info 公开首页自动登录至「我的工作台」、Info 退出跳过、学堂 `/f/login` 自动登录至「全部课程内容」、学堂退出跳过及学堂登录超时页自动续登，全程无需手动点击且扩展错误面板零新增错误。尚未单独隔离 Edge 自动填充与 DPAPI 补填路径，也未验证后台标签或锁屏场景。
