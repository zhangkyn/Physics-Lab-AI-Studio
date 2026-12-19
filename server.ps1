# 知行 · 高中物理实验室 本地服务（PowerShell + 内联 C# 零依赖版）
# 能力：静态托管 + n8n 同源代理（严格区分 m/M + LaTeX JSON 修复）+ 标准 MCP Streamable HTTP (/mcp) + 浏览器实时桥接
# 运行方式：powershell -ExecutionPolicy Bypass -File server.ps1
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

Add-Type -ReferencedAssemblies 'System.Web.Extensions' -TypeDefinition @'
using System;
using System.Collections;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

public static class PhysicsJsonHelper {
    public static JavaScriptSerializer CreateSer() {
        var ser = new JavaScriptSerializer();
        ser.MaxJsonLength = 67108864;
        return ser;
    }

    public static string CleanMathString(string s) {
        if (string.IsNullOrEmpty(s)) return s;
        s = Regex.Replace(s, @"\x0crac(?=\{)", @"\frac");
        s = Regex.Replace(s, @"\t(heta|an|ext|imes|au|frac|o\b)", @"\t$1");
        s = Regex.Replace(s, @"\x08(eta|ig|igg|oldsymbol)", @"\b$1");
        s = Regex.Replace(s, @"\r(ho|ight)", @"\r$1");
        s = s.Replace("$$", "").Replace("$", "");
        s = Regex.Replace(s, @"\\(?:left|right|big|Big|bigg|Bigg)(?=[()\[\]|{}.,/])", "");
        s = Regex.Replace(s, @"\\(?:text|mathrm|mathbf|boldsymbol|operatorname)\{([^{}]+)\}", "$1");
        string[,] pairs = new string[,] {
            { @"\\sin\b", "sin" }, { @"\\cos\b", "cos" }, { @"\\tan\b", "tan" }, { @"\\cot\b", "cot" },
            { @"\\theta\b", "θ" }, { @"\\alpha\b", "α" }, { @"\\beta\b", "β" }, { @"\\gamma\b", "γ" },
            { @"\\varphi\b|\\phi\b", "φ" }, { @"\\mu_k", "μk" }, { @"\\mu_s", "μs" }, { @"\\mu\b", "μ" },
            { @"\\approx\b", "≈" }, { @"\\times\b", "×" }, { @"\\cdot\b", "·" }, { @"\\div\b", "÷" },
            { @"\\pm\b", "±" }, { @"\\neq\b|\\ne\b", "≠" }, { @"\\leq\b|\\le\b", "≤" }, { @"\\geq\b|\\ge\b", "≥" },
            { @"\\Rightarrow\b", "⇒" }, { @"\\rightarrow\b|\\to\b", "→" }, { @"\\leftarrow\b", "←" },
            { @"\^\\circ", "°" }, { @"\\circ\b", "°" }, { @"\\pi\b", "π" }, { @"\\Delta\b", "Δ" },
            { @"\\delta\b", "δ" }, { @"\\omega\b", "ω" }, { @"\\Omega\b", "Ω" }, { @"\\lambda\b", "λ" },
            { @"\\rho\b", "ρ" }, { @"\\tau\b", "τ" }, { @"\\eta\b", "η" }, { @"\\perp\b", "⊥" },
            { @"\\parallel\b", "∥" }, { @"\\infty\b", "∞" }
        };
        for (int i = 0; i < pairs.GetLength(0); i++) {
            s = Regex.Replace(s, pairs[i, 0], pairs[i, 1]);
        }
        return s;
    }

    private static object CleanObj(object obj) {
        if (obj == null) return null;
        var str = obj as string;
        if (str != null) return CleanMathString(str);
        var dict = obj as IDictionary<string, object>;
        if (dict != null) {
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            foreach (var kv in dict) res[kv.Key] = CleanObj(kv.Value);
            return res;
        }
        var arr = obj as object[];
        if (arr != null) {
            var res = new object[arr.Length];
            for (int i = 0; i < arr.Length; i++) res[i] = CleanObj(arr[i]);
            return res;
        }
        var list = obj as IList;
        if (list != null) {
            var res = new object[list.Count];
            for (int i = 0; i < list.Count; i++) res[i] = CleanObj(list[i]);
            return res;
        }
        return obj;
    }

    public static string[] UnpackEnvelope(string rawBody) {
        var ser = CreateSer();
        var env = ser.DeserializeObject(rawBody) as Dictionary<string, object>;
        if (env == null) throw new Exception("请求体不是 JSON 对象");
        string targetUrl = env.ContainsKey("targetUrl") && env["targetUrl"] != null ? env["targetUrl"].ToString().Trim() : "";
        object payloadObj = env.ContainsKey("payload") ? env["payload"] : new Dictionary<string, object>();
        string payloadJson = ser.Serialize(payloadObj);
        string action = "";
        var pDict = payloadObj as Dictionary<string, object>;
        if (pDict != null && pDict.ContainsKey("action") && pDict["action"] != null) action = pDict["action"].ToString();
        return new string[] { targetUrl, payloadJson, action };
    }

