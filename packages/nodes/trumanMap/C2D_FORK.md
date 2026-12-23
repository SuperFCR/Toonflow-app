# 白模预演 TrumanMap：C2D 固定修改版说明

## 版本固定

- 本目录固定在 `@toonflow/node-truman-map` **0.16.47**：上游 Toonflow 提交 `702186d`（2026-11-27，作者 ACT丶流星雨）。
- 从这个版本起，C2D（Code2Verse）**直接修改本目录里的这份代码**，不再跟随上游 TrumanMap 的改动。
- 合并 Toonflow 上游时，`packages/nodes/trumanMap/**` 一律保留我们的版本（冲突时取 ours），**不把上游 TrumanMap 的改动合进本目录**。确实需要上游的某个修复时，人工挑出那一处改动移植过来，并记到下面的改动清单里。
- 含「固定机位」（pinned shots，关键点同时固定相机位置和看向点）的白模预演画板，只能用本修改版打开；没有 C2D 改动的 TrumanMap 打不开或读错这类画板。

## 运行时不会被插件管理覆盖

- 服务端把 `trumanMap` 节点列为「固定节点」，判断集中在 `apps/server/src/utils/plugins/pinnedNodes.ts`（`isPinnedNode` / `assertNodeNotPinned`）。
- 插件管理的「更新/安装」、本地文件安装、远程地址安装、开发者设置里的强制安装都经过 `installNode`，遇到 `trumanMap.umd.js` 一律拒绝（409）；卸载接口同样拒绝。提示文字：「场景布局板 TrumanMap 已固定为 C2D 修改版，不能通过插件管理或手动安装来更新、覆盖或卸载」。
- 节点列表接口给它带上 `pinned: true`；插件管理卡片对它不再显示「更新」按钮，改为显示「已固定为 C2D 修改版」，已安装列表里也没有卸载按钮。
- 我们自己的构建照常生效：应用启动时 `initializePlugins` 把 `build/nodes/trumanMap.umd.js` 复制进数据目录，`scripts/c2d_studio_ctl.sh` 也是直接复制构建产物，这两条路都不经过安装接口，不受上述限制。
- 测试：`apps/server/tests/c2dPinnedNodes.test.ts`（`bun test`）。

## C2D 改动清单

（每次修改本目录或与之相关的宿主代码时，在下面追加一行：日期、改了什么、涉及文件。）

- 2026-12-08：新增本说明文件，固定版本。
- 2026-12-08：插件管理和安装入口不能更新、覆盖或卸载 TrumanMap。新增 `apps/server/src/utils/plugins/pinnedNodes.ts`；`apps/server/src/utils/plugins/install.ts`（`installNode` 开头拒绝）、`apps/server/src/routes/nodes/uninstall.ts`（拒绝卸载）、`apps/server/src/routes/nodes/get.ts`（返回 `pinned`）；`apps/web/src/components/settings/panels/pluginManagement/{index.vue,types.ts}`（不显示更新/卸载）；`packages/i18n/src/locales/*.json` 与 `messageSources.json` 补两条文案的全部 22 种语言；测试 `apps/server/tests/c2dPinnedNodes.test.ts`。
- 2026-12-08：固定机位（pinned shots）数据模型，还没有界面（界面在下一步）。
  - `src/cameraDocument.ts`：
    - 镜头关键点新增可选的 `position`、`target`（世界坐标，米）。
    - `cameraShotSchema` 新增固定机位规则 `getPinnedShotIssues`：每个关键点都带或都不带；固定机位不能有 path、aimEnd、track；pan、tilt 为 0；at=0 处必须有关键点；关键点时间不重复；frame.roll 为 0。版本号仍是 1，老画板照常读取。
    - 固定机位的取样：`samplePinnedPoses`、`getPinnedPose` 逐行照抄 Code2Verse `lib/c2d/stage03_previs/user_patch.py` 的 `sample_path`。位置、注视点、视场角、横滚按原始秒数插值：easing 为 linear 时逐段线性，否则单调三次（PCHIP，端点规则同 scipy），首尾保持不动。焦段先换成视场角再插值。`sampleCameraTake` 和 `getShotKeyValues` 遇到固定机位时走这条路。
    - 固定机位里不跟踪：`getCameraTrackingAt`、`sampleSceneCamera` 在固定机位的时间段里不用机位上的跟踪。
    - 编辑函数：`pinShot`、`unpinShot`（会丢信息，函数注释里写了丢什么）、`setPinnedKeyPose`、`addPinnedKey`、`removePinnedKey`、`movePinnedKey`、`normalizePinnedTake`、`getShotRoutePoints`。`updateCameraTake` 每次写入都整理固定机位，并把 frame 同步成开头的画面。
    - 以下函数会正确处理固定机位：
      - `splitCameraShot`：切点的画面写成前段 at=1、后段 at=0 的关键点，关键点在成片里的秒数不变。
      - `reframeCameraTake`、`applyTakeSize`、`applyTakeAngle`：每个关键点一起平移、缩放或加横滚。
      - `applyTakeMove`：一键运镜和普通镜头一样，替换掉原来的运动；从固定机位开头的画面出发，结果不再是固定机位。
  - `src/shotList.ts`：`describeMovement` 按固定机位关键点上的位置、视线、焦段、横滚说运动（移动/推拉、摇、变焦、斜角），不会把动的固定机位说成「固定」。
  - `src/holodeckAgent.ts`：只改了 AI 说明文字，补上固定机位关键点的 position、target 规则。Studio 里 AI 对话仍是关闭的。
  - `src/exportRender.ts`：导出取景范围算进固定机位关键点上的机位和注视点。
  - `src/sceneStudio.vue`：只改了镜头表机位平面图，固定机位按插值画出机位路线（`getShotRoutePoints`）。
  - 测试（`cd packages/nodes/trumanMap && bun test tests/<文件>`）：
    - `tests/cameraDocument.pinned.test.ts`：schema、与手控运镜台逐点一致的金标准（误差 ≤ 1e-6）、各编辑函数。
    - `tests/sceneValidation.pinned.test.ts`：守护测试，用 TrumanMap 自己的 `parseSceneDocument` 读含固定机位的小画板。
    - 夹具：`tests/fixtures/pinnedGoldens.json` 由 Code2Verse `tests/tools/gen_trumanmap_pinned_goldens.py` 用真实 `sample_path` 生成，不要手改；`tests/fixtures/pinnedBoard.json` 是小画板。
