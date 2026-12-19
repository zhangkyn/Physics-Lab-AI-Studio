# 「知行 · 高中物理实验室（n8n AI 联动版）」完整复刻规范文档

> **给接手本项目的 AI 智能体的指令**：
> 请严格按照本文档的架构、UI 规范、8 大高中力学物理模型、前后端接口协议、本地代理脚本与 n8n 工作流结构，从零完整复刻并验证该系统。**严禁引入重型前端构建工具或第三方依赖**——前端必须为纯原生 HTML/CSS/JS（支持离线打开与高清 Canvas 渲染），本地服务使用 Python 标准库（零 `pip install` 依赖），后端 AI 能力通过可直接导入 n8n 的标准 JSON 工作流驱动。

---

## 1. 产品定位与三大核心模式

本工具面向高中物理力学教学与自主学习，遵循 **「提出猜想 → 控制变量 → 用数据解释」** 理念，顶部导航栏提供 **三大核心工作模式** 一键切换：

1. **`01 以题搭实验`（`problem` 模式）**
   - 用户输入文字题目或拍照上传力学题目，点击 **「AI 搭实验」**。
   - 后端多模态大模型识别题干文字（自动回填进题目输入框）、判断对应的物理模型、提取仿真参数，并生成 **分步思考过程与引导计算**。
   - 右侧实时渲染交互式运动模型图、受力分析图与 `v-t / x-t` 曲线；下方提供 **「解题思考过程与引导计算」** 卡片，每一步默认只显示思考提示，学生点击 **「点击查看本步计算结果」** 才逐项揭晓答案（也支持一键展开/隐藏全部）。
2. **`02 解法图解诊断`（`diagnose` 模式）**
   - 用户输入题目，并在「学生解法或受力分析」区填写列式/思路（提供 `θ`、`μ`、`²`、`√`、`sinθ`、`cosθ` 快捷符号输入栏）或上传手写受力图照片，点击 **「AI 图解诊断」**。
   - 返回结果除文字评价、受力逐项核对、错因定位与订正引导外，**必须以图形方式演示对错**（`#diagCanvas`）：
     - **左半区（受力矢量核对）**：绿色实线标出正确受力（`✓`），橙色标出偏差（`!`），红色虚线标出错误或遗漏的力（`✗`）。
     - **右半区（运动推演对比）**：同屏绘制「正确物理规律 `v-t` 曲线（绿色实线）」与「按学生算式推演的 `v-t` 曲线（红色虚线）」，直观对比偏差后果。
3. **`03 自由搭实验`（`free` 无题模式）**
   - 无需输入任何题目，左侧展示 **高中力学 8 大核心研究专题卡片网格（2×4）**，点选任意专题，右侧即刻呈现基础实验图、受力分析图与参数滑块。
   - 支持自由拖动滑块/输入数字实时重绘、自定义实验标题、**一键导出高清实验+受力合成图（PNG）**（供老师放进 PPT/课件），以及 **「按当前参数生成例题」** 一键切回题目模式。

---

## 2. 项目目录结构

```text
physics-lab-n8n/
├── index.html                  # 主页面（三模式顶栏、左侧 8 专题与输入区、右侧双画布+引导+诊断、n8n 配置弹窗）
├── styles.css                  # 现代学术实验室风格样式（响应式布局）
├── models.js                   # 8 大高中力学仿真引擎 + 高 DPI 双视图渲染 + 曲线图 + 图形化对错对比画布
├── app.js                      # 主状态控制器、图片压缩上传、PNG 导出、n8n Webhook 客户端与本地演示回退
├── server.py                   # Python 标准库本地服务（静态托管 + /api/n8n-proxy 同源代理 + LaTeX JSON 自动修复）
├── n8n/
│   └── physics-lab-workflow.json  # 可直接导入 n8n v2.x 的多模态工作流 JSON
├── README.md                   # 快速上手说明
└── REPLICATION_GUIDE.md        # 本文档
```

---

## 3. UI 与视觉设计规范

- **风格定位**：现代学术仿真实验室（Modern Academic Studio），清爽、克制、高可读性。
- **核心配色 Token**：
  - 顶栏渐变：`linear-gradient(100deg, #0d332c 0%, #134a40 55%, #0f3d35 100%)`
  - 页面底色：`#f3f6f5`；卡片背景：`#ffffff`；浅底区：`#f8faf9`；主题淡绿底：`#edf5f2`
  - 主题主色：`#0f6252`（悬停 `#0b4f42`，浅底 `#e3f2ee`）
  - 语义矢量色：重力 `G` = `#dc2626`（红），支持力/速度 `N / v` = `#2563eb`（蓝），摩擦力/弹力 `f / F弹` = `#059669`（绿），外力/向心力 `F / F向` = `#d97706`（琥珀橙）