    public static string MakeErrorJson(string msg) {
        var ser = CreateSer();
        var d = new Dictionary<string, object>(StringComparer.Ordinal);
        d["ok"] = false;
        d["error"] = msg ?? "未知错误";
        return ser.Serialize(d);
    }

    private static string TryRepairToJson(string rawText, string action) {
        if (string.IsNullOrEmpty(rawText)) return null;
        var m = Regex.Match(rawText, @"\{[\s\S]*\}");
        if (!m.Success) return null;
        string cand = m.Value;
        cand = Regex.Replace(cand, @"(?<!\\)\\([dt]?frac|sqrt|vec|overrightarrow)\b", @"\\$1");
        string[,] fixes = new string[,] {
            { @"(?<!\\)\\tan\b", "tan" }, { @"(?<!\\)\\theta\b", "θ" }, { @"(?<!\\)\\times\b", "×" },
            { @"(?<!\\)\\to\b", "→" }, { @"(?<!\\)\\tau\b", "τ" },
            { @"(?<!\\)\\text\{([^{}]+)\}", "$1" }, { @"(?<!\\)\\mathrm\{([^{}]+)\}", "$1" },
            { @"(?<!\\)\\sin\b", "sin" }, { @"(?<!\\)\\cos\b", "cos" },
            { @"(?<!\\)\\mu_k", "μk" }, { @"(?<!\\)\\mu_s", "μs" }, { @"(?<!\\)\\mu\b", "μ" },
            { @"(?<!\\)\\approx\b", "≈" }, { @"(?<!\\)\\alpha\b", "α" }, { @"(?<!\\)\\beta\b", "β" },
            { @"(?<!\\)\\rho\b", "ρ" }, { @"(?<!\\)\\neq\b|(?<!\\)\\ne\b", "≠" },
            { @"(?<!\\)\\(?:left|right)(?=[()\[\]|{}.,/])", "" },
            { @"(?<!\\)\\circ\b", "°" }, { @"(?<!\\)\\cdot\b", "·" },
            { @"(?<!\\)\\leq\b|(?<!\\)\\le\b", "≤" }, { @"(?<!\\)\\geq\b|(?<!\\)\\ge\b", "≥" },
            { @"(?<!\\)\\pi\b", "π" }, { @"(?<!\\)\\Delta\b", "Δ" }, { @"(?<!\\)\\omega\b", "ω" }
        };
        for (int i = 0; i < fixes.GetLength(0); i++) cand = Regex.Replace(cand, fixes[i, 0], fixes[i, 1]);
        cand = Regex.Replace(cand, @"\\(?![""\\/bfnrtu])", @"\\");
        try {
            var ser = CreateSer();
            var obj = ser.DeserializeObject(cand) as Dictionary<string, object>;
            if (obj == null) return null;
            var cleaned = (Dictionary<string, object>)CleanObj(obj);
            cleaned["ok"] = true;
            if (!cleaned.ContainsKey("action")) cleaned["action"] = action;
            return ser.Serialize(cleaned);
        } catch {
            return null;
        }
    }

    public static string ProcessUpstreamResponse(string respText, string action, out int outCode, int upstreamCode) {
        outCode = upstreamCode;
        var ser = CreateSer();
        try {
            var parsed = ser.DeserializeObject(respText);
            var dict = parsed as Dictionary<string, object>;
            if (dict != null && dict.ContainsKey("ok") && dict["ok"] is bool && !(bool)dict["ok"]
                && dict.ContainsKey("raw") && dict["raw"] is string) {
                var repaired = TryRepairToJson((string)dict["raw"], action);
                if (repaired != null) { outCode = 200; return repaired; }
            }
            return ser.Serialize(CleanObj(parsed));
        } catch {
            var repaired = TryRepairToJson(respText, action);
            if (repaired != null) { outCode = 200; return repaired; }
            string preview = respText != null ? respText.Substring(0, Math.Min(240, respText.Length)) : "";
            return MakeErrorJson("无法解析响应: " + preview);
        }
    }
}

public static class PhysicsMcpServer {
    private static readonly object Sync = new object();
    private static Dictionary<string, object> LabState = new Dictionary<string, object>(StringComparer.Ordinal);
    private static readonly List<Dictionary<string, object>> Events = new List<Dictionary<string, object>>();
    private static int Seq = 0;
    private static DateTime LastBrowserHeartbeat = DateTime.MinValue;

