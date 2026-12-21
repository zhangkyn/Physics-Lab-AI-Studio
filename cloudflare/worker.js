/**
 * Physics Lab AI Studio — Cloudflare Worker 公网代理网关
 * 功能：
 * 1. 自动处理浏览器 CORS 预检（支持 GitHub Pages / 本地开发跨域直连）
 * 2. 转发请求至上游 n8n Webhook（由环境变量 N8N_WEBHOOK_URL 配置）
 * 3. 自动修复大模型（如 Gemma）输出中的 LaTeX 非法转义 JSON 与常见公式符号
 * 4. 限制请求体大小并输出结构化 JSON 日志
 */

const MAX_BODY_BYTES = 6 * 1024 * 1024; // 6 MB（兼容压缩后的题目拍照 base64）

function buildCorsHeaders(request) {
  const origin = request.headers.get('Origin');
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function jsonResponse(request, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(request),
    },
  });
}

function cleanMathText(obj) {
  if (typeof obj === 'string') {
    let s = obj
      .replace(/\x0crac(?=\{)/g, '\\frac')
      .replace(/\t(heta|an|ext|imes|au|frac|o\b)/g, '\\t$1')
      .replace(/\x08(eta|ig|igg|oldsymbol)/g, '\\b$1')
      .replace(/\r(ho|ight)/g, '\\r$1')
      .replace(/\$\$/g, '')
      .replace(/\$/g, '')
      .replace(/\\(?:left|right|big|Big|bigg|Bigg)(?=[()[\]|{}.,/])/g, '')
      .replace(/\\(?:text|mathrm|mathbf|boldsymbol|operatorname)\{([^{}]+)\}/g, '$1');

    const replacements = [
      [/\\sin\b/g, 'sin'],
      [/\\cos\b/g, 'cos'],
      [/\\tan\b/g, 'tan'],
      [/\\cot\b/g, 'cot'],
      [/\\theta\b/g, 'θ'],
      [/\\alpha\b/g, 'α'],
      [/\\beta\b/g, 'β'],
      [/\\gamma\b/g, 'γ'],
      [/\\varphi\b|\\phi\b/g, 'φ'],
      [/\\mu_k/g, 'μk'],
      [/\\mu_s/g, 'μs'],
      [/\\mu\b/g, 'μ'],
      [/\\approx\b/g, '≈'],
      [/\\times\b/g, '×'],
      [/\\cdot\b/g, '·'],
      [/\\div\b/g, '÷'],
      [/\\pm\b/g, '±'],
      [/\\neq\b|\\ne\b/g, '≠'],
      [/\\leq\b|\\le\b/g, '≤'],
      [/\\geq\b|\\ge\b/g, '≥'],
      [/\\Rightarrow\b/g, '⇒'],
      [/\\rightarrow\b|\\to\b/g, '→'],
      [/\\leftarrow\b/g, '←'],
      [/\^\\circ|\\circ\b/g, '°'],
      [/\\pi\b/g, 'π'],
      [/\\Delta\b/g, 'Δ'],
      [/\\delta\b/g, 'δ'],
      [/\\omega\b/g, 'ω'],
      [/\\Omega\b/g, 'Ω'],
      [/\\lambda\b/g, 'λ'],
      [/\\rho\b/g, 'ρ'],
      [/\\tau\b/g, 'τ'],
      [/\\eta\b/g, 'η'],
      [/\\perp\b/g, '⊥'],
      [/\\parallel\b/g, '∥'],
      [/\\infty\b/g, '∞'],
    ];
    for (const [re, rep] of replacements) {
      s = s.replace(re, rep);
    }
    return s;
  }
  if (Array.isArray(obj)) return obj.map(cleanMathText);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = cleanMathText(v);
    }
    return out;
  }
  return obj;
}

