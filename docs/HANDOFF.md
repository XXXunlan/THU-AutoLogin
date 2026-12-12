# v1.3.1 技术交接

本项目处理清华统一身份认证过期后的重新登录，不定时访问网站续期。当前已验证 Windows 桌面上的前台 Edge。用户希望打开常用业务系统后尽量无需操作。无需把账号写入源代码或交给模型。

## 从哪里开始改

| 需求或症状 | 优先读 | 配套检查 |
| --- | --- | --- |
| 网址没有触发 | extension/manifest.json 的 matches、page.js 开头、worker.js 的 handle | 三处路径判断要一致。manifest 只决定能否注入 |
| 业务名或控件不匹配 | page.js 的 heading、inspect、official | 用实际页面结构补 extension.test.mjs，包含导航和隐藏控件 |
| 等待、暂停、重复登录 | worker.js 的 handle、update，page.js 的 run | 查 tab、documentId、阶段、计时和焦点 |
| 弹窗状态与本机账号设置 | popup.html、popup.js 的 render、initVault | 对照 worker.js 状态与 native/ThuLocal.cs 消息格式 |
| 本机组件连接失败 | native/install.ps1、native/test.mjs | 先做只读诊断，详见下文 |
| 只添加同结构业务 | 弹窗「自动登录的校内系统」 | 先填认证标题里的完整名称，无需写新脚本 |
| 生成图标 | icons.py | 可选 Python 与 Pillow，仓库已有 PNG，正常安装不需要生成 |

## 三条路径

| 入口 | 如何识别 | 登录后的观察点 |
| --- | --- | --- |
| 网络学堂 | learn.tsinghua.edu.cn 的 / 或 /f/login，页面按钮 #loginButtonId。已有统一会话可直接返回 | 学生首页 /f/wlxt/index/course/student/ 上指向同站 allcourse 的「全部课程内容」 |
| Info、学堂和同类业务认证页 | id.tsinghua.edu.cn/do/off/ui/auth/login/form/ 单段标识，可带 /0。标题「您即将登录」后是完整业务名称 | Info 的「我的工作台」由测试者确认。扩展没有 Info 业务页权限 |
| 统一账号独立登录 | id.tsinghua.edu.cn/f/login，标题与 form#zhmi，内部代号 @id | 账号设置 /f/account/settings。退出后到 /f/welcome，点击「登录」才进入表单 |

业务标题去掉空白和私用区图标字符。内置「清华大学信息门户」和「网络学堂2018」，其余按本机额外名单精确匹配。独立页没有业务标题，@id 不可用于业务页。扩展不代点其他业务网站自己的入口，也不处理 HTTP Basic Auth。

两类表单的本机填充条件如下。两者均要求 POST、同源、唯一可见表单控件和正确的提交目标。

| 表单 | 用户名 | 密码 | 原有登录控件 |
| --- | --- | --- | --- |
| #theform | #i_user | #i_pass | a[type=button]，doLogin() |
| #zhmi | #username | #password | button[type=button]，$.submitForm() |

独立页导航也含「登录」，只能在用户名所属表单内找提交控件。业务页可能有同名隐藏字段或其他认证方式。Edge 填充与本机填充的检查不同，前者通过 inspect 和 :autofill，后者还要通过 official。修改任一分支后都要分别测试。

## 页面与后台如何协作

1. page.js 只在顶层运行。学堂可发送 start，认证页可独立发送 inspect。无需先经过学堂。后台从消息发送者取得来源、标签与文档 ID，串行处理状态更新。
2. 页面等焦点，检查标题和可见表单。约每 300 毫秒采样，连续两次为同一组控件才继续。优先采用 Edge 已填的非空账号和匹配 :autofill 的密码。约 1.2 秒后密码仍空，才尝试 vault。若用户已开始交互，停止本机补填。已有用户名与本机账号不一致时，不覆盖。
3. 后台仅对当前文档的有效流程响应一次 vault，再次校验服务名。submit 先登记提交许可，页面复核后再点击网站原有控件。**sent 只表示已获提交许可**，此后页面可能变化或失焦，只有学堂成功标志会触发 success。
4. storage.session 保存 flow、status、skip、lastSent。flow 从 start 到 form，再到 sent 或 blocked，期限 60 秒。页面约等待 45 秒，后台标签定时器可能被节流。新前台文档可接替等待中的认证页，旧文档不能继续请求凭据。lastSent 只记录最近一次业务，防重复窗口 15 秒，未维护每个业务的独立历史。学堂起始页另有防循环判断。
5. 点学堂「退出登录」后，对同标签接下来 15 秒内首次进入的公开登录页跳过一次。事件发生在网站确认框之前，取消也可能留下短暂跳过状态。扩展弹窗「暂停」是全局持久设置。保存本机账号时会恢复启用并重置流程。

## Windows 本机组件

native/install.ps1 使用 .NET Framework 编译器生成 ThuLocal.exe。脚本按扩展绝对目录计算 Edge 解压缩扩展 ID，盘符转大写，路径用 UTF-16LE 编码，SHA-256 前 16 字节的每个十六进制位映射到 a 至 p。生成的 Allowed.cs 和 host.json 都限制为一个扩展来源。

- 安装位置为 %LOCALAPPDATA%\THU-Login-Design\host，注册表项为 HKCU\Software\Microsoft\Edge\NativeMessagingHosts\cn.thu.local_login。默认值指向 host.json。每位 Windows 用户共用这一个同名注册项，不要用另一份工作树覆盖它。
- 弹窗通过 Native Messaging 发送 ping、seal 和 open。组件从标准输入读取四字节长度与 UTF-8 JSON，返回一条消息后退出。没有监听端口。不要向标准输出添加调试文本。
- 弹窗保存前会试解密并比对，只有密文 sealed、暂停开关 paused、业务名单 extra 写入 storage.local。后台限制该存储区只对受信任的扩展上下文开放。登录时明文短暂经过组件、后台与目标页面。DPAPI CurrentUser 不能隔离同一 Windows 用户下的其他程序。
- 组件不保存独立密码文件。删除扩展、切换浏览器配置文件或变更扩展 ID 后，原来的本机数据可能无法使用。清除本机账号不会删除 Edge 保存的密码。

## 常见故障与后续工作

| 现象 | 下一步 |
| --- | --- |
| 已有密码点不动 | 先检查弹窗状态、页面焦点、表单内可见按钮数量、:autofill。不要采集字段值 |
| 弹窗显示未连接 | 对照弹窗扩展 ID、host.json 的 allowed_origins、注册表路径。运行 node native/test.mjs。这个测试不经过 Edge，仍需用弹窗确认 |
| 已填学号但密码空 | 检查是否设置本机账号、是否出现 mismatch、hostError 或 unknownForm。Edge 可显示填充预览而脚本尚未读到非空状态 |
| 多标签偶发停留 | 检查当前文档是否被新标签接替、15 秒间隔和 60 秒流程。旧版遗留标签需要刷新。扩展只对前台页发起提交 |
| 跳回网站但没进业务 | 确认实际业务主页。不要把进入域名、sent 或测试替身返回成功当成实机登录 |

优先改进项包括按业务分别记录提交冷却时间、区分已许可与已点击、在不记录表单值的前提下显示最近一次填充来源。锁屏、后台定时任务、多账号和新增业务没有实机验收记录。当前实现要求窗口焦点，不应承诺无人值守后台登录。

[测试与验收记录](TESTING.md) · [安装与使用](../README.md)
