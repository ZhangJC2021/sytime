# 拾光酥糕 · Android

原生 Kotlin + Jetpack Compose + Material 3（含 M3 Expressive）Android 应用，与 Web / API / iOS 位于同一仓库。最低 Android 8.0（API 26），编译目标 Android 16（compileSdk 36 / targetSdk 35），无 WebView，无第三方追踪 SDK。

## 设计与架构

- **Material 3 Expressive**：采用 `MaterialExpressiveTheme`、`MotionScheme.expressive()`、`ContainedLoadingIndicator` / `LoadingIndicator`、连接式 `ToggleButton` 分段按钮组、`VerticalFloatingToolbar` 悬浮工具条、自适应 `NavigationSuiteScaffold`（手机底部导航栏 / 平板侧边栏 / 宽屏抽屉），支持深浅色切换与 Android 12+ Material You 动态配色开关。
- **离线 3D 校园地图**：内置 OpenGL ES 2.0 渲染器（`CampusGLMapView`），离线加载打包的 `CampusScene.json` 与 `CampusPlaces.json`，完整支持 `2.5D`、`2D` 与 `实验性` 三种模式、建筑挤出与光照着色、单指拖动惯性减速、双指同时捏合缩放与旋转、双指平行上下滑动调俯仰、双击放大、双指轻点缩小、正向避让地点标签及非阻塞底部详情面板。
- **安全与凭证**：Bearer Token 使用 Android Keystore AES-256-GCM 加密保存，按服务器 origin 严格隔离；拒绝跨站重定向；Release 强制 HTTPS，Debug 支持本机及局域网 HTTP 联调；社盟 OIDC PKCE S256 单点登录使用 Chrome Custom Tabs 并回调 `sytime://auth`。

## 构建与测试

```sh
cd apps/android

# 运行本地单元测试（覆盖 JSON、日期、排序、合并、坐标转换、Markdown、Diff、校园几何与 API 客户端）
./gradlew testDebugUnitTest

# 构建 Debug 与 Release APK（含 R8 混淆与资源压缩）
./gradlew assembleDebug assembleRelease

# 在已连接的模拟器或真机上运行 Compose UI 自动化测试
./gradlew connectedDebugAndroidTest
```

### 本地联调

可使用仓库内置的临时测试服务（不接触运行数据库）：

```sh
# 终端 1：启动临时联调服务（监听 127.0.0.1:4387）
node --import tsx apps/ios/scripts/test-server.cjs

# 终端 2：启动已安装的 Debug App 并指向模拟器宿主机地址
adb shell am start -n cn.szzxai.sytime.android.debug/cn.szzxai.sytime.android.MainActivity \
  --es server_url http://10.0.2.2:4387
```

内置测试账号：`ios_student`（学生）、`ios_admin`（运营者）、`ios_user`（普通用户），口令 `CampusTest2026`。