- 2026-12-08：固定机位不再要求 at=0 处有关键点（和手控运镜台一致）。
  - `src/cameraDocument.ts`：`getPinnedShotIssues` 去掉“开头必须有关键点”；`normalizePinnedTake` 不再在开头补关键点，第一个关键点之前保持它的画面，frame 每次写入都同步成 at=0 的画面（即第一个关键点的画面）；`removePinnedKey` 只拒绝删最后剩下的那一个；`movePinnedKey` 可以挪任何关键点（含第一个）到镜头段内任意时刻，之后按时间重新排好，只拒绝撞上别的关键点的时刻。
  - `src/holodeckAgent.ts`：AI 说明文字同步。
  - 测试 `tests/cameraDocument.pinned.test.ts`：镜头段一层的金标准比对扩到“第一个关键点晚于开头”的情况；夹具 `tests/fixtures/pinnedGoldens.json` 重新生成（去掉了 `pinnable` 字段，数值不变）。
- 2026-12-08：固定机位界面（一）：取景窗手势、关键点增删挪、关键点卡片、时间轴菱形。
  - `src/cameraDocument.ts`：新增 `applyPinnedKeyGesture`，把取景窗里的一次调整（开始→结束画面的差）记到固定机位的一个关键点上：机位平移同样的距离，视线按同样的左右、上下角度转（注视点到机位的距离不变，平移、飞行时注视点一起平移），焦段同倍率，横滚加同样的角度。
  - `src/sceneStudio.vue`：
    - 选中关键点时取景窗的手势：固定机位写进这个关键点（`applyPinnedKeyGesture`）；普通镜头段里只要挪了机位位置，就先 `pinShot`（开头、每个关键点、结尾取现在的画面）再写这个关键点，一次撤销，并在提示条说明（有跟踪时另说明跟踪随之取消）。不移动位置的转向、变焦、横滚照旧；没选关键点时照旧整体改这段镜头。
    - 加点、删点、拖动/方向键挪点：固定机位走 `addPinnedKey` / `removePinnedKey` / `movePinnedKey`（新函数 `writePinnedShot` 经 `updateCameraTake` 写入），做不了时在提示条说明原因。`writeShotKeys` 写完关键点再 `normalizePinnedTake`。
    - 关键点卡片的「固定机位」「取消固定机位」（`pinShot` / `unpinShot`，带提示）；卡片里改机位位置、看向、焦段、横滚写成绝对画面（`setPinnedKeyPose`）。
    - 固定机位的镜头段不能跟踪、不能画轨迹（提示原因）；机位上的跟踪分给各镜头段时跳过固定机位；取景窗里固定机位不显示跟踪。
  - `src/cameraKeyEditor.vue`：固定机位关键点显示机位位置、看向（x、y、z，米，可直接改数）、焦段、横滚，隐藏转向、俯仰；底部「取消固定机位」按钮；普通关键点底部「固定机位」按钮（悬停说明会做什么）。
  - `src/performanceTimeline.vue`：固定机位关键点画成中间带圆点的菱形，提示「固定机位关键点：记住这一刻的机位位置、朝向和焦段」。
  - `i18n/*.json`：新文案的 22 种语言。
  - 测试 `tests/cameraDocument.pinned.test.ts`：`applyPinnedKeyGesture` 的飞行、转向、变焦、横滚和“普通镜头段先固定再改”。
