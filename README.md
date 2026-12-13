# 清华统一登录助手 (THU AutoLogin)

面向 Windows 平台 Microsoft Edge 的清华统一身份认证自动登录扩展（v1.4.0）。打开 Info 或网络学堂时自动发起登录并完成认证，优先使用 Edge 自动填充，可选搭配 Windows DPAPI 本机组件在密码框为空时补填。

> 开发者文档：[架构说明](docs/ARCHITECTURE.md) · [测试与验收](docs/TESTING.md)

## 功能特性

- **网站界面自动发起登录**：前台打开 Info 公开首页（含学生版）或网络学堂登录页/登录超时页时，自动触发登录流程并跳转完成统一认证，无需手动点击「登录」。
- **统一认证页自动填充与提交**：支持业务认证页（默认内置「清华大学信息门户」「网络学堂2018」，可在弹窗按完整业务名追加其他校内系统）与独立登录页（`id.tsinghua.edu.cn/f/login`）。
- **Edge 优先 + 可选本机 DPAPI 补填**：若 Edge 已完成自动填充直接提交；约 1.2 秒后密码仍为空时，仅在核对官方密码表单与账号一致后调用本机加密凭据补填。
- **防误触与安全边界**：仅在前台聚焦顶层页面运行；出现验证码、报错、账号不一致或用户手动输入时立即停手；Info/学堂点击退出后自动跳过本标签 15 秒内首次返回登录页；各业务独立 15 秒防重复冷却；弹窗支持随时暂停或清除本机账号。

## 安装与使用

### 1. 加载扩展

1. 将仓库克隆到固定目录（后续**请勿移动目录**，否则扩展 ID 会变化）。
2. 在 Edge 打开 `edge://extensions/`，开启「开发人员模式」。
3. 点击「加载解压缩的扩展」，选择仓库内的 `extension` 目录。

### 2. 可选：启用本机加密账号（Windows DPAPI）

如果仅使用 Edge 自带密码自动填充，可跳过此步。若希望在密码框为空时自动补填：

1. 在仓库根目录的 PowerShell 中运行（依赖 Windows PowerShell 与 .NET Framework 4.x，同一 Windows 用户只需注册一次）：

   ```powershell
   .\native\install.ps1
   node native/test.mjs
   ```

2. 在 `edge://extensions/` 重新加载扩展。
3. 点击工具栏扩展图标，在「本机账号 · Windows 加密」中输入学号和密码并点击「保存并启用」，提示「已加密保存」即可。

> 若弹窗显示「未连接本机组件」或移动过仓库目录，重新运行 `.\native\install.ps1` 并重载扩展即可。

### 3. 日常使用

- 直接在前台打开 `https://info.tsinghua.edu.cn/` 或 `https://learn.tsinghua.edu.cn/` 即可自动完成登录。
- 如需支持其他使用清华统一认证的校内系统，在弹窗「自动登录的校内系统」中逐行填写认证页「您即将登录」后的完整系统名称并保存。
- 点击弹窗「暂停」可全局停用自动登录；点击「清除本机账号」仅清除扩展保存的密文，不影响 Edge 自身保存的密码。

## 安全与隐私

- **最小权限范围**：仅注入 `info.tsinghua.edu.cn`、`learn.tsinghua.edu.cn` 及 `id.tsinghua.edu.cn` 指定登录路径，不扩展至通配校内域名。
- **本地加密与隔离**：使用 Windows DPAPI（`CurrentUser`）加密，密文仅存于受信任扩展上下文的 `storage.local`；本机组件通过 Native Messaging 标准输入输出通信，不监听端口、不联网、不落盘明文。
- **使用提醒**：DPAPI `CurrentUser` 无法隔离同一 Windows 账户下的其他程序，请仅在个人设备保存本机账号。

## 开发与测试

日常使用无需 Node.js。开发测试环境使用 Node.js 24：

```powershell
npm ci --ignore-scripts --no-audit --no-fund
node --test extension.test.mjs
node native/test.mjs
```

详细验收步骤与基线见 [docs/TESTING.md](docs/TESTING.md)。

## 许可证

本项目基于 [MIT License](LICENSE) 开源。
