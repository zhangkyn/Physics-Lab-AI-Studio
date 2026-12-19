"""
知行 · 高中物理实验室 本地服务（含 n8n 同源代理 + MCP Streamable HTTP Server + 前端实时桥接）
运行方式：python server.py
端点：
  - 静态页面：http://127.0.0.1:8765/
  - n8n 代理：POST /api/n8n-proxy
  - MCP 服务：POST /mcp（JSON-RPC 2.0 Streamable HTTP） & GET /mcp（状态）
  - 浏览器桥：POST /api/mcp-state、GET /api/mcp-events?since=N、GET /api/mcp-status
"""
import json
import math
import os
import re
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = 8765
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

MODELS_CATALOG = [
    {"modelType": "incline", "title": "斜面上的滑块", "params": ["m", "theta", "muK", "muS", "g"]},
    {"modelType": "pull", "title": "水平面斜拉物块", "params": ["m", "F", "alpha", "mu", "g"]},
    {"modelType": "pulley", "title": "竖直滑轮连接体（阿特伍德机）", "params": ["m1", "m2", "g"]},
    {"modelType": "pulley_table", "title": "水平桌面/地面 + 悬挂滑轮连接体", "params": ["m", "M", "F", "theta", "mu", "h", "tCut", "g"]},
    {"modelType": "conveyor", "title": "传送带模型（水平/倾斜）", "params": ["beltType", "dir", "m", "theta", "mu", "v0", "vBelt", "L", "g"]},
    {"modelType": "plank", "title": "板块模型（滑块-木板，含离板下落落地）", "params": ["forceOn", "m", "M", "L", "F", "v0", "mu1", "mu2", "g"]},
    {"modelType": "vertical_circle", "title": "竖直面圆周运动（绳轨/杆管）", "params": ["supportType", "viewPoint", "m", "R", "vTop", "theta", "g"]},
    {"modelType": "orbit", "title": "卫星变轨（霍曼转移 1-2-3）", "params": ["orbitStage", "r1", "r2", "GM", "m"]},
    {"modelType": "equilibrium", "title": "共点力平衡（双绳吊运/三力平衡）", "params": ["qDir", "m", "alpha", "beta", "h", "g"]},
    {"modelType": "projectile", "title": "平抛运动", "params": ["v0", "h0", "m", "g"]},
    {"modelType": "circular", "title": "圆锥摆", "params": ["m", "L", "theta", "g"]},
    {"modelType": "vertical", "title": "竖直抛体", "params": ["v0", "h0", "m", "g"]},
    {"modelType": "spring", "title": "弹簧振子", "params": ["m", "k", "A", "g"]},
    {"modelType": "collision", "title": "两球一维碰撞", "params": ["m1", "v1", "m2", "v2", "e"]},
    {"modelType": "composite", "title": "斜面组合（斜面滑轮 / 斜面弹簧）", "params": ["topology", "mA", "mB", "m", "theta", "mu", "k", "x0", "g"]},
]