    private static readonly string ModelsCatalogJson = @"[
      {""id"":""incline"",""name"":""斜面上的滑块"",""params"":[""m"",""theta"",""muK"",""muS"",""g""]},
      {""id"":""pull"",""name"":""水平面斜拉滑块"",""params"":[""m"",""F"",""alpha"",""mu"",""g""]},
      {""id"":""pulley"",""name"":""竖直悬挂滑轮（阿特伍德机）"",""params"":[""m1"",""m2"",""g""]},
      {""id"":""pulley_table"",""name"":""水平桌面/地面 + 悬挂滑轮"",""params"":[""m"",""M"",""F"",""theta"",""mu"",""h"",""tCut"",""g""]},
      {""id"":""conveyor"",""name"":""传送带模型（水平/倾斜）"",""params"":[""beltType"",""dir"",""m"",""theta"",""mu"",""v0"",""vBelt"",""L"",""g""]},
      {""id"":""plank"",""name"":""板块模型（滑块-木板双体，含离板下落）"",""params"":[""forceOn"",""m"",""M"",""L"",""F"",""v0"",""mu1"",""mu2"",""g""]},
      {""id"":""vertical_circle"",""name"":""竖直面圆周运动（绳轨/杆管）"",""params"":[""supportType"",""viewPoint"",""m"",""R"",""vTop"",""theta"",""g""]},
      {""id"":""orbit"",""name"":""卫星变轨与天体运动"",""params"":[""orbitStage"",""r1"",""r2"",""GM"",""m""]},
      {""id"":""equilibrium"",""name"":""共点力平衡（双绳吊运）"",""params"":[""qDir"",""m"",""alpha"",""beta"",""h"",""g""]},
      {""id"":""projectile"",""name"":""平抛运动"",""params"":[""v0"",""h0"",""m"",""g""]},
      {""id"":""circular"",""name"":""圆锥摆（水平圆周）"",""params"":[""m"",""L"",""theta"",""g""]},
      {""id"":""vertical"",""name"":""竖直上抛与自由落体"",""params"":[""v0"",""h0"",""m"",""g""]},
      {""id"":""spring"",""name"":""水平弹簧振子"",""params"":[""m"",""k"",""A"",""g""]},
      {""id"":""collision"",""name"":""一维两球碰撞（动量守恒）"",""params"":[""m1"",""v1"",""m2"",""v2"",""e""]},
      {""id"":""composite"",""name"":""斜面组合（斜面滑轮/斜面弹簧）"",""params"":[""topology"",""mA"",""mB"",""theta"",""mu"",""k"",""x0"",""g""]}
    ]";

    public static string UpdateBrowserState(string rawBody) {
        var ser = PhysicsJsonHelper.CreateSer();
        var incoming = ser.DeserializeObject(rawBody) as Dictionary<string, object>;
        lock (Sync) {
            if (incoming != null) LabState = incoming;
            LastBrowserHeartbeat = DateTime.UtcNow;
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            res["ok"] = true;
            res["seq"] = Seq;
            return ser.Serialize(res);
        }
    }

    public static string PollBrowserEvents(int since) {
        var ser = PhysicsJsonHelper.CreateSer();
        lock (Sync) {
            LastBrowserHeartbeat = DateTime.UtcNow;
            var pending = new List<Dictionary<string, object>>();
            foreach (var ev in Events) {
                int evSeq = Convert.ToInt32(ev["seq"]);
                if (evSeq > since) pending.Add(ev);
            }
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            res["ok"] = true;
            res["seq"] = Seq;
            res["events"] = pending.ToArray();
            return ser.Serialize(res);
        }
    }

    public static string GetBridgeStatus() {
        var ser = PhysicsJsonHelper.CreateSer();
        lock (Sync) {
            bool browserOnline = (DateTime.UtcNow - LastBrowserHeartbeat).TotalSeconds < 12;
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            res["ok"] = true;
            res["mcpEndpoint"] = "http://127.0.0.1:8765/mcp";
            res["protocol"] = "MCP JSON-RPC 2.0 (Streamable HTTP + Stdio)";
            res["browserConnected"] = browserOnline;
            res["eventSeq"] = Seq;
            return ser.Serialize(res);
        }
    }

    private static int EnqueueCommand(string command, Dictionary<string, object> data) {
        lock (Sync) {
            Seq++;
            var ev = new Dictionary<string, object>(StringComparer.Ordinal);
            ev["seq"] = Seq;
            ev["command"] = command;
            ev["data"] = data ?? new Dictionary<string, object>(StringComparer.Ordinal);
            ev["ts"] = DateTime.UtcNow.ToString("o");
            Events.Add(ev);
            if (Events.Count > 100) Events.RemoveRange(0, Events.Count - 100);
            return Seq;
        }
    }

    private static double GetD(Dictionary<string, object> p, string key, double fb) {
        if (p == null || !p.ContainsKey(key) || p[key] == null) return fb;
        double v;
        if (double.TryParse(p[key].ToString(), out v) && !double.IsNaN(v)) return v;
        return fb;
    }

    private static Dictionary<string, object> DeterministicVerify(string modelType, Dictionary<string, object> p) {
        var outMap = new Dictionary<string, object>(StringComparer.Ordinal);
        outMap["modelType"] = modelType;
        const double DEG = Math.PI / 180.0;
        if (modelType == "pulley_table") {
            double m = GetD(p, "m", 40), M = GetD(p, "M", 80), F = GetD(p, "F", 750);
            double theta = GetD(p, "theta", 0), mu = GetD(p, "mu", 0.25), h = GetD(p, "h", 8), g = GetD(p, "g", 10);
            double rad = theta * DEG;
            double N = Math.Max(0, M * g - F * Math.Sin(rad));
            double fMax = mu * N;
            double FUni = (m * g + mu * M * g) / (Math.Cos(rad) + mu * Math.Sin(rad));
            double drive = F * Math.Cos(rad) - m * g;
            double a1 = drive > fMax ? (drive - fMax) / (m + M) : (drive < -fMax ? (drive + fMax) / (m + M) : 0);
            double T = m * (g + a1);
            double a2 = (m * g + mu * M * g) / (m + M);
            outMap["FUniform"] = Math.Round(FUni, 2);
            outMap["N"] = Math.Round(N, 2);
            outMap["a1"] = Math.Round(a1, 3);
            outMap["T"] = Math.Round(T, 2);
            outMap["decelAfterCut"] = Math.Round(a2, 3);
            if (a1 > 1e-4) outMap["tMinCut"] = Math.Round(Math.Sqrt(2 * h / (a1 * (1 + a1 / a2))), 3);
        } else if (modelType == "incline") {
            double m = GetD(p, "m", 2), th = GetD(p, "theta", 30), muK = GetD(p, "muK", 0.2), muS = GetD(p, "muS", 0.25), g = GetD(p, "g", 10);
            double rad = th * DEG;
            double Gx = m * g * Math.Sin(rad), N = m * g * Math.Cos(rad);
            bool slide = Gx > muS * N + 1e-6;
            double f = slide ? muK * N : Gx;
            double a = slide ? Math.Max(0, Gx - f) / m : 0;
            outMap["willSlide"] = slide; outMap["N"] = Math.Round(N, 2); outMap["f"] = Math.Round(f, 2); outMap["a"] = Math.Round(a, 3);
        } else if (modelType == "equilibrium") {
            string qDir = (p != null && p.ContainsKey("qDir") && p["qDir"] != null) ? p["qDir"].ToString() : "down";
            double m = GetD(p, "m", 42), al = GetD(p, "alpha", 37) * DEG, be = GetD(p, "beta", 53) * DEG, h = GetD(p, "h", 10), g = GetD(p, "g", 10);
            double det = Math.Max(0.02, Math.Abs(qDir == "down" ? Math.Sin(be - al) : Math.Sin(al + be)));
            outMap["TP"] = Math.Round(m * g * Math.Sin(be) / det, 2);
            outMap["TQ"] = Math.Round(m * g * Math.Sin(al) / det, 2);
            outMap["WTotal"] = Math.Round(-m * g * h, 2);
        } else if (modelType == "vertical_circle") {
            double m = GetD(p, "m", 1), R = GetD(p, "R", 1), vTop = GetD(p, "vTop", 4), g = GetD(p, "g", 10);
            outMap["vCritRope"] = Math.Round(Math.Sqrt(g * R), 3);
            outMap["FNTop"] = Math.Round(m * vTop * vTop / R - m * g, 2);
            outMap["vBot"] = Math.Round(Math.Sqrt(vTop * vTop + 4 * g * R), 3);
            outMap["FNBot"] = Math.Round(m * (vTop * vTop + 4 * g * R) / R + m * g, 2);
        } else if (modelType == "plank") {
            double m = GetD(p, "m", 2), M = GetD(p, "M", 4), F = GetD(p, "F", 32), mu1 = GetD(p, "mu1", 0.3), mu2 = GetD(p, "mu2", 0.1), g = GetD(p, "g", 10);
            double f1Max = mu1 * m * g, f2Max = mu2 * (m + M) * g;
            double FCrit = (m + M) * mu1 * g + f2Max;
            outMap["f1Max"] = Math.Round(f1Max, 2);
            outMap["f2Max"] = Math.Round(f2Max, 2);
            outMap["FCritOnPlank"] = Math.Round(FCrit, 2);
            outMap["willSlipWhenPullM"] = F > FCrit;
        } else if (modelType == "conveyor") {
            double m = GetD(p, "m", 2), th = GetD(p, "theta", 30) * DEG, mu = GetD(p, "mu", 0.8), g = GetD(p, "g", 10);
            outMap["tanTheta"] = Math.Round(Math.Tan(th), 3);
            outMap["muGeTanTheta"] = mu >= Math.Tan(th);
            outMap["fKinMax"] = Math.Round(mu * m * g * Math.Cos(th), 2);
        } else {
            outMap["note"] = "请调用 build_experiment 同步至前端引擎获取完整时域仿真与 KPI";
        }
        return outMap;
    }

    private static object[] BuildToolsList() {
        var ser = PhysicsJsonHelper.CreateSer();
        string toolsJson = @"[
          {
            ""name"": ""list_physics_models"",
            ""description"": ""列出知行高中物理实验室全部 15 个内置确定性力学模型及其参数字段 Schema（斜面、斜拉、竖直滑轮、水平+悬挂滑轮、传送带、板块含离板下落、竖直面圆周、卫星变轨、共点力平衡、平抛、圆锥摆、竖直抛体、弹簧振子、两球碰撞、斜面组合）。"",
            ""inputSchema"": { ""type"": ""object"", ""properties"": {}, ""additionalProperties"": false }
          },
          {
            ""name"": ""get_lab_state"",
            ""description"": ""读取用户浏览器中当前物理实验台的实时状态：包括题干文字、学生解法、当前选中的模型、所有滑块参数、播放时刻与实时 KPI。"",
            ""inputSchema"": { ""type"": ""object"", ""properties"": {}, ""additionalProperties"": false }
          },
          {
            ""name"": ""build_experiment"",
            ""description"": ""由 MCP Agent 直接驱动物理实验台建模：自动切换模型、同步所有控制变量滑块参数、更新题目文字与分步启发式推导，并实时重绘运动图、受力分析图和 v-t/x-t 曲线。"",
            ""inputSchema"": {
              ""type"": ""object"",
              ""required"": [""modelType"", ""params""],
              ""properties"": {
                ""modelType"": { ""type"": ""string"", ""description"": ""模型 ID：incline | pull | pulley | pulley_table | conveyor | plank | vertical_circle | orbit | equilibrium | projectile | circular | vertical | spring | collision | composite"" },
                ""params"": { ""type"": ""object"", ""description"": ""纯数值/枚举参数对象（严格区分大小写 m 与 M）"" },
                ""phase"": { ""type"": ""string"", ""description"": ""运动阶段，如 uniform / horizontal_accel / min_time / co_move / slip"" },
                ""extractedProblem"": { ""type"": ""string"", ""description"": ""整理后的完整题干文本"" },
                ""summary"": { ""type"": ""string"", ""description"": ""一句话总结模型与关键条件"" },
                ""formulaHint"": { ""type"": ""string"", ""description"": ""给学生的观察与控制变量建议"" },
                ""thinkingSteps"": {
                  ""type"": ""array"",
                  ""items"": {
                    ""type"": ""object"",
                    ""properties"": {
                      ""title"": { ""type"": ""string"" },
                      ""hint"": { ""type"": ""string"" },
                      ""result"": { ""type"": ""string"" }
                    }
                  }
                }
              }
            }
          },
          {
            ""name"": ""update_parameters"",
            ""description"": ""实时修改当前模型的一个或多个控制变量参数（滑块同步更新并立即重绘实验图与曲线）。"",
            ""inputSchema"": {
              ""type"": ""object"",
              ""required"": [""params""],
              ""properties"": {
                ""params"": { ""type"": ""object"", ""description"": ""要更新的参数键值对"" }
              }
            }
          },
          {
            ""name"": ""control_simulation"",
            ""description"": ""控制实验台交互：播放/暂停/复位、跳转时间 t、调整倍速、一键切换「仅看题目原图(scene_only) / 显示受力分析图(full)」或正交分解开关。"",
            ""inputSchema"": {
              ""type"": ""object"",
              ""properties"": {
                ""playback"": { ""type"": ""string"", ""enum"": [""play"", ""pause"", ""reset""] },
                ""t"": { ""type"": ""number"", ""description"": ""跳转到指定仿真时刻（秒）"" },
                ""speed"": { ""type"": ""number"", ""description"": ""播放倍速：0.25 / 0.5 / 1 / 1.5 / 2"" },
                ""viewLayer"": { ""type"": ""string"", ""enum"": [""scene_only"", ""full""], ""description"": ""scene_only=仅看题目原图，full=显示受力分析图"" },
                ""showDecompose"": { ""type"": ""boolean"", ""description"": ""是否显示力的正交分解"" },
                ""workMode"": { ""type"": ""string"", ""enum"": [""problem"", ""diagnose"", ""free""] }
              }
            }
          },
          {
            ""name"": ""push_visual_diagnosis"",
            ""description"": ""向实验台推送学生的解法图解诊断结果，在页面实时渲染红绿双对比图（左：受力矢量核对，右：正确 vs 学生推演 v-t 曲线对比）与分步订正引导。"",
            ""inputSchema"": {
              ""type"": ""object"",
              ""required"": [""verdict"", ""level""],
              ""properties"": {
                ""verdict"": { ""type"": ""string"" },
                ""level"": { ""type"": ""string"", ""enum"": [""good"", ""warn"", ""fix""] },
                ""visualDiff"": {
                  ""type"": ""object"",
                  ""properties"": {
                    ""forces"": { ""type"": ""array"" },
                    ""correctAccel"": { ""type"": ""number"" },
                    ""studentAccel"": { ""type"": ""number"" }
                  }
                },
                ""forceChecks"": { ""type"": ""array"" },
                ""misconceptions"": { ""type"": ""array"", ""items"": { ""type"": ""string"" } },
                ""guidance"": { ""type"": ""array"", ""items"": { ""type"": ""string"" } },
                ""nextExperiment"": { ""type"": ""string"" }
              }
            }
          },
          {
            ""name"": ""simulate_physics"",
            ""description"": ""调用内置确定性物理求解器直接验算关键受力、加速度与临界值（防止大模型算术幻觉）。"",
            ""inputSchema"": {
              ""type"": ""object"",
              ""required"": [""modelType"", ""params""],
              ""properties"": {
                ""modelType"": { ""type"": ""string"" },
                ""params"": { ""type"": ""object"" }
              }
            }
          }
        ]";
        return (object[])ser.DeserializeObject(toolsJson);
    }

    private static string MakeRpcResult(object id, object result) {
        var ser = PhysicsJsonHelper.CreateSer();
        var resp = new Dictionary<string, object>(StringComparer.Ordinal);
        resp["jsonrpc"] = "2.0";
        resp["id"] = id;
        resp["result"] = result;
        return ser.Serialize(resp);
    }

    private static string MakeRpcError(object id, int code, string message) {
        var ser = PhysicsJsonHelper.CreateSer();
        var err = new Dictionary<string, object>(StringComparer.Ordinal);
        err["code"] = code;
        err["message"] = message;
        var resp = new Dictionary<string, object>(StringComparer.Ordinal);
        resp["jsonrpc"] = "2.0";
        resp["id"] = id;
        resp["error"] = err;
        return ser.Serialize(resp);
    }

    private static Dictionary<string, object> ToolTextResult(object payload, bool isError) {
        var ser = PhysicsJsonHelper.CreateSer();
        var item = new Dictionary<string, object>(StringComparer.Ordinal);
        item["type"] = "text";
        item["text"] = payload is string ? (string)payload : ser.Serialize(payload);
        var res = new Dictionary<string, object>(StringComparer.Ordinal);
        res["content"] = new object[] { item };
        res["isError"] = isError;
        return res;
    }

    public static string HandleRpc(string rawBody, out int httpStatus) {
        httpStatus = 200;
        var ser = PhysicsJsonHelper.CreateSer();
        Dictionary<string, object> req;
        try {
            req = ser.DeserializeObject(rawBody) as Dictionary<string, object>;
            if (req == null) { httpStatus = 400; return MakeRpcError(null, -32600, "Invalid JSON-RPC request"); }
        } catch (Exception ex) {
            httpStatus = 400;
            return MakeRpcError(null, -32700, "Parse error: " + ex.Message);
        }

        object id = req.ContainsKey("id") ? req["id"] : null;
        string method = req.ContainsKey("method") && req["method"] != null ? req["method"].ToString() : "";
        var paramsObj = req.ContainsKey("params") ? req["params"] as Dictionary<string, object> : null;

        // Notification (no id)
        if (method.StartsWith("notifications/")) {
            httpStatus = 202;
            return "{}";
        }

        if (method == "initialize") {
            string clientProto = (paramsObj != null && paramsObj.ContainsKey("protocolVersion") && paramsObj["protocolVersion"] != null)
                ? paramsObj["protocolVersion"].ToString()
                : "2024-11-05";
            var caps = new Dictionary<string, object>(StringComparer.Ordinal);
            caps["tools"] = new Dictionary<string, object>(StringComparer.Ordinal);
            caps["resources"] = new Dictionary<string, object>(StringComparer.Ordinal);
            var info = new Dictionary<string, object>(StringComparer.Ordinal);
            info["name"] = "physics-lab-ai-studio";
            info["version"] = "2.1.0";
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            res["protocolVersion"] = clientProto;
            res["capabilities"] = caps;
            res["serverInfo"] = info;
            res["instructions"] = "Physics Lab AI Studio MCP Server：可读取当前实验台状态、用确定性引擎验算物理量，并直接驱动页面建模、同步参数、控制动画与推送图解诊断。";
            return MakeRpcResult(id, res);
        }

        if (method == "ping") {
            return MakeRpcResult(id, new Dictionary<string, object>(StringComparer.Ordinal));
        }

        if (method == "tools/list") {
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            res["tools"] = BuildToolsList();
            return MakeRpcResult(id, res);
        }

        if (method == "resources/list") {
            var r1 = new Dictionary<string, object>(StringComparer.Ordinal);
            r1["uri"] = "physics://models/schema";
            r1["name"] = "15 大高中力学模型参数 Schema";
            r1["mimeType"] = "application/json";
            var r2 = new Dictionary<string, object>(StringComparer.Ordinal);
            r2["uri"] = "physics://lab/state";
            r2["name"] = "当前实验台实时状态";
            r2["mimeType"] = "application/json";
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            res["resources"] = new object[] { r1, r2 };
            return MakeRpcResult(id, res);
        }

        if (method == "resources/read") {
            string uri = (paramsObj != null && paramsObj.ContainsKey("uri") && paramsObj["uri"] != null) ? paramsObj["uri"].ToString() : "";
            var c = new Dictionary<string, object>(StringComparer.Ordinal);
            c["uri"] = uri;
            c["mimeType"] = "application/json";
            if (uri == "physics://models/schema") {
                c["text"] = ModelsCatalogJson;
            } else if (uri == "physics://lab/state") {
                lock (Sync) { c["text"] = ser.Serialize(LabState); }
            } else {
                return MakeRpcError(id, -32602, "Unknown resource URI: " + uri);
            }
            var res = new Dictionary<string, object>(StringComparer.Ordinal);
            res["contents"] = new object[] { c };
            return MakeRpcResult(id, res);
        }

        if (method == "tools/call") {
            string name = (paramsObj != null && paramsObj.ContainsKey("name") && paramsObj["name"] != null) ? paramsObj["name"].ToString() : "";
            var args = (paramsObj != null && paramsObj.ContainsKey("arguments")) ? paramsObj["arguments"] as Dictionary<string, object> : new Dictionary<string, object>(StringComparer.Ordinal);
            if (args == null) args = new Dictionary<string, object>(StringComparer.Ordinal);

            if (name == "list_physics_models") {
                return MakeRpcResult(id, ToolTextResult(ModelsCatalogJson, false));
            }
            if (name == "get_lab_state") {
                lock (Sync) {
                    var snap = new Dictionary<string, object>(StringComparer.Ordinal);
                    snap["browserConnected"] = (DateTime.UtcNow - LastBrowserHeartbeat).TotalSeconds < 12;
                    snap["state"] = LabState;
                    return MakeRpcResult(id, ToolTextResult(snap, false));
                }
            }
            if (name == "simulate_physics") {
                string mt = args.ContainsKey("modelType") && args["modelType"] != null ? args["modelType"].ToString() : "incline";
                var ps = args.ContainsKey("params") ? args["params"] as Dictionary<string, object> : new Dictionary<string, object>(StringComparer.Ordinal);
                return MakeRpcResult(id, ToolTextResult(DeterministicVerify(mt, ps), false));
            }
            if (name == "build_experiment" || name == "update_parameters" || name == "control_simulation" || name == "push_visual_diagnosis") {
                int seq = EnqueueCommand(name, args);
                var ack = new Dictionary<string, object>(StringComparer.Ordinal);
                ack["ok"] = true;
                ack["dispatchedCommand"] = name;
                ack["seq"] = seq;
                ack["browserConnected"] = (DateTime.UtcNow - LastBrowserHeartbeat).TotalSeconds < 12;
                if (name == "build_experiment" && args.ContainsKey("modelType") && args.ContainsKey("params")) {
                    ack["verifiedPhysics"] = DeterministicVerify(args["modelType"].ToString(), args["params"] as Dictionary<string, object>);
                }
                return MakeRpcResult(id, ToolTextResult(ack, false));
            }
            return MakeRpcError(id, -32601, "Unknown tool: " + name);
        }

        return MakeRpcError(id, -32601, "Method not found: " + method);
    }
}
'@

