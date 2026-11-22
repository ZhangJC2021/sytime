# iOS 验证记录

2026-11-15，本机 Xcode 27.2，iOS / iPadOS 27.2，原生 SwiftUI 应用。

| 检查                                                         | 结果                                                                                                                  |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| iPhone 18 Pro                                                | 17 项单元 / API 测试及 5 项 UI 测试通过                                                                               |
| iPad Pro 13-inch (M5)，深色模式                              | 17 项单元 / API 测试通过；校园、横屏、Wiki、店铺双栏 UI 通过；登录键盘与导航定位修正后，登录 / 食谱和店铺专项回归通过 |
| iPhone Duo，常规显示模式                                     | 17 项单元 / API 测试通过；校园、横屏、Wiki UI 通过；滚动定位修正后，登录 / 食谱和店铺专项回归通过                     |
| iOS device Release，未签名                                   | 构建通过                                                                                                              |
| 收藏夹重命名后端测试                                         | 所有权、输入验证、隐私保持、列表同步通过                                                                              |
| TypeScript 类型检查、Swift 格式检查、相关 JS / YAML 格式检查 | 通过                                                                                                                  |
| 仓库公共安全检查                                             | 通过，无发现                                                                                                          |

真实 API 联调使用 `scripts/test-server.cjs` 创建的临时数据库，未操作仓库运行数据库。覆盖登录、资料、食谱、店铺、收藏添加去重与重命名、评价审核提交与撤回、工单、退出会话失效，以及 Wiki 历史快照、修改锁定、公开内容保持与撤回解锁。

界面截图已人工检查：首页、食谱供应、校园目录与横屏、账号登录、原生 Wiki、iPad 深色与店铺双栏。截图由 XCTest / simctl 导出，未使用浏览器或桌面自动化操作。

本机 XCTest 结果（临时路径，不随仓库分发）：

- `/tmp/sytime-iphone-verified.xcresult`
- `/tmp/sytime-ipad-verified.xcresult` 与 `/tmp/sytime-ipad-login-fixed.xcresult`：后者为修正后的专项回归。
- `/tmp/sytime-duo-clean.xcresult` 与 `/tmp/sytime-duo-navigation-fixed.xcresult`：后者为修正后的专项回归。

## 未计入通过的范围

Duo 的双显示屏电源切换触发模拟器 SpringBoard 崩溃；常规模式在新建的干净 Duo 模拟器中完成回归。该电源操作不等同于折叠姿态切换，因此尚不能宣称真机展开 / 折叠转换验证通过。应用根据可用窗口宽度响应布局，仍需稳定运行时或真机验证状态转换。

正式 HTTPS 域名已配置为 `https://time.szzxclubunion.cn`，站点尚未上线；未配置 Apple Developer 开发团队、生产签名与 App Store Connect 元数据；未向 TestFlight 或 App Store 上传。CI 工作流已添加，本记录仅证明本机执行结果，不代表远端 CI 已执行。

## 2026-11-21 TestFlight 准备

- Bundle ID 已在 Apple Developer 注册为 `com.baimoqilin.sytime`，团队 `597476G224`。工程与 XcodeGen 配置已同步，使用自动签名。
- App Store Connect 已创建「拾光酥糕」，Apple ID `6837700473`，SKU `sytime`，主要语言为简体中文。
- 图标已修正为网站首页实际引用的 `brand-lime.svg` 青柠切面，1024 × 1024 PNG，无 Alpha 通道。同步脚本读取网页 favicon 链接，避免继续使用已弃用的「府」字图标。
- 隐私清单补充工单支持与功能交互，六类数据均用于 App 功能、关联用户身份、不用于跟踪。
- 添加 `ITSAppUsesNonExemptEncryption = false`：客户端使用系统 HTTPS、Keychain 与 SHA-256 PKCE。
- iOS device Release 构建通过；iPhone 18 Pro / iOS 27.2 单元测试 21 项通过、2 项真实 API 联调测试因未启用临时服务而跳过。
- 自动签名归档成功，`codesign --verify --deep --strict` 通过。归档使用 Apple Development 签名；上传时仍需 App Store Connect 分发导出和签名。
- 正式站点首页、食谱 API、店铺 API、Wiki API、隐私政策与用户协议均返回 HTTP 200。审核专用账号在正式站点登录成功（student 角色），验证会话已退出。
- App Store 版本已填写中文介绍、关键词、支持和营销链接、版权、审核说明和审核账号；版本为 `1.0.0`。TestFlight 测试描述、反馈邮箱、隐私政策和审核资料已保存。审核密码与私人联系方式只填写至 Apple 后台，不记入仓库。