- **布局结构**：
  - 桌面端（`> 1080px`）：两栏网格 `grid-template-columns: 360px minmax(0, 1fr)`，左侧面板 `position: sticky; top: 76px`。
  - 画布区：`stage-grid` 为 `1.65fr 1fr`（左侧运动示意 Canvas + 右侧受力分析图 Canvas），浅点阵网格背景（`20px × 20px`），均按 `window.devicePixelRatio` 做 HiDPI 缩放。
  - **排版防坑细节**：
    - `.canvas-card-title > span:first-child` 必须设 `white-space: nowrap`，避免“受力分析图”标题被右侧数据挤折行。
    - `.params-grid` 使用 `grid-template-columns: repeat(auto-fit, minmax(136px, 1fr))`，确保 5 个参数卡片在桌面端整齐排布。
    - 顶栏右侧显示连接状态胶囊：绿点 **「已连接 n8n 工作流」** / 黄点 **「本地演示模式」**，点击打开 n8n 配置弹窗。

---

## 4. 高中力学 8 大核心模型规格（`models.js`）

所有模型统一注册在 `window.PhysicsLab.MODELS`，均需实现：`title`、`duration`、`hasDecompose`、`paramsTip`、`samples`、`paramDefs`、`normalizeParams(p)`、`compute(p, t)`、`getKpis(st)`、`getFormula(p, st)`、`getThinkingSteps(p, st)`、`getSceneMeta(st)`、`getFbdMeta(st)`、`getChartSeries(p, mode)`、`drawScene(...)`、`drawFbd(...)`。

| 序号 | `id` | 名称 | 核心参数（默认值） | 核心物理公式与状态 | 特色可视化 |
|---|---|---|---|---|---|
| 1 | `incline` | 斜面上的滑块 | `m(2)`, `theta(30°)`, `muK(0.2)`, `muS(0.25)`, `g(10)`；约束 `muS >= muK` | 判别 `Gx = mg sinθ > μs mg cosθ`；下滑 `a = g(sinθ − μk cosθ)`，否则静止 `f = Gx, a = 0` | 斜面倾角弧、轨迹高亮、速度矢量、受力图支持**正交分解** `Gx / Gy` |
| 2 | `pull` | 水平面斜拉滑块 | `m(4)`, `F(20)`, `alpha(37°)`, `mu(0.25)`, `g(10)` | `N = max(0, mg − F sinα)`；`Fx = F cosα > μN` 时 `a = (Fx − μN)/m` | 斜向拉力及正交分解 `Fx / Fy`、地面斜纹与位移高亮 |
| 3 | `pulley` | 定滑轮连接体（阿特伍德机） | `m1(3)`, `m2(2)`, `g(10)` | `a = (m1 − m2)g/(m1 + m2)`；绳张力 `T = 2m1m2g/(m1 + m2)` | 支架定滑轮、双物块同步反向升降、右侧展示**隔离法双物体受力对比** |
| 4 | `projectile` | 平抛运动 | `v0(12)`, `h0(20)`, `m(1)`, `g(10)` | `t落 = √(2h0/g)`，`x = v0t`，`y = h0 − ½gt²`，`R = v0 t落` | 完整抛物线虚线+已走实线、速度分解 `vx / vy / v`、射程标注 |
| 5 | `circular` | 圆锥摆（圆周运动与向心力） | `m(0.5)`, `L(1.2)`, `theta(37°)`, `g(10)` | `r = L sinθ`，`T = mg/cosθ`，`F向 = mg tanθ`，`ω = √(g / L cosθ)` | 透视椭圆轨道、实时圆周运动动画、指向圆心的向心力、受力分解 |
| 6 | `vertical` | 竖直上抛与自由落体 | `v0(15)`, `h0(0)`, `m(0.5)`, `g(10)` | `y = h0 + v0t − ½gt²`，`v = v0 − gt`，`hmax = h0 + v0²/(2g)` | 最高点虚线标注、实时速度方向箭头反转、`v-t` 过零点曲线 |
| 7 | `spring` | 水平弹簧振子（简谐运动） | `m(1)`, `k(25)`, `A(0.4)`, `g(10)` | `ω = √(k/m)`，`T = 2π/ω`，`x = A cos(ωt)`，`F = −kx` | 动态伸缩弹簧线圈、平衡位置 `O`、恢复力箭头、正弦/余弦简谐曲线 |
| 8 | `collision` | 一维两球碰撞（动量守恒） | `m1(2)`, `v1(6)`, `m2(4)`, `v2(0)`, `e(1)` | 动量守恒 + 恢复系数 `e ∈ [0,1]` 计算碰后 `v1', v2'` 与动能损失 `ΔEk` | 两球逼近→碰撞闪环→分离动画、牛顿第三定律内力示意、速度阶跃图 |

