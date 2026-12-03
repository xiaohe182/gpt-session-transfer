# 1.0.0 官网登录恢复验证

测试日期：2026-10-19。测试输入为用户指定的 `E:\Codex相关\test.txt`。

**结论：通过。** 完整网页 JSON 中包含有效的 `sessionToken`，1.0.0 扩展可将其恢复为浏览器的真实登录 Cookie。导入后官网原生接口识别为对应账号，网页不再显示登录入口；刷新、关闭并重启测试浏览器后仍保持登录。

## 实际验证

| 项目 | 实测结果 |
| --- | --- |
| 测试浏览器 | 真实 Chromium，无头模式，普通 Chromium User-Agent |
| 初始 ChatGPT Cookie 数量 | 0，独立新建浏览器配置 |
| 导入方式 | 真实加载 1.0.0 扩展，在面板选择 `test.txt`，点击“导入并登录 ChatGPT” |
| 登录凭据恢复 | `sessionToken` 分为 2 个 HttpOnly、Secure Cookie 写入 |
| 导入后官网原生 `/api/auth/session` | HTTP 200，`loggedIn: true` |
| 官网账号与导入 JSON 核对 | 用户 ID、邮箱均一致；报告仅记录布尔结果 |
| 登录入口及登录弹窗 | 均未显示 |
| 网页刷新后 | 官网仍确认已登录，账号一致，输入框可见 |
| 浏览器关闭并重启后 | 官网仍确认已登录，账号一致，输入框可见 |
| 重启时的扩展状态 | 已禁用扩展，扩展 Worker 数量 0；官网仍凭浏览器 Cookie 保持登录 |
| 面板输入框 | 导入后已清空 |
| 测试清理 | 浏览器已关闭，临时浏览器配置已删除，用户原始文件保留 |

本次测试使用官网原生会话，不替换会话响应，也不在官网注入登录界面。没有发送聊天消息或进行上传、支付等操作；本报告验证登录恢复和登录保持。

## 实现要点

- 使用 JSON 中的 `sessionToken`，而不是仅使用 `accessToken`。
- 恢复 `__Secure-next-auth.session-token`；长值使用数字后缀分段，兼容浏览器单 Cookie 容量限制。
- 写入后请求官网原生会话接口，以对应账号的实际返回结果确认登录。
- 会话被拒绝或账号不符时回滚导入前的 Cookie。网络无法确认时标为待确认。
- 当前验证证明用户提供的这一份完整 JSON 可以恢复本次浏览器登录。会话被撤销、过期或官网机制变化后，结果可能不同。

## 证据

- `output/playwright/login-import-v2-result.json`：真实扩展导入、原生接口、刷新及禁用扩展后重启的完整布尔结果。
- `output/playwright/login-import-v2-panel.png`：官网已确认登录、账号核对一致的面板截图。
- `output/playwright/login-import-v2-page.png`：登录后网页截图，侧栏及身份标题已遮罩。
- `output/playwright/native-session-cookie-result.json`：独立的原生 Cookie 恢复对照测试。

7 项本地自动化检查也已通过，覆盖会话字段校验、长 Cookie 分段、原生账号核对、写入失败和拒绝会话时的回滚、本机退出范围。安装包不包含用户会话文件、真实令牌或身份原文。