本次构建日志：`/tmp/sytime-testflight-release.log`；单元测试日志：`/tmp/sytime-testflight-unit.log`；签名归档：`/tmp/sytime-testflight/Sytime.xcarchive`。临时路径不随仓库分发。

审核前待办：

- 原生登录页已补齐与网页一致的协议勾选和完整协议链接（详见下方回归记录）。
- 账号注销目前通过工单或邮件人工处理；应完善 App 内发起注销的入口与处理流程，以降低账号删除审核风险。
- 年龄分级问卷已完成（计算结果 4+），隐私数据披露已填写六类数据并经用户确认发布。仍需补充内容权利、中国大陆合规资料及商店截图；按最终授权与备案情况填写。
- 此次准备后的构建上传结果见下方记录；外部测试和 App Store 审核尚未提交。

## 2026-11-21 登录协议回归

- 两级原生登录页面各自默认未勾选。社盟登录、进入账号密码登录页、密码按钮提交与键盘提交均经过协议检查。
- 协议链接在系统浏览器打开当前站点的用户协议及隐私政策；未勾选时提示协议区域并抖动，减少动态效果下改为透明度提示。协议区域显示明确勾选状态并保留表单输入。
- iPhone 18 Pro / iOS 27.2 专项 UI 测试通过：默认状态、两个登录入口拦截、二级页重置、键盘与按钮提交拦截、勾选恢复和协议链接可访问性。
- 临时 API 服务联调通过：24 项单元/API 测试（含 2 项真实 API 测试），以及食谱浏览与协议勾选后的完整登录 UI 测试。临时服务已关闭，未操作正式运行数据库。
- Release 自动签名归档通过，签名校验通过。上传版本 `1.0.0 (1)`。
- 日志：`/tmp/sytime-consent-ui.log`、`/tmp/sytime-consent-live.log`、`/tmp/sytime-testflight-archive.log`、`/tmp/sytime-testflight-upload.log`。

- 2026-11-21 22:18（Asia/Shanghai），`1.0.0 (1)` 已成功上传 App Store Connect。Xcode 返回 `Upload succeeded`、`Uploaded Sytime`、`EXPORT SUCCEEDED`，Apple 已开始处理上传包。
- 上传使用 App Store Connect 分发导出，自动管理签名，保留构建号 1，允许后续外部 TestFlight 分发。此次仅上传构建，未提交外部测试或 App Store 审核。

## 2026-11-21 图标修正

- 本地 SVG 与线上 favicon 内容一致，生成图像已检查；白色底色填充透明区域以满足 App Store 图标要求。
- 构建号升至 `1.0.0 (2)`，Release 自动签名归档及严格签名校验通过。
- 归档与上传日志：`/tmp/sytime-testflight-archive-2.log`、`/tmp/sytime-testflight-upload-2.log`。
- 22:28（Asia/Shanghai），`1.0.0 (2)` 上传成功：`Upload succeeded`、`Uploaded Sytime`、`EXPORT SUCCEEDED`。
- 已在 App Store Connect 创建「外部测试」组；按后台要求先创建了空的「内部测试」组，内部组未开启自动分发。
- `1.0.0 (2)` 已加入「外部测试」组并提交 Beta App Review，后台状态 `Waiting for Review`；组内 0 位测试员、1 个构建。