---

## 5. 前端核心交互与避坑规范（`app.js`）

1. **初始化顺序避坑（极其重要）**：
   - `selectModel()` 内部停止旧动画时，必须调用 `stopSimulation(false)`（不触发渲染），待 `state.params` 完成归一化赋值后再调用 `renderFrame()`；同时 `renderFrame()` 开头需防御空 `params`（`if (!Object.keys(state.params).length) return;`），避免首帧出现 `NaN` 导致 `CanvasRenderingContext2D.createLinearGradient` 抛错中止整个应用初始化。
2. **拍照上传与自动清空默认样题**：
   - 选图或拖拽图片后，前端通过离屏 `<canvas>` 将图片按最大边 `1280px` 压缩为 `image/jpeg`（quality `0.85`）的 Data URL，避免手机原图过大触发 Webhook 体积限制。
   - **关键体验规则**：如果上传图片时「力学题目或补充条件」框里当前是系统内置样题，**立即自动清空该输入框**，避免旧样题文字和上传图片一起发给大模型产生冲突。
   - 收到 `AI 搭实验` 返回后，若存在 `data.extractedProblem`，**自动回填到题目输入框与画布描述区**，并同步切换模型、应用参数和刷新「解题思考过程与引导计算」。
3. **高清实验图导出（PNG）**：
   - `exportExperimentPng()` 创建 `1120 × 560` 离屏画布，合成深绿标题栏 + 左侧运动画布 + 右侧受力分析画布 + 底部公式条，触发浏览器下载 `physics-lab-<modelId>.png`。
4. **本地演示回退机制**：
   - 未配置 n8n Webhook URL 且勾选「未连接 n8n 时启用本地演示模拟」时，前端通过正则与物理引擎在本地生成逼真的 `build_experiment` 与 `diagnose`（含 `visualDiff`）响应，确保离线也能体验完整流程。

---

## 6. 前后端 JSON 接口协议

所有 AI 请求统一以 `POST` 发往 n8n Webhook（经由本地 `/api/n8n-proxy` 转发，离线双击 `file://` 时回退直连）。

### 请求体（Frontend → n8n）
```json
{
  "action": "ping | build_experiment | diagnose",
  "classCode": "PHYS2026",
  "model": "incline",
  "problemText": "题目文字（可为空，若上传了图片）",
  "studentSolution": "学生文字解法（diagnose 时填写）",
  "currentParams": { "m": 2, "theta": 30, "muK": 0.2, "muS": 0.25, "g": 10 },
  "imageBase64": "data:image/jpeg;base64,... 或 null"
}
```

### 响应体（n8n → Frontend）
- **`ping`**：`{ "ok": true, "message": "连接正常" }`
- **课堂码失败（HTTP 401）**：`{ "ok": false, "error": "课堂码无效或未填写" }`
- **`build_experiment`**：
  ```json
  {
    "ok": true,
    "action": "build_experiment",
    "extractedProblem": "识图或整理后的完整题目文字",
    "model": "incline",
    "params": { "m": 5, "theta": 37, "muK": 0.25, "muS": 0.3, "g": 10 },
    "summary": "一句话总结模型与提取条件",
    "formulaHint": "实验观察与控制变量建议",
    "thinkingSteps": [
      { "title": "1. 启动判定", "hint": "思考提示", "result": "本步计算结果" }
    ]
  }
  ```
- **`diagnose`**：
  ```json
  {
    "ok": true,
    "action": "diagnose",
    "verdict": "总体评价",
    "level": "good | warn | fix",
    "visualDiff": {
      "forces": [
        { "label": "G", "angle": 90, "status": "ok" },
        { "label": "N", "angle": -60, "status": "error" },
        { "label": "f", "angle": -150, "status": "missing" }
      ],
      "correctAccel": 3.27,
      "studentAccel": 3.0
    },
    "forceChecks": [
      { "name": "重力 G", "status": "✓ 正确", "detail": "说明" }
    ],
    "misconceptions": ["易错点"],
    "guidance": ["分步启发订正"],
    "nextExperiment": "建议在实验台验证的小任务"
  }
  ```

---

## 7. 本地代理服务规范（`server.py` — 关键避坑）

使用 Python 标准库 `ThreadingHTTPServer` + `SimpleHTTPRequestHandler` 监听 `127.0.0.1:8765`，提供两项核心能力：

1. **解决浏览器 CORS 跨域拦截**：
   - 前端在 `http://` 下将请求 `POST` 给同源接口 `/api/n8n-proxy`（体为 `{ targetUrl, payload }`），由 `server.py` 服务端用 `urllib.request` 转发给远程 n8n HTTPS Webhook，彻底避免浏览器 `OPTIONS` 预检失败（`Failed to fetch`）。
   - 所有静态资源响应附带 `Cache-Control: no-store`，避免调试期浏览器缓存旧脚本。
