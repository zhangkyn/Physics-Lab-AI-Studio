# Physics Lab AI Studio（15 大力学模型 · n8n & MCP 双驱动）

- **在线试玩（GitHub Pages）**：https://zhangkyn.github.io/Physics-Lab-AI-Studio/
- **90 秒黑客松路演页**：https://zhangkyn.github.io/Physics-Lab-AI-Studio/pitch.html

与 [`YshAndrew/Physics-Lab`](https://github.com/YshAndrew/Physics-Lab) 统一视觉体系的姊妹产品线：前者聚焦自由刚体沙盒，**Physics Lab AI Studio** 聚焦高中力学「以题搭图 → 引导推导 → 图解诊断」全流程闭环。**零前端打包依赖**（原生 HTML/CSS/JS + Canvas 2D）、**手写确定性物理求解器**，同时支持 **n8n 工作流** 与 **标准 MCP（Model Context Protocol）** 双 AI 驱动——任何可配 MCP 的 Agent / Harness（Claude Desktop、Cursor、Antigravity、Codex 等）均可直连并实时操控实验台。

## 核心能力

- **15 大高中力学核心专题**：
  - 基础经典：斜面滑块、水平斜拉、竖直滑轮（阿特伍德机）、平抛运动、圆锥摆、竖直抛体、弹簧振子、两球一维碰撞
  - 高频压轴：水平桌面/地面+悬挂滑轮（枯井拉重物）、传送带模型（水平/倾斜·顺逆时针·`μ` 与 `tanθ` 判别）、板块模型（滑块-木板双摩擦，含离板自由落体与落地滑行三阶段状态机）、竖直面圆周（绳轨/杆管·临界速度）、卫星变轨（霍曼 1-2-3 轨道）、共点力平衡（双绳吊运/三力动态平衡）、斜面组合（斜面滑轮 / 斜面弹簧）
- **双视图与教学图层**：左侧运动示意 + 右侧实时受力分析图（支持一键切换「仅看题目原图 / 显示受力分析图」及正交分解开关），联动多曲线 `v-t` / `x-t` 实时图与分步启发式推导。
- **手写确定性物理引擎**：解析闭式求解 + 板块/斜面弹簧小步长（`dt = 0.005 s`）数值积分，保证 AI 搭图后力学规律与教材严格一致。
- **n8n + MCP 双通道 AI 驱动**：
  - 保留原有 **n8n Webhook**（`/api/n8n-proxy` + `n8n/physics-lab-workflow.json`），支持图文识题、AI 搭实验与解法图解诊断。
  - 新增标准 **MCP Server**（Streamable HTTP `POST /mcp` + Stdio `mcp/mcp_server.ps1` / `mcp/mcp_server.py`），暴露 7 个工具与 2 个资源，支持外部 Agent 实时读写实验台状态、确定性验算物理量、自动建模调参、控制播放并推送可视化诊断。

## 90 秒黑客松路演与现场离线运行

- **大屏路演落地页（Claude 极简编辑风 + 真实界面截图）**：直接打开 [`pitch.html`](./pitch.html)（支持键盘 `← / →` 翻屏与点击截图放大）。
- **双人路演配套手册**：
  - 讲解员（角色 A）90 秒逐字稿 & 答辩安全锦囊：[`PITCH_SPEAKER.md`](./PITCH_SPEAKER.md)
  - 操作员（角色 B）秒级同步操作手册 & 兜底预案：[`PITCH_OPERATOR.md`](./PITCH_OPERATOR.md)
- **断网 / U 盘开箱即用**：前端零依赖，断网环境下直接双击 `index.html` 即可流畅体验全部 15 大力学模型与本地演示模式。

## 快速启动

### Windows（零依赖，无需安装 Python / Node）

双击项目根目录的 `启动实验室.bat`，或在 PowerShell 运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\server.ps1
```

### macOS / Linux / Python 环境

```bash
python3 server.py
```

启动后访问：
- 实验台页面：`http://127.0.0.1:8765/`
- MCP Streamable HTTP 端点：`http://127.0.0.1:8765/mcp`

## MCP Agent 接入方式

在任意支持 MCP 的客户端（Cursor / Claude Desktop / Codex / Antigravity 等）添加以下配置即可直连：

```json
{
  "mcpServers": {
    "physics-lab-ai-studio": {
      "url": "http://127.0.0.1:8765/mcp"
    }
  }
}
```

若客户端仅支持 **Stdio** 协议，可使用 `mcp/mcp_server.ps1`（Windows 零依赖）或 `mcp/mcp_server.py`（跨平台 Python），完整配置示例与工具清单见 [`mcp/README.md`](./mcp/README.md) 与 [`mcp/mcp-config.example.json`](./mcp/mcp-config.example.json)。

## n8n 工作流接入（保留）

1. 在 n8n 中新建工作流并导入 `n8n/physics-lab-workflow.json`。
2. 配置模型 API 地址与 Key，激活（Active）并复制 Production Webhook URL。
3. 打开实验台右上角配置弹窗，填入 Webhook URL 与课堂码（默认 `PHYS2026`），点击测试连接并保存。

## 目录结构

- `index.html` / `styles.css`：实验室主界面与响应式样式
- `draw-utils.js`：防重叠分层标注器（`LabelPlacer`）、多曲线 `v-t`/`x-t` 绘制与物理数值工具
- `models.js`：8 大经典力学模型引擎与图解诊断渲染器
- `advanced-models.js`：水平+悬挂滑轮、传送带、板块（含离板下落）、竖直面圆周、卫星变轨、共点力平衡
- `composite-engine.js`：斜面组合拓扑积木引擎
- `app.js`：主交互控制器、公式美化排版、n8n 客户端与 MCP 实时桥接
- `server.ps1` / `server.py` / `启动实验室.bat`：本地静态服务 + n8n 同源代理 + MCP Streamable HTTP Server
- `mcp/`：Stdio MCP 适配器（PowerShell & Python）、配置示例与接入文档
- `n8n/physics-lab-workflow.json`：n8n 后端 AI 工作流导出文件