function tryRepairLlmJson(rawText, action) {
  const m = String(rawText || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  let candidate = m[0];
  candidate = candidate.replace(/(?<!\\)\\([dt]?frac|sqrt|vec|overrightarrow)\b/g, '\\\\$1');
  const latexFixes = [
    [/(?<!\\)\\tan\b/g, 'tan'],
    [/(?<!\\)\\theta\b/g, 'θ'],
    [/(?<!\\)\\times\b/g, '×'],
    [/(?<!\\)\\to\b/g, '→'],
    [/(?<!\\)\\tau\b/g, 'τ'],
    [/(?<!\\)\\text\{([^{}]+)\}/g, '$1'],
    [/(?<!\\)\\mathrm\{([^{}]+)\}/g, '$1'],
    [/(?<!\\)\\sin\b/g, 'sin'],
    [/(?<!\\)\\cos\b/g, 'cos'],
    [/(?<!\\)\\mu_k/g, 'μk'],
    [/(?<!\\)\\mu_s/g, 'μs'],
    [/(?<!\\)\\mu\b/g, 'μ'],
    [/(?<!\\)\\approx\b/g, '≈'],
    [/(?<!\\)\\alpha\b/g, 'α'],
    [/(?<!\\)\\beta\b/g, 'β'],
    [/(?<!\\)\\rho\b/g, 'ρ'],
    [/(?<!\\)\\neq\b|(?<!\\)\\ne\b/g, '≠'],
    [/(?<!\\)\\(?:left|right)(?=[()[\]|{}.,/])/g, ''],
    [/(?<!\\)\\circ\b/g, '°'],
    [/(?<!\\)\\cdot\b/g, '·'],
    [/(?<!\\)\\leq\b|(?<!\\)\\le\b/g, '≤'],
    [/(?<!\\)\\geq\b|(?<!\\)\\ge\b/g, '≥'],
    [/(?<!\\)\\pi\b/g, 'π'],
    [/(?<!\\)\\Delta\b/g, 'Δ'],
    [/(?<!\\)\\omega\b/g, 'ω'],
  ];
  for (const [re, rep] of latexFixes) {
    candidate = candidate.replace(re, rep);
  }
  candidate = candidate.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
  try {
    const parsed = cleanMathText(JSON.parse(candidate));
    parsed.ok = true;
    if (!parsed.action && action) parsed.action = action;
    return parsed;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health' || url.pathname === '/physics-lab-ai')) {
      return jsonResponse(request, 200, {
        ok: true,
        service: 'physics-lab-ai-proxy',
        endpoint: `${url.origin}/physics-lab-ai`,
        upstreamConfigured: Boolean(env.N8N_WEBHOOK_URL),
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse(request, 405, { ok: false, error: 'Method Not Allowed, please use POST' });
    }

    if (url.pathname !== '/' && url.pathname !== '/physics-lab-ai') {
      return jsonResponse(request, 404, { ok: false, error: 'Not Found' });
    }

    const targetUrl = String(env.N8N_WEBHOOK_URL || '').trim();
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      return jsonResponse(request, 500, { ok: false, error: 'Worker 未配置有效 N8N_WEBHOOK_URL' });
    }

    const contentLength = Number(request.headers.get('Content-Length') || '0');
    if (contentLength > MAX_BODY_BYTES) {
      return jsonResponse(request, 413, { ok: false, error: '请求体过大，请压缩图片后重试' });
    }

    let rawBody;
    let payload;
    try {
      rawBody = await request.text();
      if (rawBody.length > MAX_BODY_BYTES) {
        return jsonResponse(request, 413, { ok: false, error: '请求体过大，请压缩图片后重试' });
      }
      payload = rawBody.trim() ? JSON.parse(rawBody) : {};
    } catch (err) {
      return jsonResponse(request, 400, { ok: false, error: `无效的 JSON 请求体: ${err.message}` });
    }

    const action = typeof payload.action === 'string' ? payload.action : '';
    const startedAt = Date.now();

    try {
      const upstreamResp = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const respText = await upstreamResp.text();
      console.log(JSON.stringify({
        event: 'proxy_upstream_response',
        action,
        status: upstreamResp.status,
        durationMs: Date.now() - startedAt,
      }));

      try {
        const parsed = JSON.parse(respText);
        if (parsed && parsed.ok === false && typeof parsed.raw === 'string') {
          const repaired = tryRepairLlmJson(parsed.raw, action);
          if (repaired) return jsonResponse(request, 200, repaired);
        }
        return jsonResponse(request, upstreamResp.status, cleanMathText(parsed));
      } catch {
        const repaired = tryRepairLlmJson(respText, action);
        if (repaired) return jsonResponse(request, 200, repaired);
        return jsonResponse(request, upstreamResp.ok ? 502 : upstreamResp.status, {
          ok: false,
          error: `上游 n8n 返回无法解析的响应（HTTP ${upstreamResp.status}）: ${respText.slice(0, 240)}`,
        });
      }
    } catch (err) {
      console.error(JSON.stringify({
        event: 'proxy_upstream_error',
        action,
        error: err.message,
        durationMs: Date.now() - startedAt,
      }));
      return jsonResponse(request, 502, {
        ok: false,
        error: `连接上游 n8n 失败: ${err.message}`,
      });
    }
  },
};