- 2026-12-08：固定机位界面（二）：场景（3D）里画固定机位的路线和关键点圆点，圆点可以拖。
  - `src/sceneCameras.ts`：选中镜头段是固定机位时，用 `getShotRoutePoints` 按关键点插值画机位路线（和成片一样的过渡，不改成线性），空中的粗线和地面投影都用这条路线。
  - `src/sceneViewport.ts`：复用轨迹锚点的把手和拖动代码，每个固定机位关键点画一个圆点（最多 48 个）：拖空中的圆点是升降，拖地上的投影点是水平挪（离地高度不变），按住 Shift 拖也是升降；拖动中预览插值后的路线。固定机位只能拖圆点，不能在线上插点，双击不删点。新回调 `onCameraKeyMove`（拖完）、`onCameraKeyPick`（点了没拖）。
  - `src/sceneStudio.vue`：拖完圆点用 `setPinnedKeyPose` 把机位挪过去、注视点一起平移（视线方向不变），并选中这个关键点；点圆点选中关键点。
- 2026-12-08：固定机位界面（三）：取景窗。
  - `src/cameraViewfinder.vue`：
    - 取景窗有焦点时按 K 在播放头处加关键点（和「加关键点」按钮一样；点进画面就拿到焦点，输入框里打字不抢），画面提示和按钮提示里写了 K。
    - 新属性 `pinned`（这段镜头是固定机位）：跟踪、画轨迹按钮停用并说明原因；「关键点」小标和加点按钮的提示按固定机位说；缓动开关说明改成“关键点之间平滑过渡 / 走直线、匀速”，读数为「平滑」「直线」。
    - 一键运镜在固定机位上先在弹窗里确认「会替换手调的固定机位，确定吗？」再执行。
    - 运镜「清除」的提示从“回到固定机位”改成“机位停在这段开头的画面不动”（「固定机位」现在专指固定机位功能）。
  - `src/sceneStudio.vue`：把 `pinned` 传给取景窗。
  - `i18n/*.json`：新文案 22 种语言；删掉改写后不再使用的 4 条旧文案。
- 2026-12-08：宿主能按镜头段 id 打开某一段（Studio 分镜卡「调机位」打开场景布局板并定位到这个镜头）。
  - `src/editorEvents.ts`：`editorSelect` 新增可选参数 `shotId`（和 `camera` 一起给）。
  - `src/sceneStudio.vue`：`hostSelect` 收到 `camera` + `shotId` 时选中这台机位上的这段镜头（`selectCamera`，会打开演绎面板：时间轴和取景窗），播放头放到这段开头（不管成片上是不是这段在放）；返回值多一个 `shotSelected`（找不到这段时为 false，只选中机位）。没有新增界面文案（`collectMessages` 改前改后逐文件比对无差别）。
  - 宿主一侧（不在本目录）：`apps/web/src/pages/home/pages/trumanMap/sceneProject.vue` 新增可选属性 `focus`（`cameraId`、`shotId`、`start`），编辑器打开后经节点函数调 `editorSelect`，选不中时退回 `editorPanel life` + `editorPlayback seek`。
  - 测试 `tests/editorEvents.c2dSelect.test.ts`：参数表收 `camera` + `shotId`。
- 2026-12-09：Blender 风格相机视角（快捷键 `0`）、空格播放与 3D 世界升降（`E / Q`）解耦、关键点位置直接可控。
  - `src/cameraDocument.ts`：新增 `stampPinnedKey`，在 `at` 处写入/更新固定机位关键点（静态镜头不凭空补首尾多余关键点，有轨迹/跟踪镜头先 `pinShot` 保原运动再写该点）。
  - `src/sceneViewport.ts`：3D 世界漫游键从 `Space / Shift` 改为 `E / Q`（彻底释放 `Space` 给时间轴播放）；新增 `cameraView` 主视口相机视角渲染模式（`setCameraView` / `setCameraViewInset` / `onCameraViewChange`），按精确成片画幅在时间轴上方无遮挡区绘制，并提供 `isFirstPersonLooking`。
  - `src/cameraViewOverlay.vue`（新增）：相机视角交互层与顶部控制栏，像素对齐 `getShotRect` 画幅框（含 9:16 安全区与地平线）；支持免按右键直接 `WASD + E/Q` 飞行（`Shift` 加速）、右键环视、左/中键平移、滚轮变焦（`Alt+滚轮` 前后推拉）、`Z/C` 翻滚、`←/→` 步进播放头、`K` 打关键点、`0/Esc` 退出。
  - `src/cameraViewfinder.vue`：取景窗内按键同步为 `E/Q` 升降、`Z/C` 翻滚、`Shift` 加速（不再占 `Space`）；操作栏新增「进入相机视角（0）」按钮。
  - `src/cameraKeyEditor.vue`：普通关键点也直接显示当前取样的「机位位置 / 看向」坐标，直接改数自动转为固定机位。
  - `src/performanceTimeline.vue`：编辑栏新增「相机视角」切换按钮。
  - `src/sceneStudio.vue`：全局 `Space` 统一控制播放/暂停（不再和 3D 世界抢键），`0` 切换相机视角，`K` 打关键点；在关键点之间调机位时以 `cameraViewDraft` 暂存草稿防误改前后关键点；拖播放头离开选中关键点时自动收起选中；3D 场景拖机位图标时若选中了关键点仅改该关键点位置。
  - 测试 `tests/cameraDocument.pinned.test.ts`：新增 `stampPinnedKey` 5 组单测。