MCP_TOOLS = [
    {
        "name": "list_physics_models",
        "description": "列出知行高中物理实验室全部 15 个内置确定性力学模型及其参数字段 Schema（斜面、斜拉、竖直滑轮、水平+悬挂滑轮、传送带、板块含离板下落、竖直面圆周、卫星变轨、共点力平衡、平抛、圆锥摆、竖直抛体、弹簧振子、两球碰撞、斜面组合）。",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "get_lab_state",
        "description": "读取用户浏览器中当前物理实验台的实时状态：包括题干文字、学生解法、当前选中的模型、所有滑块参数、播放时刻与实时 KPI。",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "build_experiment",
        "description": "由 MCP Agent 直接驱动物理实验台建模：自动切换模型、同步所有控制变量滑块参数、更新题目文字与分步启发式推导，并实时重绘运动图、受力分析图和 v-t/x-t 曲线。",
        "inputSchema": {
            "type": "object",
            "required": ["modelType", "params"],
            "properties": {
                "modelType": {"type": "string", "description": "模型 ID：incline | pull | pulley | pulley_table | conveyor | plank | vertical_circle | orbit | equilibrium | projectile | circular | vertical | spring | collision | composite"},
                "params": {"type": "object", "description": "纯数值/枚举参数对象（严格区分大小写 m 与 M）"},
                "phase": {"type": "string", "description": "运动阶段，如 uniform / horizontal_accel / min_time / co_move / slip"},
                "extractedProblem": {"type": "string", "description": "整理后的完整题干文本"},
                "summary": {"type": "string", "description": "一句话总结模型与关键条件"},
                "formulaHint": {"type": "string", "description": "给学生的观察与控制变量建议"},
                "thinkingSteps": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "title": {"type": "string"},
                            "hint": {"type": "string"},
                            "result": {"type": "string"},
                        },
                    },
                },
            },
        },
    },
    {
        "name": "update_parameters",
        "description": "实时修改当前模型的一个或多个控制变量参数（滑块同步更新并立即重绘实验图与曲线）。",
        "inputSchema": {
            "type": "object",
            "required": ["params"],
            "properties": {
                "params": {"type": "object", "description": "要更新的参数键值对"},
            },
        },
    },
    {
        "name": "control_simulation",
        "description": "控制实验台交互：播放/暂停/复位、跳转时间 t、调整倍速、一键切换「仅看题目原图(scene_only) / 显示受力分析图(full)」或正交分解开关。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "playback": {"type": "string", "enum": ["play", "pause", "reset"]},
                "t": {"type": "number", "description": "跳转到指定仿真时刻（秒）"},
                "speed": {"type": "number", "description": "播放倍速：0.25 / 0.5 / 1 / 1.5 / 2"},
                "viewLayer": {"type": "string", "enum": ["scene_only", "full"], "description": "scene_only=仅看题目原图，full=显示受力分析图"},
                "showDecompose": {"type": "boolean", "description": "是否显示力的正交分解"},
                "workMode": {"type": "string", "enum": ["problem", "diagnose", "free"]},
            },
        },
    },
    {
        "name": "push_visual_diagnosis",
        "description": "向实验台推送学生的解法图解诊断结果，在页面实时渲染红绿双对比图（左：受力矢量核对，右：正确 vs 学生推演 v-t 曲线对比）与分步订正引导。",
        "inputSchema": {
            "type": "object",
            "required": ["verdict", "level"],
            "properties": {
                "verdict": {"type": "string"},
                "level": {"type": "string", "enum": ["good", "warn", "fix"]},
                "visualDiff": {
                    "type": "object",
                    "properties": {
                        "forces": {"type": "array"},
                        "correctAccel": {"type": "number"},
                        "studentAccel": {"type": "number"},
                    },
                },
                "forceChecks": {"type": "array"},
                "misconceptions": {"type": "array", "items": {"type": "string"}},
                "guidance": {"type": "array", "items": {"type": "string"}},
                "nextExperiment": {"type": "string"},
            },
        },
    },
    {
        "name": "simulate_physics",
        "description": "调用内置确定性物理求解器直接验算关键受力、加速度与临界值（防止大模型算术幻觉）。",
        "inputSchema": {
            "type": "object",
            "required": ["modelType", "params"],
            "properties": {
                "modelType": {"type": "string"},
                "params": {"type": "object"},
            },
        },
    },
]


class McpBridgeState:
    def __init__(self):
        self.lock = threading.Lock()
        self.seq = 0
        self.events = []
        self.lab_state = {}
        self.last_heartbeat = 0.0

    def is_browser_connected(self):
        return (time.time() - self.last_heartbeat) < 12.0

    def update_state(self, state_dict):
        with self.lock:
            self.last_heartbeat = time.time()
            if isinstance(state_dict, dict):
                self.lab_state = state_dict
            return {"ok": True, "seq": self.seq}

    def poll_events(self, since):
        with self.lock:
            self.last_heartbeat = time.time()
            pending = [ev for ev in self.events if ev["seq"] > since]
            return {"ok": True, "seq": self.seq, "events": pending}

    def status(self):
        with self.lock:
            return {
                "ok": True,
                "mcpEndpoint": f"http://127.0.0.1:{PORT}/mcp",
                "protocol": "MCP JSON-RPC 2.0 (Streamable HTTP + Stdio)",
                "browserConnected": self.is_browser_connected(),
                "eventSeq": self.seq,
            }

    def enqueue(self, command, data):
        with self.lock:
            self.seq += 1
            ev = {
                "seq": self.seq,
                "command": command,
                "data": data if isinstance(data, dict) else {},
                "ts": datetime.now(timezone.utc).isoformat(),
            }
            self.events.append(ev)
            if len(self.events) > 100:
                self.events = self.events[-100:]
            return self.seq