$Port = 8765
$BaseDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$MimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.htm'  = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'application/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.ico'  = 'image/x-icon'
    '.md'   = 'text/markdown; charset=utf-8'
}

function Send-RawJson($Response, [int]$StatusCode, [string]$JsonString) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($JsonString)
    $Response.StatusCode = $StatusCode
    $Response.ContentType = 'application/json; charset=utf-8'
    $Response.Headers['Cache-Control'] = 'no-store'
    $Response.Headers['Access-Control-Allow-Origin'] = '*'
    $Response.Headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept, Mcp-Session-Id'
    $Response.Headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    $Response.ContentLength64 = $bytes.Length
    $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Response.OutputStream.Close()
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://127.0.0.1:$Port/")
$Listener.Start()
Write-Output "Physics Lab server running at http://127.0.0.1:$Port (MCP endpoint: http://127.0.0.1:$Port/mcp)"

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $Req = $Context.Request
        $Res = $Context.Response
        try {
            $Path = $Req.Url.AbsolutePath

            if ($Req.HttpMethod -eq 'OPTIONS') {
                Send-RawJson $Res 200 '{}'
                continue
            }

            # === MCP Streamable HTTP 端点（POST /mcp & GET /mcp 健康说明） ===
            if ($Path -eq '/mcp') {
                if ($Req.HttpMethod -eq 'GET') {
                    Send-RawJson $Res 200 ([PhysicsMcpServer]::GetBridgeStatus())
                    continue
                }
                if ($Req.HttpMethod -eq 'POST') {
                    $reader = New-Object System.IO.StreamReader($Req.InputStream, [System.Text.Encoding]::UTF8)
                    $rawBody = $reader.ReadToEnd()
                    $reader.Close()
                    $httpCode = 200
                    $rpcOut = [PhysicsMcpServer]::HandleRpc($rawBody, [ref]$httpCode)
                    Send-RawJson $Res $httpCode $rpcOut
                    continue
                }
            }

            # === 前端实时 MCP 桥接接口 ===
            if ($Path -eq '/api/mcp-status' -and $Req.HttpMethod -eq 'GET') {
                Send-RawJson $Res 200 ([PhysicsMcpServer]::GetBridgeStatus())
                continue
            }
            if ($Path -eq '/api/mcp-state' -and $Req.HttpMethod -eq 'POST') {
                $reader = New-Object System.IO.StreamReader($Req.InputStream, [System.Text.Encoding]::UTF8)
                $rawBody = $reader.ReadToEnd()
                $reader.Close()
                Send-RawJson $Res 200 ([PhysicsMcpServer]::UpdateBrowserState($rawBody))
                continue
            }
            if ($Path -eq '/api/mcp-events' -and $Req.HttpMethod -eq 'GET') {
                $sinceStr = $Req.QueryString['since']
                $sinceVal = 0
                [void][int]::TryParse($sinceStr, [ref]$sinceVal)
                Send-RawJson $Res 200 ([PhysicsMcpServer]::PollBrowserEvents($sinceVal))
                continue
            }

            # === 原有 n8n 同源代理（完整保留） ===
            if ($Req.HttpMethod -eq 'POST' -and $Path -eq '/api/n8n-proxy') {
                $reader = New-Object System.IO.StreamReader($Req.InputStream, [System.Text.Encoding]::UTF8)
                $rawBody = $reader.ReadToEnd()
                $reader.Close()

                try {
                    $unpacked = [PhysicsJsonHelper]::UnpackEnvelope($rawBody)
                    $targetUrl = $unpacked[0]
                    $payloadJson = $unpacked[1]
                    $actionName = $unpacked[2]
                } catch {
                    Send-RawJson $Res 400 ([PhysicsJsonHelper]::MakeErrorJson("无效的请求体: $($_.Exception.Message)"))
                    continue
                }

                if (-not ($targetUrl.StartsWith('http://') -or $targetUrl.StartsWith('https://'))) {
                    Send-RawJson $Res 400 ([PhysicsJsonHelper]::MakeErrorJson('Webhook URL 必须以 http:// 或 https:// 开头'))
                    continue
                }

                try {
                    $webReq = [System.Net.HttpWebRequest]::Create($targetUrl)
                    $webReq.Method = 'POST'
                    $webReq.ContentType = 'application/json; charset=utf-8'
                    $webReq.Accept = 'application/json'
                    $webReq.Timeout = 60000
                    $postBytes = [System.Text.Encoding]::UTF8.GetBytes($payloadJson)
                    $webReq.ContentLength = $postBytes.Length
                    $reqStream = $webReq.GetRequestStream()
                    $reqStream.Write($postBytes, 0, $postBytes.Length)
                    $reqStream.Close()

                    $webResp = $webReq.GetResponse()
                    $status = [int]$webResp.StatusCode
                    $sr = New-Object System.IO.StreamReader($webResp.GetResponseStream(), [System.Text.Encoding]::UTF8)
                    $respText = $sr.ReadToEnd()
                    $sr.Close()
                    $webResp.Close()

                    $outCode = $status
                    $outJson = [PhysicsJsonHelper]::ProcessUpstreamResponse($respText, $actionName, [ref]$outCode, $status)
                    Send-RawJson $Res $outCode $outJson
                } catch [System.Net.WebException] {
                    $errResp = $_.Exception.Response
                    if ($null -ne $errResp) {
                        $code = [int]$errResp.StatusCode
                        $sr = New-Object System.IO.StreamReader($errResp.GetResponseStream(), [System.Text.Encoding]::UTF8)
                        $errBody = $sr.ReadToEnd()
                        $sr.Close()
                        if ($errBody.TrimStart().StartsWith('{')) {
                            Send-RawJson $Res $code $errBody
                        } else {
                            Send-RawJson $Res $code ([PhysicsJsonHelper]::MakeErrorJson("n8n 返回 HTTP ${code}: $($errBody.Substring(0, [Math]::Min(300, $errBody.Length)))"))
                        }
                    } else {
                        Send-RawJson $Res 502 ([PhysicsJsonHelper]::MakeErrorJson("连接 n8n 失败: $($_.Exception.Message)"))
                    }
                }
                continue
            }

            if ($Path -eq '/' -or [string]::IsNullOrEmpty($Path)) {
                $RelPath = 'index.html'
            } else {
                $RelPath = [System.Uri]::UnescapeDataString($Path.TrimStart('/')).Replace('/', '\')
            }

            $FullPath = [System.IO.Path]::GetFullPath((Join-Path $BaseDir $RelPath))
            if (-not $FullPath.StartsWith($BaseDir, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $FullPath -PathType Leaf)) {
                $Res.StatusCode = 404
                $bytes = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
                $Res.OutputStream.Write($bytes, 0, $bytes.Length)
                $Res.OutputStream.Close()
                continue
            }

            $ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
            $Res.ContentType = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { 'application/octet-stream' }
            $Res.Headers['Cache-Control'] = 'no-store'
            $fileBytes = [System.IO.File]::ReadAllBytes($FullPath)
            $Res.StatusCode = 200
            $Res.ContentLength64 = $fileBytes.Length
            $Res.OutputStream.Write($fileBytes, 0, $fileBytes.Length)
            $Res.OutputStream.Close()
        } catch {
            try {
                Send-RawJson $Res 500 ([PhysicsJsonHelper]::MakeErrorJson("本地代理内部错误: $($_.Exception.Message)"))
            } catch {}
        }
    }
} finally {
    $Listener.Stop()
    $Listener.Close()
}
