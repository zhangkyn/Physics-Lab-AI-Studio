# Physics Lab AI Studio — MCP（Model Context Protocol）接入指南

本项目现已同时支持 **n8n 工作流驱动**（保留不变）与 **标准 MCP 协议驱动**：只要你的 Agent / Harness（如 Claude Desktop、Cursor、Windsurf、Antigravity、Codex、Gemini CLI 等）支持配置 MCP，即可直接读取实验台状态、用内置确定性物理引擎核验受力与加速度，并实时驱动浏览器画布建模、调参与图解诊断。

---

## 1. 启动本地实验室服务（自带 `/mcp` 端点）

任选其一启动本地服务（监听 `http://127.0.0.1:8765`）：

- **Windows 零依赖一键启动**：双击根目录 `启动实验室.bat` 或运行：
  ```powershell
  powershell -ExecutionPolicy Bypass -File server.ps1
  ```
- **跨平台 Python 标准库版**：
  ```bash
  python server.py
  ```

启动后在浏览器打开 `http://127.0.0.1:8765/`，即可自动建立浏览器 ↔ MCP 实时桥接。

---

## 2. 在你的 Agent / Harness 中配置 MCP（二选一）

### 方式 A：Streamable HTTP（推荐，最简单）

```json
{
  "mcpServers": {
    "physics-lab-ai-studio": {
      "url": "http://127.0.0.1:8765/mcp"
    }
  }
}
```

### 方式 B：Stdio 本地子进程（兼容仅支持 stdio 的客户端）

- **Windows（无需 Python）**：
  ```json
  {
    "mcpServers": {
      "physics-lab-ai-studio": {
        "command": "powershell.exe",
        "args": ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "你的项目绝对路径/mcp/mcp_server.ps1"]
      }
    }
  }
  ```
- **macOS / Linux / 已装 Python 的 Windows**：
  ```json
  {
    "mcpServers": {
      "physics-lab-ai-studio": {
        "command": "python",
        "args": ["你的项目绝对路径/mcp/mcp_server.py"]
      }
    }
  }
  ```

---

## 3. 已暴露的 MCP Tools 与 Resources

| 名称 | 类型 | 作用 |
|---|---|---|
| `list_physics_models` | Tool | 获取全部 15 个内置高中力学模型 ID 及参数 Schema |
| `get_lab_state` | Tool | 读取当前浏览器实验台状态（题干、学生解法、选中模型、实时参数与 KPI） |
| `build_experiment` | Tool | 驱动页面自动切换模型、同步滑块参数、更新思考步骤并重绘双画布 |
| `update_parameters` | Tool | 实时修改当前模型的控制变量参数并重绘 |
| `control_simulation` | Tool | 控制播放/暂停/复位、跳转时间 `t`、调倍速、切换「仅看题目原图 / 显示受力分析图」 |
| `push_visual_diagnosis` | Tool | 向页面推送学生解法图解诊断（自动渲染 `#diagCanvas` 红绿双对比图） |
| `simulate_physics` | Tool | 直接调用后端确定性物理方程核验加速度、张力、临界拉力，防止算术幻觉 |
| `physics://models/schema` | Resource | 15 大模型完整 Schema JSON |
| `physics://lab/state` | Resource | 实验台当前实时状态快照 |