2. **大模型 LaTeX 反斜杠 JSON 自动修复（实测必踩坑！）**：
   - 开源/多模态模型（如 Gemma-4-31B）即使被要求输出纯 JSON，仍常在公式中输出单反斜杠 LaTeX（如 `\sin`、`\cos`、`\tan`、`\theta`、`\mu_k`、`\approx`），导致标准 `JSON.parse()` 报非法转义错。
   - `server.py` 在收到 n8n 返回 `ok: false` 且携带 `raw` 原始文本时，自动将常见 LaTeX 命令替换为可读 Unicode 符号（`θ`、`μk`、`μs`、`sin`、`cos`、`°`、`≈`、`√` 等），对其余非法反斜杠做双写转义后再 `json.loads()`，并剥离 `$` 符号，确保前端 100% 稳定拿到干净可读的 JSON。

---

## 8. n8n 工作流架构与部署规范（`n8n/physics-lab-workflow.json`）

### 节点拓扑（10 节点）
```text
[Webhook 接收前端请求 (POST /physics-lab-ai, responseNode)]
   └──▶ [鉴权与 Prompt 构建 (Code)]
          └──▶ [请求路由分发 (Switch v3.2)]
                 ├── ping       ──▶ [返回测试成功 (Respond 200)]
                 ├── llm        ──▶ [调用内部大模型（纯文本）(Basic LLM Chain)] ──┐
                 ├── llm_vision ──▶ [调用内部大模型（多模态识图）(Basic LLM Chain)] ├──▶ [解析 AI 结构化结果 (Code)] ──▶ [返回 AI 结果 (Respond 200)]
                 └── Fallback   ──▶ [返回课堂码错误 (Respond 401)]
                                          ▲
                    [OpenAI Chat Model (如公司自部署 Gemma-4-31B 凭证)]
                    （通过 ai_languageModel 同时连到纯文本链与多模态识图链）
```

### 关键节点与实操避坑
- **多模态识图链配置**：`@n8n/n8n-nodes-langchain.chainLlm`（v1.4）的 `messages.messageValues` 包含 2 条：
  1. System 消息：`={{ $json.systemPrompt }}`
  2. Human 图片消息：`type: "HumanMessagePromptTemplate"`, `messageType: "imageUrl"`, `imageUrl: "={{ $json.imageBase64 }}"`
- **为什么拆成 `llm` 与 `llm_vision` 两条链**：当未上传图片时，`imageUrl` 为空字符串会导致识图链报错；通过 `Switch` 按 `imageBase64` 是否非空分流，且共用同一个 `OpenAI Chat Model` 节点，只需选一次凭证即可同时支持纯文本与识图。
- **部署到 n8n 的 4 步操作**：
  1. 新建空白工作流（若覆盖旧画布，先点空白处 `Ctrl+A` → `Delete` 清空，因为 n8n 的导入默认是追加）。
  2. 右上角 `...` → **Import from File...** 导入 `n8n/physics-lab-workflow.json`。
  3. 双击底部 **OpenAI Chat Model** 节点，下拉选择已有 OpenAI 兼容凭证（如公司自部署的 `Gemma-4-31B`）及模型名。
  4. 点击 **Save** 并 **Publish / Active** 上线；**务必双击最左边 Webhook 节点复制里面的 Production URL**（注意：企业部署的 n8n 编辑器域名与 Webhook 域名可能不同，例如 `thirdparty-n8n...` 与 `thirdparty-webhookn8n...`，必须以节点内显示的 Production URL 为准）。

---

## 9. 复刻完成后的验收清单

在目标机器复刻完成后，启动 `python server.py` 并访问 `http://127.0.0.1:8765`，逐项确认：
1. **控制台零报错**：打开浏览器 DevTools Console，切换全部 8 大力学专题，均无任何 JS 报错或 `NaN`。
2. **仿真与交互**：点击「运行」动画流畅、KPI 与 `v-t / x-t` 曲线实时联动；拖动参数滑块即时重绘；点击「导出图示」可下载完整 PNG。
3. **分步思考引导**：「解题思考过程与引导计算」可逐项点击揭晓计算结果，也可一键展开/隐藏。
4. **n8n 连通性**：点击右上角状态胶囊 →「测试连接」返回 `ok: true`；分别测试纯文本 `AI 搭实验`、拍照上传 `AI 搭实验`（自动清空旧样题并回填识图题干）、以及故意写错受力公式（如 `N = mg`）触发 `AI 图解诊断` 渲染 `#diagCanvas` 红绿双对比图。