MCP_BRIDGE = McpBridgeState()


def _num(p, key, fallback):
    try:
        v = float(p.get(key, fallback))
        return fallback if math.isnan(v) else v
    except Exception:
        return fallback


def deterministic_verify(model_type, params):
    p = params if isinstance(params, dict) else {}
    out = {"modelType": model_type}
    deg = math.pi / 180.0
    if model_type == "pulley_table":
        m = _num(p, "m", 40)
        M = _num(p, "M", 80)
        F = _num(p, "F", 750)
        theta = _num(p, "theta", 0)
        mu = _num(p, "mu", 0.25)
        h = _num(p, "h", 8)
        g = _num(p, "g", 10)
        rad = theta * deg
        N = max(0.0, M * g - F * math.sin(rad))
        f_max = mu * N
        denom = math.cos(rad) + mu * math.sin(rad)
        F_uni = (m * g + mu * M * g) / denom if denom > 1e-6 else 0.0
        drive = F * math.cos(rad) - m * g
        a1 = (drive - f_max) / (m + M) if drive > f_max else ((drive + f_max) / (m + M) if drive < -f_max else 0.0)
        T = m * (g + a1)
        a2 = (m * g + mu * M * g) / (m + M)
        out.update({
            "FUniform": round(F_uni, 2),
            "N": round(N, 2),
            "a1": round(a1, 3),
            "T": round(T, 2),
            "decelAfterCut": round(a2, 3),
        })
        if a1 > 1e-4:
            out["tMinCut"] = round(math.sqrt(2 * h / (a1 * (1 + a1 / a2))), 3)
    elif model_type == "incline":
        m = _num(p, "m", 2)
        th = _num(p, "theta", 30) * deg
        muK = _num(p, "muK", 0.2)
        muS = _num(p, "muS", 0.25)
        g = _num(p, "g", 10)
        Gx = m * g * math.sin(th)
        N = m * g * math.cos(th)
        slide = Gx > muS * N + 1e-6
        f = muK * N if slide else Gx
        a = max(0.0, Gx - f) / m if slide else 0.0
        out.update({"willSlide": slide, "N": round(N, 2), "f": round(f, 2), "a": round(a, 3)})
    elif model_type == "equilibrium":
        q_dir = str(p.get("qDir", "down"))
        m = _num(p, "m", 42)
        al = _num(p, "alpha", 37) * deg
        be = _num(p, "beta", 53) * deg
        h = _num(p, "h", 10)
        g = _num(p, "g", 10)
        det = max(0.02, abs(math.sin(be - al) if q_dir == "down" else math.sin(al + be)))
        out.update({
            "TP": round(m * g * math.sin(be) / det, 2),
            "TQ": round(m * g * math.sin(al) / det, 2),
            "WTotal": round(-m * g * h, 2),
        })
    elif model_type == "vertical_circle":
        m = _num(p, "m", 1)
        R = _num(p, "R", 1)
        v_top = _num(p, "vTop", 4)
        g = _num(p, "g", 10)
        v_bot = math.sqrt(v_top * v_top + 4 * g * R)
        out.update({
            "vCritRope": round(math.sqrt(g * R), 3),
            "FNTop": round(m * v_top * v_top / R - m * g, 2),
            "vBot": round(v_bot, 3),
            "FNBot": round(m * v_bot * v_bot / R + m * g, 2),
        })
    elif model_type == "plank":
        m = _num(p, "m", 2)
        M = _num(p, "M", 4)
        L = _num(p, "L", 3.0)
        F = _num(p, "F", 32)
        mu1 = _num(p, "mu1", 0.3)
        mu2 = _num(p, "mu2", 0.1)
        g = _num(p, "g", 10)
        f1_max = mu1 * m * g
        f2_max = mu2 * (m + M) * g
        F_crit = (m + M) * mu1 * g + f2_max
        will_slip = F > F_crit
        out.update({
            "L": round(L, 2),
            "f1Max": round(f1_max, 2),
            "f2Max": round(f2_max, 2),
            "FCritOnPlank": round(F_crit, 2),
            "willSlipWhenPullM": will_slip,
        })
        if will_slip:
            am = f1_max / m
            aM = max(0.0, (F - f1_max - f2_max) / M)
            a_rel = abs(aM - am)
            if a_rel > 1e-4:
                out["tDropOffEstimate"] = round(math.sqrt(L / a_rel), 3)
    elif model_type == "conveyor":
        m = _num(p, "m", 2)
        th = _num(p, "theta", 30) * deg
        mu = _num(p, "mu", 0.8)
        g = _num(p, "g", 10)
        out.update({
            "tanTheta": round(math.tan(th), 3),
            "muGeTanTheta": mu >= math.tan(th),
            "fKinMax": round(mu * m * g * math.cos(th), 2),
        })
    else:
        out["note"] = "请调用 build_experiment 同步至前端引擎获取完整时域仿真与 KPI"
    return out