- 2026-12-21：布局板嵌进 Studio 右栏「3D 预演」标签页，总监看默认不再压住取景窗。`src/index.vue`：宿主给了 `nodeProject.container`（`packages/nodeScaffold/src/nodeDocument.ts` 新增）就把 `sceneStudio` 经 `<teleport>` 渲染进这个容器，不再全屏弹对话框；没给时（画布、首页）照旧全屏对话框；编辑器属性合成一个 `studioProps` 两处共用。`src/sceneStudio.vue`：总监看默认位置按成片画幅算在取景窗下方（竖屏摆在取景窗左边），本机记的位置键改成 `trumanMap.monitor.v2`（旧的错位位置作废）。宿主一侧：`apps/web/src/pages/home/pages/trumanMap/sceneProject.vue` 新增 `container` 属性与 `requestClose` / `focus`，`apps/web/src/pages/shell/previsTab.vue` 承载布局板。
- 2026-12-21：布局板藏在宿主看不见的标签页里时不再抢页面按键；总监看默认位置跟着取景窗本机记的位置和大小。`src/studioKeys.ts`（新增）`studioHidden`：编辑器不在页面上或看不见（`checkVisibility({ visibilityProperty: true })`，宿主的 `visibility: hidden` / `display: none`）。挂在 window / document 上的 keydown 处理都先问它：`src/performanceTimeline.vue` 的 `editKey`（Ctrl+B / Ctrl+D / Delete / 方向键）、`cancelInteractionKey`、`onProgramMenuKey`，`src/cameraViewfinder.vue` 与 `src/cameraViewOverlay.vue` 的 `onWindowKeyDown`，`src/sceneViewport.ts` 的 `clearNavigationOnModifier` 与 `objectDragKey`（只管 keydown），`src/assetShelf.vue` 的 `escapeAssetDrag`；keyup 只松开它自己按下的键，不拦。`src/sceneStudio.vue`：`monitorDefault` 按 `trumanMap.viewfinder` 记的位置和画面长边算（贴左边放时用默认），每次打开演绎重算。没有新增界面文案。
- 2026-12-23：Studio 右栏里的布局板（宿主给 `nodeProject`，即 `studioProject`）只留机位要用的东西，布局跟着右栏宽度走，存盘不再盖掉别处的修改。画布里的全屏编辑器行为不变。
  - `src/sceneStudio.vue`：`studioProject` 时不显示内置 AI 对话框（`v-show`，高度观察照旧）、「交给助手」「替换素材」和世界 / 素材 / 画笔，时间轴占满宽度；「保存」改叫「保存草稿」。
  - `src/performanceTimeline.vue`：新属性 `hideCoverage`，不显示「分镜」和「按对白分镜」（分镜由作品的故事板定）。
  - 画幅切换：新注入 `projectFilmFormat`（宿主 `sceneProject.vue` 的 `filmFormat`，`src/index.vue` 转给编辑器）；布局板画幅和作品一致时不显示，不一致时只给改回去这一项；宿主没给时照旧全列。
  - 布局：根元素是名为 `sceneStudio` 的尺寸容器，按宽度排面板的 `@media` 改成 `@container`；编辑器窄于 700px 时只显示取景窗，不显示总监看（画幅切换随之移到取景窗）。
  - 没按 K 的机位草稿：`src/editorEvents.ts` 的 `editorSave` 新增可选参数 `finish`（宿主退出前用），先收好草稿再存；`editorSelect` 带 `shotId` 换镜头前也先收好。路线画了一半时「完成返回」和宿主退出都会提示并留在原地。
  - `src/index.vue`：场景文件带版本号读写（`readTextSnapshot` / `writeTextSnapshot`），别处先存过时停下自动保存，问「载入最新」还是「用我的覆盖」；独立项目里只转视角、播放、物体自己落稳不算改动，不写盘（`update:modelValue` 新增第二个参数 `lookOnly`）。