def handle_mcp_rpc(raw_body):
    try:
        req = json.loads(raw_body)
        if not isinstance(req, dict):
            return 400, {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid JSON-RPC request"}}
    except Exception as exc:
        return 400, {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": f"Parse error: {exc}"}}

    req_id = req.get("id")
    method = str(req.get("method") or "")
    params = req.get("params") if isinstance(req.get("params"), dict) else {}

    if method.startswith("notifications/"):
        return 202, {}

    if method == "initialize":
        proto = str(params.get("protocolVersion") or "2024-11-05")
        return 200, {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": proto,
                "capabilities": {"tools": {}, "resources": {}},
                "serverInfo": {"name": "physics-lab-ai-studio", "version": "2.1.0"},
                "instructions": "Physics Lab AI Studio MCP Server：可读取当前实验台状态、用确定性引擎验算物理量，并直接驱动页面建模、同步参数、控制动画与推送图解诊断。",
            },
        }

    if method == "ping":
        return 200, {"jsonrpc": "2.0", "id": req_id, "result": {}}

    if method == "tools/list":
        return 200, {"jsonrpc": "2.0", "id": req_id, "result": {"tools": MCP_TOOLS}}

    if method == "resources/list":
        return 200, {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "resources": [
                    {"uri": "physics://models/schema", "name": "15 大高中力学模型参数 Schema", "mimeType": "application/json"},
                    {"uri": "physics://lab/state", "name": "当前实验台实时状态", "mimeType": "application/json"},
                ]
            },
        }

    if method == "resources/read":
        uri = str(params.get("uri") or "")
        if uri == "physics://models/schema":
            text = json.dumps(MODELS_CATALOG, ensure_ascii=False)
        elif uri == "physics://lab/state":
            with MCP_BRIDGE.lock:
                text = json.dumps(MCP_BRIDGE.lab_state, ensure_ascii=False)
        else:
            return 200, {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32602, "message": f"Unknown resource URI: {uri}"}}
        return 200, {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {"contents": [{"uri": uri, "mimeType": "application/json", "text": text}]},
        }

    if method == "tools/call":
        name = str(params.get("name") or "")
        args = params.get("arguments") if isinstance(params.get("arguments"), dict) else {}

        def tool_ok(payload):
            txt = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
            return 200, {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": txt}], "isError": False}}

        if name == "list_physics_models":
            return tool_ok(MODELS_CATALOG)
        if name == "get_lab_state":
            with MCP_BRIDGE.lock:
                return tool_ok({"browserConnected": MCP_BRIDGE.is_browser_connected(), "state": MCP_BRIDGE.lab_state})
        if name == "simulate_physics":
            return tool_ok(deterministic_verify(str(args.get("modelType") or "incline"), args.get("params") or {}))
        if name in ("build_experiment", "update_parameters", "control_simulation", "push_visual_diagnosis"):
            seq = MCP_BRIDGE.enqueue(name, args)
            ack = {
                "ok": True,
                "dispatchedCommand": name,
                "seq": seq,
                "browserConnected": MCP_BRIDGE.is_browser_connected(),
            }
            if name == "build_experiment" and "modelType" in args and "params" in args:
                ack["verifiedPhysics"] = deterministic_verify(str(args["modelType"]), args["params"])
            return tool_ok(ack)
        return 200, {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Unknown tool: {name}"}}

    return 200, {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}


def clean_math_text(obj):
    if isinstance(obj, str):
        s = re.sub(r"\x0crac(?=\{)", r"\\frac", obj)
        s = re.sub(r"\t(heta|an|ext|imes|au|frac|o\b)", r"\\t\1", s)
        s = re.sub(r"\x08(eta|ig|igg|oldsymbol)", r"\\b\1", s)
        s = re.sub(r"\r(ho|ight)", r"\\r\1", s)
        s = s.replace("$$", "").replace("$", "")
        s = re.sub(r"\\(?:left|right|big|Big|bigg|Bigg)(?=[()\[\]|{}.,/])", "", s)
        s = re.sub(r"\\(?:text|mathrm|mathbf|boldsymbol|operatorname)\{([^{}]+)\}", r"\1", s)
        replacements = [
            (r"\\sin\b", "sin"),
            (r"\\cos\b", "cos"),
            (r"\\tan\b", "tan"),
            (r"\\cot\b", "cot"),
            (r"\\theta\b", "θ"),
            (r"\\alpha\b", "α"),
            (r"\\beta\b", "β"),
            (r"\\gamma\b", "γ"),
            (r"\\varphi\b|\\phi\b", "φ"),
            (r"\\mu_k", "μk"),
            (r"\\mu_s", "μs"),
            (r"\\mu\b", "μ"),
            (r"\\approx\b", "≈"),
            (r"\\times\b", "×"),
            (r"\\cdot\b", "·"),
            (r"\\div\b", "÷"),
            (r"\\pm\b", "±"),
            (r"\\neq\b|\\ne\b", "≠"),
            (r"\\leq\b|\\le\b", "≤"),
            (r"\\geq\b|\\ge\b", "≥"),
            (r"\\Rightarrow\b", "⇒"),
            (r"\\rightarrow\b|\\to\b", "→"),
            (r"\\leftarrow\b", "←"),
            (r"\^\\circ", "°"),
            (r"\\circ\b", "°"),
            (r"\\pi\b", "π"),
            (r"\\Delta\b", "Δ"),
            (r"\\delta\b", "δ"),
            (r"\\omega\b", "ω"),
            (r"\\Omega\b", "Ω"),
            (r"\\lambda\b", "λ"),
            (r"\\rho\b", "ρ"),
            (r"\\tau\b", "τ"),
            (r"\\eta\b", "η"),
            (r"\\perp\b", "⊥"),
            (r"\\parallel\b", "∥"),
            (r"\\infty\b", "∞"),
        ]
        for pat, rep in replacements:
            s = re.sub(pat, rep, s)
        return s
    if isinstance(obj, list):
        return [clean_math_text(x) for x in obj]
    if isinstance(obj, dict):
        return {k: clean_math_text(v) for k, v in obj.items()}
    return obj


def try_repair_llm_json(raw_text, action):
    m = re.search(r"\{[\s\S]*\}", raw_text)
    if not m:
        return None
    candidate = m.group(0)
    candidate = re.sub(r"(?<!\\)\\([dt]?frac|sqrt|vec|overrightarrow)\b", r"\\\\\1", candidate)
    latex_fixes = [
        (r"(?<!\\)\\tan\b", "tan"),
        (r"(?<!\\)\\theta\b", "θ"),
        (r"(?<!\\)\\times\b", "×"),
        (r"(?<!\\)\\to\b", "→"),
        (r"(?<!\\)\\tau\b", "τ"),
        (r"(?<!\\)\\text\{([^{}]+)\}", r"\1"),
        (r"(?<!\\)\\mathrm\{([^{}]+)\}", r"\1"),
        (r"(?<!\\)\\sin\b", "sin"),
        (r"(?<!\\)\\cos\b", "cos"),
        (r"(?<!\\)\\mu_k", "μk"),
        (r"(?<!\\)\\mu_s", "μs"),
        (r"(?<!\\)\\mu\b", "μ"),
        (r"(?<!\\)\\approx\b", "≈"),
        (r"(?<!\\)\\alpha\b", "α"),
        (r"(?<!\\)\\beta\b", "β"),
        (r"(?<!\\)\\rho\b", "ρ"),
        (r"(?<!\\)\\neq\b|(?<!\\)\\ne\b", "≠"),
        (r"(?<!\\)\\(?:left|right)(?=[()\[\]|{}.,/])", ""),
        (r"(?<!\\)\\circ\b", "°"),
        (r"(?<!\\)\\cdot\b", "·"),
        (r"(?<!\\)\\leq\b|(?<!\\)\\le\b", "≤"),
        (r"(?<!\\)\\geq\b|(?<!\\)\\ge\b", "≥"),
        (r"(?<!\\)\\pi\b", "π"),
        (r"(?<!\\)\\Delta\b", "Δ"),
        (r"(?<!\\)\\omega\b", "ω"),
    ]
    for pat, rep in latex_fixes:
        candidate = re.sub(pat, rep, candidate)
    candidate = re.sub(r'\\(?!["\\/bfnrtu])', r'\\\\', candidate)
    try:
        parsed = json.loads(candidate)
        parsed = clean_math_text(parsed)
        parsed["ok"] = True
        parsed.setdefault("action", action)
        return parsed
    except Exception:
        return None


class LabHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self._send_json(200, {})

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in ("/mcp", "/api/mcp-status"):
            self._send_json(200, MCP_BRIDGE.status())
            return
        if parsed.path == "/api/mcp-events":
            qs = urllib.parse.parse_qs(parsed.query)
            try:
                since = int((qs.get("since") or ["0"])[0])
            except Exception:
                since = 0
            self._send_json(200, MCP_BRIDGE.poll_events(since))
            return
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(length).decode("utf-8", errors="replace")

        if parsed.path == "/mcp":
            code, data = handle_mcp_rpc(raw_body)
            self._send_json(code, data)
            return

        if parsed.path == "/api/mcp-state":
            try:
                body = json.loads(raw_body) if raw_body.strip() else {}
            except Exception:
                body = {}
            self._send_json(200, MCP_BRIDGE.update_state(body))
            return

        if parsed.path != "/api/n8n-proxy":
            self.send_error(404, "Not Found")
            return

        try:
            envelope = json.loads(raw_body)
            target_url = str(envelope.get("targetUrl", "")).strip()
            payload = envelope.get("payload", {})
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": f"无效的请求体: {exc}"})
            return

        if not target_url.startswith(("http://", "https://")):
            self._send_json(400, {"ok": False, "error": "Webhook URL 必须以 http:// 或 https:// 开头"})
            return

        req = urllib.request.Request(
            target_url,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json", "Accept": "application/json"},
            method="POST",
        )

        ctx = ssl.create_default_context()
        try:
            with urllib.request.urlopen(req, timeout=60, context=ctx) as resp:
                status = resp.status
                body_text = resp.read().decode("utf-8", errors="replace")
                try:
                    data = json.loads(body_text)
                    if data.get("ok") is False and isinstance(data.get("raw"), str):
                        repaired = try_repair_llm_json(data["raw"], payload.get("action", ""))
                        if repaired is not None:
                            self._send_json(200, repaired)
                            return
                    data = clean_math_text(data)
                    self._send_json(status, data)
                except Exception:
                    repaired = try_repair_llm_json(body_text, payload.get("action", ""))
                    if repaired is not None:
                        self._send_json(200, repaired)
                    else:
                        self._send_json(status, {"ok": False, "error": f"无法解析响应: {body_text[:240]}"})
        except urllib.error.HTTPError as err:
            err_body = err.read().decode("utf-8", errors="replace")
            try:
                parsed_err = json.loads(err_body)
                self._send_json(err.code, parsed_err)
            except Exception:
                self._send_json(
                    err.code,
                    {"ok": False, "error": f"n8n 返回 HTTP {err.code}: {err_body[:300]}"},
                )
        except Exception as exc:
            self._send_json(502, {"ok": False, "error": f"连接 n8n 失败: {exc}"})

    def _send_json(self, code, data):
        encoded = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(encoded)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), LabHandler)
    print(f"Physics Lab server running at http://127.0.0.1:{PORT} (MCP endpoint: http://127.0.0.1:{PORT}/mcp)")
    server.serve_forever()
