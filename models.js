/**
 * 知行 · 高中物理实验室 — 物理模型引擎、双视图渲染与分步推导引擎
 * 支持四大高中力学核心模型：
 * 1. incline    — 斜面上的滑块
 * 2. pull       — 水平面斜拉滑块（拉力分解与摩擦力）
 * 3. projectile — 平抛运动
 * 4. spring     — 水平弹簧振子（简谐运动）
 */

(function (global) {
  const DEG2RAD = Math.PI / 180;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function setupHiDPICanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || canvas.width));
    const h = Math.max(100, Math.round(rect.height || canvas.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, width = 2.4, dashed = false) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 3) return;
    const angle = Math.atan2(dy, dx);
    const headLen = Math.min(11, Math.max(7, len * 0.25));

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(angle) * (headLen * 0.65), y2 - Math.sin(angle) * (headLen * 0.65));
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6.5),
      y2 - headLen * Math.sin(angle - Math.PI / 6.5)
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6.5),
      y2 - headLen * Math.sin(angle + Math.PI / 6.5)
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawVectorLabel(ctx, text, x, y, color, align = 'left') {
    ctx.save();
    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  const MODELS = {
    incline: {
      id: 'incline',
      title: '斜面上的滑块',
      duration: 3.0,
      hasDecompose: true,
      paramsTip: '静摩擦系数须不小于动摩擦系数；拖动滑块可观察“静止 ↔ 加速下滑”的临界点',
      samples: [
        {
          text: '质量 2 kg 的滑块在 30° 斜面上从静止释放，动摩擦系数 0.2，静摩擦系数 0.25，g 取 10 m/s²，求下滑加速度。',
          params: { m: 2, theta: 30, muK: 0.2, muS: 0.25, g: 10 },
        },
        {
          text: '质量 3 kg 的木块放在倾角 20° 的粗糙斜面上，静摩擦系数 0.45，动摩擦系数 0.35，g 取 10 m/s²，判断木块是否下滑并求摩擦力。',
          params: { m: 3, theta: 20, muK: 0.35, muS: 0.45, g: 10 },
        },
        {
          text: '质量 1.5 kg 的物块沿 37° 光滑斜面从静止开始下滑，g 取 9.8 m/s²，求 2 s 末的速度和沿斜面的位移。',
          params: { m: 1.5, theta: 37, muK: 0, muS: 0, g: 9.8 },
        },
      ],
      paramDefs: [
        { key: 'm', label: '质量 m (kg)', min: 0.5, max: 10, step: 0.5, default: 2 },
        { key: 'theta', label: '倾角 θ (°)', min: 5, max: 60, step: 1, default: 30 },
        { key: 'muK', label: '动摩擦系数 μk', min: 0, max: 0.8, step: 0.01, default: 0.2 },
        { key: 'muS', label: '静摩擦系数 μs', min: 0, max: 0.9, step: 0.01, default: 0.25 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        const out = {
          m: clamp(Number(p.m ?? p.M) || 2, 0.1, 500),
          theta: clamp(Number(p.theta ?? p.alpha) || 30, 5, 75),
          muK: clamp(Number(p.muK ?? p.mu ?? 0.2), 0, 1.2),
          muS: clamp(Number(p.muS ?? p.mu ?? 0.25), 0, 1.5),
          g: clamp(Number(p.g) || 10, 1, 20),
        };
        if (out.muS < out.muK) out.muS = out.muK;
        return out;
      },
      compute(p, t) {
        const rad = p.theta * DEG2RAD;
        const G = p.m * p.g;
        const Gx = G * Math.sin(rad);
        const Gy = G * Math.cos(rad);
        const N = Gy;
        const fMaxStatic = p.muS * N;
        const willSlide = Gx > fMaxStatic + 1e-6;
        const f = willSlide ? p.muK * N : Gx;
        const Fnet = willSlide ? Math.max(0, Gx - f) : 0;
        const a = Fnet / p.m;
        const v = a * t;
        const x = 0.5 * a * t * t;
        return { G, Gx, Gy, N, f, fMaxStatic, Fnet, a, v, x, willSlide, rad };
      },
      getKpis(state) {
        return [
          { label: '沿面位移 x', value: state.x.toFixed(2), unit: 'm' },
          { label: '瞬时速度 v', value: state.v.toFixed(2), unit: 'm/s' },
          { label: '加速度 a', value: state.a.toFixed(3), unit: 'm/s²' },
          { label: '沿面合力 F合', value: state.Fnet.toFixed(2), unit: 'N' },
        ];
      },
      getFormula(p, state) {
        if (!state.willSlide) {
          return {
            main: `静止：mg sinθ (${state.Gx.toFixed(2)} N) ≤ μs·mg cosθ (${state.fMaxStatic.toFixed(2)} N)`,
            sub: `最大静摩擦力足以平衡重力沿斜面向下的分力，滑块保持静止，静摩擦力 f = ${state.f.toFixed(2)} N，加速度 a = 0 m/s²。`,
          };
        }
        return {
          main: `下滑时 a = g(sinθ − μk cosθ) = ${state.a.toFixed(3)} m/s²`,
          sub: `重力分力 Gx = ${state.Gx.toFixed(2)} N，支持力 N = ${state.N.toFixed(2)} N，滑动摩擦力 f = ${state.f.toFixed(2)} N。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 审题与建立坐标系',
            hint: '选研究对象为滑块，沿斜面向下为 x 轴正方向，垂直斜面向上为 y 轴正方向。',
            result: `已知 m = ${p.m} kg，θ = ${p.theta}°，μk = ${p.muK}，μs = ${p.muS}，g = ${p.g} m/s²。`,
          },
          {
            title: '2. 受力分析与正交分解',
            hint: '滑块受重力 G、支持力 N 和沿斜面向上的摩擦力 f，将 G 分解为 Gx = mg sinθ 和 Gy = mg cosθ。',
            result: `G = ${state.G.toFixed(2)} N，Gx = ${state.Gx.toFixed(2)} N，垂直斜面平衡得 N = Gy = ${state.N.toFixed(2)} N。`,
          },
          {
            title: '3. 判别是否发生滑动',
            hint: '先比较重力沿斜面分力 Gx 与最大静摩擦力 fmax = μs·N 的大小，切勿直接套用滑动摩擦公式。',
            result: state.willSlide
              ? `Gx (${state.Gx.toFixed(2)} N) > fmax (${state.fMaxStatic.toFixed(2)} N)，滑块向下滑动，受滑动摩擦力 f = μkN = ${state.f.toFixed(2)} N。`
              : `Gx (${state.Gx.toFixed(2)} N) ≤ fmax (${state.fMaxStatic.toFixed(2)} N)，滑块保持静止，静摩擦力 f = Gx = ${state.f.toFixed(2)} N。`,
          },
          {
            title: '4. 牛顿第二定律求解结果',
            hint: '沿斜面方向列式：Gx − f = ma，代入数值即可求出加速度与任意时刻的速度、位移。',
            result: state.willSlide
              ? `合力 F合 = ${state.Fnet.toFixed(2)} N → 加速度 a = ${state.a.toFixed(3)} m/s²（2 s 末速度 v = ${(state.a * 2).toFixed(2)} m/s）。`
              : `合力 F合 = 0 N → 加速度 a = 0 m/s²，滑块静止不动。`,
          },
        ];
      },
      getSceneMeta(state) {
        return `沿面位移 ${state.x.toFixed(2)} m · ${state.willSlide ? '匀加速下滑' : '静摩擦平衡'}`;
      },
      getFbdMeta(state) {
        return `G=${state.G.toFixed(1)}N · N=${state.N.toFixed(1)}N · f=${state.f.toFixed(1)}N`;
      },
      getDuration(p) {
        const st = this.compute(p, 0);
        if (!st.willSlide || st.a < 1e-4) return 3.0;
        const t = Math.sqrt((2 * 16) / st.a);
        return Math.round(clamp(t, 2.0, 8.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        const steps = 60;
        for (let i = 0; i <= steps; i++) {
          const t = (dur * i) / steps;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.x });
        }
        return {
          pts,
          label: mode === 'v' ? '速度-时间 (v-t) 曲线' : '位移-时间 (x-t) 曲线',
          unit: mode === 'v' ? 'm/s' : 'm',
        };
      },
      drawScene(canvas, p, t, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const padX = 48;
        const padBottom = 42;
        const baseY = h - padBottom;
        const maxRun = w - padX * 2 - 20;
        const maxRise = h - padBottom - 44;

        let run = maxRun;
        let rise = run * Math.tan(state.rad);
        if (rise > maxRise) {
          rise = maxRise;
          run = rise / Math.tan(state.rad);
        }

        const xRight = (w + run) / 2;
        const xLeft = xRight - run;
        const yTop = baseY - rise;
        const slopeLenPx = Math.hypot(run, rise);

        ctx.strokeStyle = '#cbd5d2';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(20, baseY);
        ctx.lineTo(w - 20, baseY);
        ctx.stroke();

        const grad = ctx.createLinearGradient(xLeft, yTop, xRight, baseY);
        grad.addColorStop(0, '#d7ebe5');
        grad.addColorStop(1, '#eaf4f1');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(xLeft, baseY);
        ctx.lineTo(xLeft, yTop);
        ctx.lineTo(xRight, baseY);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(xLeft, yTop);
        ctx.lineTo(xRight, baseY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(15, 61, 53, 0.25)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(xLeft, yTop);
        ctx.lineTo(xLeft, baseY);
        ctx.lineTo(xRight, baseY);
        ctx.stroke();

        ctx.save();
        ctx.strokeStyle = '#0f6252';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(xRight, baseY, 34, Math.PI, Math.PI + state.rad, false);
        ctx.stroke();
        ctx.fillStyle = '#0f6252';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(`θ = ${p.theta}°`, xRight - 72, baseY - 10);
        ctx.restore();

        const dur = this.getDuration(p);
        const maxDist = Math.max(12, 0.5 * state.a * dur * dur * 1.08);
        const startOffsetPx = 32;
        const usablePx = Math.max(40, slopeLenPx - 76);
        const progressPx = state.willSlide ? Math.min(usablePx, (state.x / maxDist) * usablePx) : 0;
        const distAlong = startOffsetPx + progressPx;

        const ux = Math.cos(state.rad);
        const uy = Math.sin(state.rad);
        const nx = Math.sin(state.rad);
        const ny = -Math.cos(state.rad);

        const bw = 42;
        const bh = 26;
        const contactX = xLeft + ux * distAlong;
        const contactY = yTop + uy * distAlong;
        const cx = contactX + nx * (bh / 2);
        const cy = contactY + ny * (bh / 2);

        if (progressPx > 2) {
          ctx.save();
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(xLeft + ux * startOffsetPx, yTop + uy * startOffsetPx);
          ctx.lineTo(contactX, contactY);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(state.rad);
        ctx.fillStyle = '#0f6252';
        ctx.shadowColor = 'rgba(15, 98, 82, 0.25)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 5);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${p.m}kg`, 0, 0);
        ctx.restore();

        if (state.v > 0.05) {
          const vLen = clamp(state.v * 6, 18, 72);
          drawArrow(ctx, cx, cy, cx + ux * vLen, cy + uy * vLen, '#2563eb', 2.4);
          drawVectorLabel(ctx, `v=${state.v.toFixed(1)}m/s`, cx + ux * (vLen + 8), cy + uy * (vLen + 8) - 10, '#2563eb');
        }
      },
      drawFbd(canvas, p, state, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2;
        const cy = h / 2 + 4;
        const scale = Math.min(w, h) * 0.34 / Math.max(state.G, 1);

        ctx.save();
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.16)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        const ux = Math.cos(state.rad);
        const uy = Math.sin(state.rad);
        const nx = Math.sin(state.rad);
        const ny = -Math.cos(state.rad);
        ctx.beginPath();
        ctx.moveTo(cx - ux * 105, cy - uy * 105);
        ctx.lineTo(cx + ux * 105, cy + uy * 105);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - nx * 85, cy - ny * 85);
        ctx.lineTo(cx + nx * 85, cy + ny * 85);
        ctx.stroke();
        ctx.restore();

        if (showDecompose) {
          const gxLen = state.Gx * scale;
          const gyLen = state.Gy * scale;
          drawArrow(ctx, cx, cy, cx + ux * gxLen, cy + uy * gxLen, 'rgba(220, 38, 38, 0.55)', 1.8, true);
          drawArrow(ctx, cx, cy, cx - nx * gyLen, cy - ny * gyLen, 'rgba(220, 38, 38, 0.55)', 1.8, true);
          drawVectorLabel(ctx, 'Gx', cx + ux * (gxLen + 10), cy + uy * (gxLen + 10), 'rgba(220, 38, 38, 0.78)');
          drawVectorLabel(ctx, 'Gy', cx - nx * (gyLen + 12), cy - ny * (gyLen + 12), 'rgba(220, 38, 38, 0.78)', 'right');
        }

        const gLen = state.G * scale;
        drawArrow(ctx, cx, cy, cx, cy + gLen, '#dc2626', 2.8);
        drawVectorLabel(ctx, `G (${state.G.toFixed(1)}N)`, cx + 8, cy + gLen + 6, '#dc2626');

        const nLen = state.N * scale;
        drawArrow(ctx, cx, cy, cx + nx * nLen, cy + ny * nLen, '#2563eb', 2.8);
        drawVectorLabel(ctx, `N (${state.N.toFixed(1)}N)`, cx + nx * nLen + 8, cy + ny * nLen - 4, '#2563eb');

        if (state.f > 0.01) {
          const fLen = Math.max(20, state.f * scale);
          drawArrow(ctx, cx, cy, cx - ux * fLen, cy - uy * fLen, '#059669', 2.8);
          drawVectorLabel(ctx, `f (${state.f.toFixed(1)}N)`, cx - ux * fLen - 8, cy - uy * fLen - 8, '#059669', 'right');
        }

        ctx.fillStyle = '#132520';
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    pull: {
      id: 'pull',
      title: '水平面斜拉滑块',
      duration: 3.0,
      hasDecompose: true,
      paramsTip: '斜向上拉力会减小地面支持力 N = mg − F sinα，从而同步减小摩擦力 f = μN',
      samples: [
        {
          text: '质量 4 kg 的木箱放在粗糙水平地面上，用大小 20 N、与水平方向成 37° 斜向上的拉力拉动它，动摩擦系数 0.25，g 取 10 m/s²，求木箱的加速度。',
          params: { m: 4, F: 20, alpha: 37, mu: 0.25, g: 10 },
        },
        {
          text: '质量 2 kg 的物块在水平地面上受 12 N 水平拉力作用，动摩擦系数 0.3，g 取 10 m/s²，求 3 s 末的速度和位移。',
          params: { m: 2, F: 12, alpha: 0, mu: 0.3, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'm', label: '质量 m (kg)', min: 0.5, max: 12, step: 0.5, default: 4 },
        { key: 'F', label: '拉力 F (N)', min: 0, max: 60, step: 1, default: 20 },
        { key: 'alpha', label: '拉力仰角 α (°)', min: 0, max: 60, step: 1, default: 37 },
        { key: 'mu', label: '动摩擦系数 μ', min: 0, max: 0.8, step: 0.02, default: 0.25 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          m: clamp(Number(p.m ?? p.M) || 4, 0.1, 500),
          F: clamp(Number(p.F ?? 20), 0, 5000),
          alpha: clamp(Number(p.alpha ?? p.theta ?? 37), 0, 75),
          mu: clamp(Number(p.mu ?? p.muK ?? 0.25), 0, 1.2),
          g: clamp(Number(p.g) || 10, 1, 20),
        };
      },
      compute(p, t) {
        const rad = p.alpha * DEG2RAD;
        const G = p.m * p.g;
        const Fx = p.F * Math.cos(rad);
        const Fy = p.F * Math.sin(rad);
        const N = Math.max(0, G - Fy);
        const fMax = p.mu * N;
        const willMove = Fx > fMax + 1e-6;
        const f = willMove ? fMax : Fx;
        const Fnet = willMove ? Fx - f : 0;
        const a = Fnet / p.m;
        const v = a * t;
        const x = 0.5 * a * t * t;
        return { G, Fx, Fy, N, f, fMax, Fnet, a, v, x, willMove, rad };
      },
      getKpis(state) {
        return [
          { label: '水平位移 x', value: state.x.toFixed(2), unit: 'm' },
          { label: '瞬时速度 v', value: state.v.toFixed(2), unit: 'm/s' },
          { label: '加速度 a', value: state.a.toFixed(3), unit: 'm/s²' },
          { label: '支持力 N', value: state.N.toFixed(2), unit: 'N' },
        ];
      },
      getFormula(p, state) {
        if (!state.willMove) {
          return {
            main: `拉不动：F cosα (${state.Fx.toFixed(2)} N) ≤ μ(mg − F sinα) (${state.fMax.toFixed(2)} N)`,
            sub: `支持力 N = ${state.N.toFixed(2)} N，静摩擦力 f = ${state.f.toFixed(2)} N，加速度 a = 0 m/s²。`,
          };
        }
        return {
          main: `a = [F cosα − μ(mg − F sinα)] / m = ${state.a.toFixed(3)} m/s²`,
          sub: `水平分力 Fx = ${state.Fx.toFixed(2)} N，竖直分力 Fy = ${state.Fy.toFixed(2)} N，支持力 N = ${state.N.toFixed(2)} N，摩擦力 f = ${state.f.toFixed(2)} N。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 将斜向拉力 F 正交分解',
            hint: '水平分力 Fx = F cosα 负责拉动物体前进，竖直分力 Fy = F sinα 会分担一部分重力。',
            result: `Fx = ${state.Fx.toFixed(2)} N，Fy = ${state.Fy.toFixed(2)} N。`,
          },
          {
            title: '2. 求地面支持力 N（高频易错点！）',
            hint: '竖直方向平衡：N + Fy = mg，千万不要直接写成 N = mg！',
            result: `N = mg − Fy = ${state.G.toFixed(2)} − ${state.Fy.toFixed(2)} = ${state.N.toFixed(2)} N。`,
          },
          {
            title: '3. 求摩擦力并判断是否拉动',
            hint: '最大摩擦力 fmax = μN，与水平拉力 Fx 比较大小。',
            result: state.willMove
              ? `Fx (${state.Fx.toFixed(2)} N) > f (${state.f.toFixed(2)} N)，木箱向右加速运动。`
              : `Fx (${state.Fx.toFixed(2)} N) ≤ fmax (${state.fMax.toFixed(2)} N)，木箱保持静止。`,
          },
          {
            title: '4. 水平方向列牛顿第二定律',
            hint: 'Fx − f = ma，代入质量 m 得出加速度。',
            result: `F合 = ${state.Fnet.toFixed(2)} N → a = ${state.a.toFixed(3)} m/s²。`,
          },
        ];
      },
      getSceneMeta(state) {
        return `位移 ${state.x.toFixed(2)} m · ${state.willMove ? '向右加速' : '静摩擦平衡'}`;
      },
      getFbdMeta(state) {
        return `F=${(state.Fx / Math.max(Math.cos(state.rad), 0.01)).toFixed(0)}N · N=${state.N.toFixed(1)}N · f=${state.f.toFixed(1)}N`;
      },
      getDuration(p) {
        const st = this.compute(p, 0);
        if (!st.willMove || st.a < 1e-4) return 3.0;
        const t = Math.sqrt((2 * 16) / st.a);
        return Math.round(clamp(t, 2.0, 8.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        const steps = 60;
        for (let i = 0; i <= steps; i++) {
          const t = (dur * i) / steps;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.x });
        }
        return {
          pts,
          label: mode === 'v' ? '速度-时间 (v-t) 曲线' : '位移-时间 (x-t) 曲线',
          unit: mode === 'v' ? 'm/s' : 'm',
        };
      },
      drawScene(canvas, p, t, state, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const floorY = h - 52;
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(24, floorY);
        ctx.lineTo(w - 24, floorY);
        ctx.stroke();

        // 地面斜纹
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.2)';
        ctx.lineWidth = 1.2;
        for (let gx = 32; gx < w - 28; gx += 18) {
          ctx.beginPath();
          ctx.moveTo(gx, floorY);
          ctx.lineTo(gx - 8, floorY + 10);
          ctx.stroke();
        }

        const dur = this.getDuration(p);
        const maxDist = Math.max(10, 0.5 * state.a * dur * dur * 1.1);
        const startX = 76;
        const usableW = w - 190;
        const bx = startX + (state.willMove ? Math.min(usableW, (state.x / maxDist) * usableW) : 0);
        const bw = 54;
        const bh = 38;
        const by = floorY - bh;

        // 位移高亮条
        if (bx > startX + 2) {
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(startX, floorY);
          ctx.lineTo(bx, floorY);
          ctx.stroke();
        }

        // 木箱
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.roundRect(bx - bw / 2, by, bw, bh, 6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${p.m}kg`, bx, by + bh / 2);

        // 拉力矢量
        const anchorX = bx + bw / 2;
        const anchorY = by + bh * 0.4;
        const fLen = clamp(p.F * 2.4, 24, 90);
        const fxEnd = anchorX + Math.cos(state.rad) * fLen;
        const fyEnd = anchorY - Math.sin(state.rad) * fLen;
        if (showDecompose && p.alpha > 0) {
          drawArrow(ctx, anchorX, anchorY, fxEnd, anchorY, 'rgba(217, 119, 6, 0.55)', 1.6, true);
          drawArrow(ctx, anchorX, anchorY, anchorX, fyEnd, 'rgba(217, 119, 6, 0.55)', 1.6, true);
        }
        drawArrow(ctx, anchorX, anchorY, fxEnd, fyEnd, '#d97706', 2.8);
        drawVectorLabel(ctx, `F=${p.F}N (${p.alpha}°)`, fxEnd + 6, fyEnd - 4, '#d97706');
      },
      drawFbd(canvas, p, state, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2;
        const cy = h / 2 + 8;
        const maxF = Math.max(state.G, p.F, 10);
        const scale = Math.min(w, h) * 0.34 / maxF;

        const gLen = state.G * scale;
        drawArrow(ctx, cx, cy, cx, cy + gLen, '#dc2626', 2.8);
        drawVectorLabel(ctx, `G (${state.G.toFixed(1)}N)`, cx + 8, cy + gLen + 4, '#dc2626');

        if (state.N > 0.1) {
          const nLen = state.N * scale;
          drawArrow(ctx, cx, cy, cx, cy - nLen, '#2563eb', 2.8);
          drawVectorLabel(ctx, `N (${state.N.toFixed(1)}N)`, cx - 8, cy - nLen - 4, '#2563eb', 'right');
        }

        if (state.f > 0.1) {
          const fLen = Math.max(18, state.f * scale);
          drawArrow(ctx, cx, cy, cx - fLen, cy, '#059669', 2.8);
          drawVectorLabel(ctx, `f (${state.f.toFixed(1)}N)`, cx - fLen - 6, cy + 14, '#059669', 'right');
        }

        if (p.F > 0.1) {
          const Fpx = p.F * scale;
          const fx = cx + Math.cos(state.rad) * Fpx;
          const fy = cy - Math.sin(state.rad) * Fpx;
          if (showDecompose && p.alpha > 0) {
            drawArrow(ctx, cx, cy, fx, cy, 'rgba(217, 119, 6, 0.55)', 1.7, true);
            drawArrow(ctx, cx, cy, cx, fy, 'rgba(217, 119, 6, 0.55)', 1.7, true);
            drawVectorLabel(ctx, 'Fx', fx + 4, cy + 12, 'rgba(217, 119, 6, 0.85)');
            drawVectorLabel(ctx, 'Fy', cx + 6, fy - 4, 'rgba(217, 119, 6, 0.85)');
          }
          drawArrow(ctx, cx, cy, fx, fy, '#d97706', 2.8);
          drawVectorLabel(ctx, `F`, fx + 6, fy - 6, '#d97706');
        }

        ctx.fillStyle = '#132520';
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    projectile: {
      id: 'projectile',
      title: '平抛运动实验',
      duration: 2.5,
      hasDecompose: true,
      paramsTip: '水平方向匀速直线运动，竖直方向自由落体运动；可开启速度分解观察 vx、vy',
      samples: [
        {
          text: '一小球从高 20 m 的平台以 12 m/s 的初速度水平抛出，不计空气阻力，g 取 10 m/s²，求落地时间与水平射程。',
          params: { v0: 12, h0: 20, m: 1, g: 10 },
        },
        {
          text: '从 45 m 高塔顶以 15 m/s 水平抛出一物体，g 取 10 m/s²，求 2 s 末的速度大小和方向。',
          params: { v0: 15, h0: 45, m: 2, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'v0', label: '水平初速度 v0', min: 2, max: 30, step: 1, default: 12 },
        { key: 'h0', label: '抛出高度 h (m)', min: 5, max: 50, step: 1, default: 20 },
        { key: 'm', label: '质量 m (kg)', min: 0.5, max: 10, step: 0.5, default: 1 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          v0: clamp(Number(p.v0) || 12, 1, 200),
          h0: clamp(Number(p.h0 ?? p.h) || 20, 1, 500),
          m: clamp(Number(p.m ?? p.M) || 1, 0.1, 500),
          g: clamp(Number(p.g) || 10, 1, 20),
        };
      },
      compute(p, t) {
        const tLand = Math.sqrt((2 * p.h0) / p.g);
        const effT = Math.min(t, tLand);
        const x = p.v0 * effT;
        const yDrop = 0.5 * p.g * effT * effT;
        const y = Math.max(0, p.h0 - yDrop);
        const vx = p.v0;
        const vy = p.g * effT;
        const v = Math.hypot(vx, vy);
        const G = p.m * p.g;
        const landed = t >= tLand - 1e-4;
        return { x, y, yDrop, vx, vy, v, a: p.g, G, tLand, range: p.v0 * tLand, landed, effT };
      },
      getKpis(state) {
        return [
          { label: '水平位移 x', value: state.x.toFixed(2), unit: 'm' },
          { label: '当前高度 y', value: state.y.toFixed(2), unit: 'm' },
          { label: '合速度 v', value: state.v.toFixed(2), unit: 'm/s' },
          { label: '落地时间 t落', value: state.tLand.toFixed(2), unit: 's' },
        ];
      },
      getFormula(p, state) {
        return {
          main: `x = v₀t，y = h − ½gt² ｜ 水平射程 R = ${state.range.toFixed(2)} m`,
          sub: `落地时间 t = √(2h/g) = ${state.tLand.toFixed(2)} s，当前速度分量 vx = ${state.vx.toFixed(1)} m/s，vy = ${state.vy.toFixed(1)} m/s。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 运动分解（化曲为直）',
            hint: '平抛运动可分解为：水平方向匀速直线运动 + 竖直方向自由落体运动，且两方向等时。',
            result: `vx = v₀ = ${p.v0} m/s（恒定），竖直加速度 ay = g = ${p.g} m/s²。`,
          },
          {
            title: '2. 由竖直高度求落地时间',
            hint: '落地时间仅由高度 h 和 g 决定，与初速度 v₀ 和质量 m 无关：h = ½gt²。',
            result: `t落 = √(2h/g) = √(${2 * p.h0}/${p.g}) = ${state.tLand.toFixed(2)} s。`,
          },
          {
            title: '3. 计算水平射程与落地合速度',
            hint: '水平射程 R = v₀·t落；合速度满足 v = √(vx² + vy²)。',
            result: `水平射程 R = ${state.range.toFixed(2)} m；落地竖直分速度 vy = ${(p.g * state.tLand).toFixed(2)} m/s。`,
          },
        ];
      },
      getSceneMeta(state) {
        return `射程 ${state.range.toFixed(1)} m · ${state.landed ? '已落地' : '空中抛体'}`;
      },
      getFbdMeta(state) {
        return `仅受重力 G=${state.G.toFixed(1)}N`;
      },
      getDuration(p) {
        const tLand = Math.sqrt((2 * p.h0) / p.g);
        return Math.round(clamp(tLand + 0.25, 1.2, 15.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        const steps = 60;
        for (let i = 0; i <= steps; i++) {
          const t = (dur * i) / steps;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.x });
        }
        return {
          pts,
          label: mode === 'v' ? '合速度-时间 (v-t) 曲线' : '水平位移-时间 (x-t) 曲线',
          unit: mode === 'v' ? 'm/s' : 'm',
        };
      },
      drawScene(canvas, p, t, state, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const padL = 56;
        const padR = 32;
        const padT = 28;
        const padB = 34;
        const groundY = h - padB;
        const maxX = Math.max(state.range * 1.12, 20);
        const maxY = Math.max(p.h0 * 1.15, 10);

        const toX = (mx) => padL + (mx / maxX) * (w - padL - padR);
        const toY = (my) => groundY - (my / maxY) * (groundY - padT);

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(20, groundY);
        ctx.lineTo(w - 16, groundY);
        ctx.stroke();

        const platY = toY(p.h0);
        ctx.fillStyle = '#d7ebe5';
        ctx.fillRect(20, platY, padL - 20, groundY - platY);
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(20, platY);
        ctx.lineTo(padL, platY);
        ctx.lineTo(padL, groundY);
        ctx.stroke();

        ctx.save();
        ctx.strokeStyle = 'rgba(15, 98, 82, 0.28)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i <= 50; i++) {
          const tt = (state.tLand * i) / 50;
          const px = toX(p.v0 * tt);
          const py = toY(Math.max(0, p.h0 - 0.5 * p.g * tt * tt));
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = '#0f6252';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const tt = (state.effT * i) / 40;
          const px = toX(p.v0 * tt);
          const py = toY(Math.max(0, p.h0 - 0.5 * p.g * tt * tt));
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        const bx = toX(state.x);
        const by = toY(state.y);
        if (showDecompose && !state.landed) {
          const vScale = 2.4;
          drawArrow(ctx, bx, by, bx + state.vx * vScale, by, 'rgba(37, 99, 235, 0.65)', 1.8, true);
          drawArrow(ctx, bx, by, bx, by + state.vy * vScale, 'rgba(217, 119, 6, 0.75)', 1.8, true);
          drawArrow(ctx, bx, by, bx + state.vx * vScale, by + state.vy * vScale, '#2563eb', 2.4);
        }
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(bx, by, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        const rx = toX(state.range);
        ctx.fillStyle = '#0f6252';
        ctx.font = '700 11.5px sans-serif';
        ctx.fillText(`R = ${state.range.toFixed(1)} m`, Math.min(w - 86, rx - 24), groundY + 18);
      },
      drawFbd(canvas, p, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2;
        const cy = h / 2 - 14;
        drawArrow(ctx, cx, cy, cx, cy + 88, '#dc2626', 3);
        drawVectorLabel(ctx, `G = mg = ${state.G.toFixed(1)} N`, cx + 10, cy + 72, '#dc2626');
        drawVectorLabel(ctx, `a = g = ${p.g.toFixed(1)} m/s²`, cx, cy - 36, '#4e635d', 'center');
        ctx.fillStyle = '#132520';
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    spring: {
      id: 'spring',
      title: '水平弹簧振子',
      duration: 4.0,
      hasDecompose: false,
      paramsTip: '恢复力 F = −kx，周期 T = 2π√(m/k)，观察位移、速度与加速度的相位关系',
      samples: [
        {
          text: '质量 1 kg 的滑块与劲度系数 k = 25 N/m 的轻弹簧相连，在光滑水平面上拉开 0.4 m 后静止释放，求振动周期与最大加速度。',
          params: { m: 1, k: 25, A: 0.4, g: 10 },
        },
        {
          text: '质量 2 kg 的振子连接劲度系数 50 N/m 的弹簧，振幅 0.3 m，求平衡位置处的最大速度。',
          params: { m: 2, k: 50, A: 0.3, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'm', label: '质量 m (kg)', min: 0.5, max: 8, step: 0.5, default: 1 },
        { key: 'k', label: '劲度系数 k', min: 5, max: 100, step: 5, default: 25 },
        { key: 'A', label: '振幅 A (m)', min: 0.1, max: 0.8, step: 0.05, default: 0.4 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          m: clamp(Number(p.m ?? p.M) || 1, 0.1, 200),
          k: clamp(Number(p.k) || 25, 2, 5000),
          A: clamp(Number(p.A ?? p.x0) || 0.4, 0.05, 10),
          g: clamp(Number(p.g) || 10, 1, 20),
        };
      },
      compute(p, t) {
        const omega = Math.sqrt(p.k / p.m);
        const T = (2 * Math.PI) / omega;
        const x = p.A * Math.cos(omega * t);
        const v = -p.A * omega * Math.sin(omega * t);
        const F = -p.k * x;
        const a = F / p.m;
        const G = p.m * p.g;
        return { omega, T, x, v, a, F, G, N: G, vMax: p.A * omega, aMax: p.A * omega * omega };
      },
      getKpis(state) {
        return [
          { label: '位移 x', value: state.x.toFixed(3), unit: 'm' },
          { label: '速度 v', value: state.v.toFixed(2), unit: 'm/s' },
          { label: '恢复力 F弹', value: state.F.toFixed(2), unit: 'N' },
          { label: '周期 T', value: state.T.toFixed(2), unit: 's' },
        ];
      },
      getFormula(p, state) {
        return {
          main: `T = 2π√(m/k) = ${state.T.toFixed(2)} s ｜ F = −kx`,
          sub: `角频率 ω = ${state.omega.toFixed(2)} rad/s，最大速度 vmax = ${state.vMax.toFixed(2)} m/s，最大加速度 amax = ${state.aMax.toFixed(2)} m/s²。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 受力与恢复力特点',
            hint: '竖直方向重力与支持力平衡，水平方向仅受弹簧弹力 F = −kx，始终指向平衡位置 O。',
            result: `最大恢复力 Fmax = kA = ${(p.k * p.A).toFixed(2)} N。`,
          },
          {
            title: '2. 计算固有周期与角频率',
            hint: '弹簧振子周期只与质量 m 和劲度系数 k 有关，与振幅 A 无关。',
            result: `ω = √(k/m) = ${state.omega.toFixed(2)} rad/s，周期 T = 2π/ω = ${state.T.toFixed(2)} s。`,
          },
          {
            title: '3. 极值位置分析',
            hint: '最大位移处速度为 0、加速度最大；平衡位置处加速度为 0、速度最大。',
            result: `vmax = ωA = ${state.vMax.toFixed(2)} m/s，amax = ω²A = ${state.aMax.toFixed(2)} m/s²。`,
          },
        ];
      },
      getSceneMeta(state) {
        return `周期 T = ${state.T.toFixed(2)} s · 平衡位置 O`;
      },
      getFbdMeta(state) {
        return `F弹=${state.F.toFixed(1)}N · G=N=${state.G.toFixed(1)}N`;
      },
      getDuration(p) {
        const T = (2 * Math.PI) / Math.sqrt(p.k / p.m);
        return Math.round(clamp(T * 2.5, 2.0, 16.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        const steps = 80;
        for (let i = 0; i <= steps; i++) {
          const t = (dur * i) / steps;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.x });
        }
        return {
          pts,
          label: mode === 'v' ? '速度-时间 (v-t) 简谐曲线' : '位移-时间 (x-t) 简谐曲线',
          unit: mode === 'v' ? 'm/s' : 'm',
        };
      },
      drawScene(canvas, p, t, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const wallX = 48;
        const floorY = h * 0.68;
        const eqX = w * 0.56;
        const pxPerM = Math.min(180, (w * 0.34) / Math.max(p.A, 0.2));
        const bx = eqX + state.x * pxPerM;
        const bw = 46;
        const bh = 38;
        const blockLeft = bx - bw / 2;

        ctx.fillStyle = '#dce7e3';
        ctx.fillRect(24, floorY - 96, wallX - 24, 96);
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(wallX, floorY - 96);
        ctx.lineTo(wallX, floorY);
        ctx.lineTo(w - 24, floorY);
        ctx.stroke();

        ctx.save();
        ctx.strokeStyle = 'rgba(15, 98, 82, 0.35)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(eqX, floorY - 88);
        ctx.lineTo(eqX, floorY + 24);
        ctx.stroke();
        ctx.fillStyle = '#0f6252';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('O (x=0)', eqX, floorY + 38);
        ctx.restore();

        const coils = 11;
        const springY = floorY - bh / 2;
        const startX = wallX + 10;
        const endX = blockLeft - 10;
        const stepX = (endX - startX) / coils;
        ctx.strokeStyle = '#0f6252';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(wallX, springY);
        ctx.lineTo(startX, springY);
        for (let i = 0; i < coils; i++) {
          const x1 = startX + i * stepX + stepX * 0.25;
          const x2 = startX + i * stepX + stepX * 0.75;
          const x3 = startX + (i + 1) * stepX;
          ctx.lineTo(x1, springY - 12);
          ctx.lineTo(x2, springY + 12);
          ctx.lineTo(x3, springY);
        }
        ctx.lineTo(blockLeft, springY);
        ctx.stroke();

        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.roundRect(blockLeft, floorY - bh, bw, bh, 6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${p.m}kg`, bx, springY);

        if (Math.abs(state.F) > 0.2) {
          const fLen = clamp(Math.abs(state.F) * 2.5, 18, 68) * Math.sign(state.F);
          drawArrow(ctx, bx, floorY - bh - 14, bx + fLen, floorY - bh - 14, '#059669', 2.4);
          drawVectorLabel(ctx, 'F弹', bx + fLen + (fLen > 0 ? 6 : -6), floorY - bh - 16, '#059669', fLen > 0 ? 'left' : 'right');
        }
      },
      drawFbd(canvas, p, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2;
        const cy = h / 2;
        drawArrow(ctx, cx, cy, cx, cy + 72, '#dc2626', 2.6);
        drawVectorLabel(ctx, `G (${state.G.toFixed(1)}N)`, cx + 8, cy + 68, '#dc2626');
        drawArrow(ctx, cx, cy, cx, cy - 72, '#2563eb', 2.6);
        drawVectorLabel(ctx, `N (${state.N.toFixed(1)}N)`, cx + 8, cy - 68, '#2563eb');
        if (Math.abs(state.F) > 0.1) {
          const fLen = clamp(Math.abs(state.F) * 3.5, 22, 85) * Math.sign(state.F);
          drawArrow(ctx, cx, cy, cx + fLen, cy, '#059669', 2.8);
          drawVectorLabel(ctx, `F弹`, cx + fLen + (fLen > 0 ? 8 : -8), cy - 12, '#059669', fLen > 0 ? 'left' : 'right');
        }
        ctx.fillStyle = '#132520';
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    pulley: {
      id: 'pulley',
      title: '定滑轮连接体（阿特伍德机）',
      duration: 2.5,
      hasDecompose: false,
      paramsTip: '经典整体法与隔离法模型：拖动 m1、m2 观察谁加速下降以及绳中张力 T 的变化',
      samples: [
        {
          text: '轻绳跨过光滑定滑轮，两端分别悬挂质量 3 kg 和 2 kg 的物体，从静止释放，g 取 10 m/s²，求加速度和绳子张力。',
          params: { m1: 3, m2: 2, g: 10 },
        },
        {
          text: '定滑轮两侧挂着 4 kg 和 1 kg 的重物，忽略滑轮质量与摩擦，g 取 10 m/s²，求 1.5 s 末重物的速度。',
          params: { m1: 4, m2: 1, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'm1', label: '左侧质量 m1 (kg)', min: 0.5, max: 10, step: 0.5, default: 3 },
        { key: 'm2', label: '右侧质量 m2 (kg)', min: 0.5, max: 10, step: 0.5, default: 2 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          m1: clamp(Number(p.m1 ?? p.mA ?? p.m) || 3, 0.1, 500),
          m2: clamp(Number(p.m2 ?? p.mB ?? p.M) || 2, 0.1, 500),
          g: clamp(Number(p.g) || 10, 1, 20),
        };
      },
      compute(p, t) {
        const G1 = p.m1 * p.g;
        const G2 = p.m2 * p.g;
        const a = ((p.m1 - p.m2) * p.g) / (p.m1 + p.m2); // 正值表示左侧 m1 向下
        const T = (2 * p.m1 * p.m2 * p.g) / (p.m1 + p.m2);
        const v = Math.abs(a) * t;
        const x = 0.5 * a * t * t;
        return { G1, G2, a, absA: Math.abs(a), T, v, x };
      },
      getKpis(state) {
        return [
          { label: '加速度 |a|', value: state.absA.toFixed(3), unit: 'm/s²' },
          { label: '绳中张力 T', value: state.T.toFixed(2), unit: 'N' },
          { label: '瞬时速度 v', value: state.v.toFixed(2), unit: 'm/s' },
          { label: '移动距离 |x|', value: Math.abs(state.x).toFixed(2), unit: 'm' },
        ];
      },
      getFormula(p, state) {
        return {
          main: `a = (m₁ − m₂)g / (m₁ + m₂) = ${state.absA.toFixed(3)} m/s² ｜ T = 2m₁m₂g / (m₁ + m₂)`,
          sub: `G₁ = ${state.G1.toFixed(1)} N，G₂ = ${state.G2.toFixed(1)} N，绳子张力 T = ${state.T.toFixed(2)} N（介于较轻与较重物体重力之间）。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 整体法求加速度',
            hint: '将 m₁ 和 m₂ 视为连接体整体，绳子张力 T 为内力相互抵消，沿绳方向合力为 |m₁ − m₂|g。',
            result: `a = |m₁ − m₂|g / (m₁ + m₂) = ${state.absA.toFixed(3)} m/s²。`,
          },
          {
            title: '2. 隔离法求绳子张力 T',
            hint: '单独分析较重或较轻物体：较重者失重（T = mg − ma），较轻者超重（T = mg + ma）。',
            result: `代入任一物体均得 T = ${state.T.toFixed(2)} N。`,
          },
          {
            title: '3. 运动学求解速度与位移',
            hint: '两物体速度大小、位移大小时刻相等，方向相反。',
            result: `2 s 末速度 v = ${(state.absA * 2).toFixed(2)} m/s，单侧位移 x = ${(0.5 * state.absA * 4).toFixed(2)} m。`,
          },
        ];
      },
      getSceneMeta(state) {
        return state.a > 0.01 ? '左侧 m1 加速下降' : state.a < -0.01 ? '右侧 m2 加速下降' : '两侧质量相等 · 平衡';
      },
      getFbdMeta(state) {
        return `T=${state.T.toFixed(1)}N · G1=${state.G1.toFixed(1)}N · G2=${state.G2.toFixed(1)}N`;
      },
      getDuration(p) {
        const st = this.compute(p, 0);
        if (st.absA < 1e-4) return 2.5;
        const t = Math.sqrt((2 * 8) / st.absA);
        return Math.round(clamp(t, 1.8, 8.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        for (let i = 0; i <= 60; i++) {
          const t = (dur * i) / 60;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : Math.abs(st.x) });
        }
        return { pts, label: mode === 'v' ? '速率-时间 (v-t) 曲线' : '位移-时间 (|x|-t) 曲线', unit: mode === 'v' ? 'm/s' : 'm' };
      },
      drawScene(canvas, p, t, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2;
        const py = 54;
        const r = 24;
        const maxShift = 66;
        const dur = this.getDuration(p);
        const maxDisp = Math.max(4, 0.5 * state.absA * dur * dur);
        const shiftPx = clamp((state.x / maxDisp) * maxShift, -maxShift, maxShift);

        // 顶部支架
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - 56, 18);
        ctx.lineTo(cx + 56, 18);
        ctx.moveTo(cx, 18);
        ctx.lineTo(cx, py);
        ctx.stroke();

        // 绳子
        const y1 = 148 + shiftPx;
        const y2 = 148 - shiftPx;
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx - r, y1);
        ctx.lineTo(cx - r, py);
        ctx.arc(cx, py, r, Math.PI, 0, false);
        ctx.lineTo(cx + r, y2);
        ctx.stroke();

        // 滑轮
        ctx.fillStyle = '#e2f1ec';
        ctx.strokeStyle = '#0f6252';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cx, py, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(cx, py, 4, 0, Math.PI * 2);
        ctx.fill();

        // 两个物块
        const drawWeight = (wx, wy, label, color) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.roundRect(wx - 22, wy, 44, 34, 6);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, wx, wy + 17);
        };
        drawWeight(cx - r, y1, `${p.m1}kg`, '#0f6252');
        drawWeight(cx + r, y2, `${p.m2}kg`, '#2563eb');
      },
      drawFbd(canvas, p, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const y = h / 2;
        const scale = 68 / Math.max(state.G1, state.G2, state.T, 1);
        const drawSide = (cx, label, G) => {
          drawArrow(ctx, cx, y, cx, y - state.T * scale, '#059669', 2.6);
          drawVectorLabel(ctx, `T(${state.T.toFixed(1)})`, cx, y - state.T * scale - 10, '#059669', 'center');
          drawArrow(ctx, cx, y, cx, y + G * scale, '#dc2626', 2.6);
          drawVectorLabel(ctx, `${label}(${G.toFixed(1)})`, cx, y + G * scale + 12, '#dc2626', 'center');
          ctx.fillStyle = '#132520';
          ctx.beginPath();
          ctx.arc(cx, y, 5, 0, Math.PI * 2);
          ctx.fill();
        };
        drawSide(w * 0.3, 'G1', state.G1);
        drawSide(w * 0.7, 'G2', state.G2);
      },
    },

    circular: {
      id: 'circular',
      title: '圆锥摆（圆周运动与向心力）',
      duration: 4.0,
      hasDecompose: true,
      paramsTip: '重力与绳拉力的合力提供水平向心力：F向 = mg tanθ，周期 T = 2π√(L cosθ / g)',
      samples: [
        {
          text: '长 1.2 m 的轻绳悬挂质量 0.5 kg 的小球做圆锥摆运动，绳与竖直方向夹角 37°，g 取 10 m/s²，求线速度、角速度和绳子拉力。',
          params: { m: 0.5, L: 1.2, theta: 37, g: 10 },
        },
        {
          text: '摆长 2.0 m 的圆锥摆偏角为 30°，质量 1 kg，g 取 10 m/s²，求小球匀速圆周运动的周期和向心力。',
          params: { m: 1, L: 2.0, theta: 30, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'm', label: '质量 m (kg)', min: 0.2, max: 5, step: 0.2, default: 0.5 },
        { key: 'L', label: '摆长 L (m)', min: 0.5, max: 3, step: 0.1, default: 1.2 },
        { key: 'theta', label: '偏角 θ (°)', min: 10, max: 65, step: 1, default: 37 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          m: clamp(Number(p.m ?? p.M) || 0.5, 0.05, 200),
          L: clamp(Number(p.L) || 1.2, 0.2, 50),
          theta: clamp(Number(p.theta) || 37, 5, 75),
          g: clamp(Number(p.g) || 10, 1, 20),
        };
      },
      compute(p, t) {
        const rad = p.theta * DEG2RAD;
        const r = p.L * Math.sin(rad);
        const h = p.L * Math.cos(rad);
        const G = p.m * p.g;
        const T = G / Math.cos(rad);
        const Fc = G * Math.tan(rad);
        const omega = Math.sqrt(p.g / h);
        const v = omega * r;
        const period = (2 * Math.PI) / omega;
        const phi = omega * t;
        return { rad, r, h, G, T, Fc, omega, v, period, phi };
      },
      getKpis(state) {
        return [
          { label: '向心力 F向', value: state.Fc.toFixed(2), unit: 'N' },
          { label: '绳拉力 T', value: state.T.toFixed(2), unit: 'N' },
          { label: '线速度 v', value: state.v.toFixed(2), unit: 'm/s' },
          { label: '周期 T周', value: state.period.toFixed(2), unit: 's' },
        ];
      },
      getFormula(p, state) {
        return {
          main: `F向 = mg tanθ = ${state.Fc.toFixed(2)} N ｜ ω = √(g / L cosθ) = ${state.omega.toFixed(2)} rad/s`,
          sub: `圆周半径 r = L sinθ = ${state.r.toFixed(2)} m，线速度 v = ${state.v.toFixed(2)} m/s，绳拉力 T = mg/cosθ = ${state.T.toFixed(2)} N。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 明确受力（切勿多画“向心力”）',
            hint: '小球只受重力 G 和绳子拉力 T 两个实际力，向心力是它们的水平合力！',
            result: `G = ${state.G.toFixed(2)} N，竖直方向平衡得 T cosθ = mg → T = ${state.T.toFixed(2)} N。`,
          },
          {
            title: '2. 水平合力提供向心力',
            hint: 'F向 = T sinθ = mg tanθ = mω²r，其中轨道半径 r = L sinθ。',
            result: `F向 = ${state.Fc.toFixed(2)} N，r = ${state.r.toFixed(2)} m。`,
          },
          {
            title: '3. 求解角速度、线速度与周期',
            hint: '将 r = L sinθ 代入化简，sinθ 约去，得 ω = √(g / L cosθ)。',
            result: `ω = ${state.omega.toFixed(2)} rad/s，v = ${state.v.toFixed(2)} m/s，周期 T = ${state.period.toFixed(2)} s。`,
          },
        ];
      },
      getSceneMeta(state) {
        return `轨道半径 r=${state.r.toFixed(2)}m · ω=${state.omega.toFixed(2)}rad/s`;
      },
      getFbdMeta(state) {
        return `T=${state.T.toFixed(1)}N · G=${state.G.toFixed(1)}N · F向=${state.Fc.toFixed(1)}N`;
      },
      getDuration(p) {
        const h = p.L * Math.cos(p.theta * DEG2RAD);
        const T = 2 * Math.PI * Math.sqrt(h / p.g);
        return Math.round(clamp(T * 2.0, 2.0, 14.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        for (let i = 0; i <= 60; i++) {
          const t = (dur * i) / 60;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.r * Math.cos(st.phi) });
        }
        return { pts, label: mode === 'v' ? '线速度大小 (v-t) 恒定' : '水平投影 (x-t) 曲线', unit: mode === 'v' ? 'm/s' : 'm' };
      },
      drawScene(canvas, p, t, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const topX = w / 2;
        const topY = 26;
        const pxL = Math.min(185, h - 75);
        const cy = topY + pxL * Math.cos(state.rad);
        const rx = pxL * Math.sin(state.rad);
        const ry = rx * 0.28;

        // 竖直中心虚线
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.25)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(topX, cy + ry + 10);
        ctx.stroke();
        ctx.restore();

        // 水平圆周轨道椭圆
        ctx.strokeStyle = 'rgba(15, 98, 82, 0.35)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(topX, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // 小球实时位置
        const bx = topX + rx * Math.cos(state.phi);
        const by = cy + ry * Math.sin(state.phi);

        // 绳子
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // 悬点
        ctx.fillStyle = '#0f3d35';
        ctx.beginPath();
        ctx.arc(topX, topY, 4.5, 0, Math.PI * 2);
        ctx.fill();

        // 向心力指向圆心
        drawArrow(ctx, bx, by, topX + (bx - topX) * 0.28, cy + (by - cy) * 0.28, '#d97706', 2.2);

        // 小球
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(bx, by, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#0f6252';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(`θ = ${p.theta}°`, topX + 8, topY + 34);
      },
      drawFbd(canvas, p, state, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2 + 12;
        const cy = h / 2 + 10;
        const scale = 72 / Math.max(state.T, state.G, 1);
        const tx = -state.T * Math.sin(state.rad) * scale;
        const ty = -state.T * Math.cos(state.rad) * scale;

        if (showDecompose) {
          drawArrow(ctx, cx, cy, cx, cy + ty, 'rgba(37, 99, 235, 0.5)', 1.7, true);
          drawArrow(ctx, cx, cy, cx + tx, cy, '#d97706', 2.2, true);
          drawVectorLabel(ctx, `F向`, cx + tx - 6, cy + 14, '#d97706', 'right');
        }
        drawArrow(ctx, cx, cy, cx + tx, cy + ty, '#2563eb', 2.8);
        drawVectorLabel(ctx, `T(${state.T.toFixed(1)}N)`, cx + tx - 6, cy + ty - 6, '#2563eb', 'right');

        drawArrow(ctx, cx, cy, cx, cy + state.G * scale, '#dc2626', 2.8);
        drawVectorLabel(ctx, `G(${state.G.toFixed(1)}N)`, cx + 8, cy + state.G * scale, '#dc2626');

        ctx.fillStyle = '#132520';
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    vertical: {
      id: 'vertical',
      title: '竖直上抛与自由落体',
      duration: 3.5,
      hasDecompose: false,
      paramsTip: 'v0 = 0 为自由落体，v0 > 0 为竖直上抛；观察最高点 v = 0 与 v-t 图过零点',
      samples: [
        {
          text: '从地面以 15 m/s 的初速度竖直向上抛出一小球，不计空气阻力，g 取 10 m/s²，求上升最大高度和回到地面的总时间。',
          params: { v0: 15, h0: 0, m: 0.5, g: 10 },
        },
        {
          text: '从 30 m 高楼顶静止释放一石块，g 取 10 m/s²，求落地时间及落地速度。',
          params: { v0: 0, h0: 30, m: 1, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'v0', label: '初速度 v0 (m/s)', min: 0, max: 25, step: 1, default: 15 },
        { key: 'h0', label: '初始高度 h0 (m)', min: 0, max: 40, step: 1, default: 0 },
        { key: 'm', label: '质量 m (kg)', min: 0.5, max: 5, step: 0.5, default: 0.5 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          v0: clamp(Number(p.v0 ?? 15), 0, 200),
          h0: clamp(Number(p.h0 ?? p.h ?? 0), 0, 500),
          m: clamp(Number(p.m ?? p.M) || 0.5, 0.05, 200),
          g: clamp(Number(p.g) || 10, 1, 20),
        };
      },
      compute(p, t) {
        const tLand = (p.v0 + Math.sqrt(p.v0 * p.v0 + 2 * p.g * p.h0)) / p.g;
        const effT = Math.min(t, tLand);
        const y = Math.max(0, p.h0 + p.v0 * effT - 0.5 * p.g * effT * effT);
        const v = p.v0 - p.g * effT;
        const hMax = p.h0 + (p.v0 * p.v0) / (2 * p.g);
        const tPeak = p.v0 / p.g;
        const G = p.m * p.g;
        return { y, v, hMax, tPeak, tLand, G, landed: t >= tLand - 1e-4 };
      },
      getKpis(state) {
        return [
          { label: '当前高度 y', value: state.y.toFixed(2), unit: 'm' },
          { label: '瞬时速度 v', value: state.v.toFixed(2), unit: 'm/s' },
          { label: '最高高度 hmax', value: state.hMax.toFixed(2), unit: 'm' },
          { label: '落地时间 t落', value: state.tLand.toFixed(2), unit: 's' },
        ];
      },
      getFormula(p, state) {
        return {
          main: `y = h₀ + v₀t − ½gt² ｜ v = v₀ − gt`,
          sub: `最高点高度 hmax = ${state.hMax.toFixed(2)} m（t上 = ${state.tPeak.toFixed(2)} s），总空中时间 t落 = ${state.tLand.toFixed(2)} s。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 规定正方向与加速度符号',
            hint: '取竖直向上为正方向，全过程物体仅受重力，加速度恒为 a = −g（方向竖直向下）。',
            result: `初速度 v₀ = +${p.v0} m/s，加速度 a = −${p.g} m/s²。`,
          },
          {
            title: '2. 求上升最高点',
            hint: '最高点瞬时速度 v = 0，由 v² − v₀² = −2gΔh 求最大上升高度。',
            result: `上升时间 t上 = ${state.tPeak.toFixed(2)} s，最高点 hmax = ${state.hMax.toFixed(2)} m。`,
          },
          {
            title: '3. 求落地时间与速度',
            hint: '令位移方程 y = 0 求解 t落，注意舍去负根。',
            result: `落地时间 t落 = ${state.tLand.toFixed(2)} s，落地速度 v = ${(p.v0 - p.g * state.tLand).toFixed(2)} m/s。`,
          },
        ];
      },
      getSceneMeta(state) {
        return `最高点 ${state.hMax.toFixed(1)} m · ${state.landed ? '已落地' : state.v >= 0 ? '上升中' : '下落中'}`;
      },
      getFbdMeta(state) {
        return `全过程仅受重力 G=${state.G.toFixed(1)}N`;
      },
      getDuration(p) {
        const tLand = (p.v0 + Math.sqrt(p.v0 * p.v0 + 2 * p.g * p.h0)) / p.g;
        return Math.round(clamp(tLand + 0.25, 1.5, 18.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        for (let i = 0; i <= 60; i++) {
          const t = (dur * i) / 60;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.y });
        }
        return { pts, label: mode === 'v' ? '速度-时间 (v-t) 曲线' : '高度-时间 (y-t) 曲线', unit: mode === 'v' ? 'm/s' : 'm' };
      },
      drawScene(canvas, p, t, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const groundY = h - 34;
        const topY = 28;
        const maxH = Math.max(state.hMax * 1.18, 10);
        const toY = (my) => groundY - (my / maxH) * (groundY - topY);
        const cx = w / 2;

        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(40, groundY);
        ctx.lineTo(w - 40, groundY);
        ctx.stroke();

        // 最高点虚线
        const peakY = toY(state.hMax);
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 98, 82, 0.35)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cx - 80, peakY);
        ctx.lineTo(cx + 80, peakY);
        ctx.stroke();
        ctx.fillStyle = '#0f6252';
        ctx.font = '700 11.5px sans-serif';
        ctx.fillText(`hmax = ${state.hMax.toFixed(1)} m`, cx + 88, peakY + 4);
        ctx.restore();

        const by = toY(state.y);
        if (Math.abs(state.v) > 0.2 && !state.landed) {
          const vLen = clamp(Math.abs(state.v) * 3.5, 16, 66) * (state.v > 0 ? -1 : 1);
          drawArrow(ctx, cx, by, cx, by + vLen, '#2563eb', 2.4);
          drawVectorLabel(ctx, `v=${state.v.toFixed(1)}`, cx + 14, by + vLen / 2, '#2563eb');
        }
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(cx, by, 9, 0, Math.PI * 2);
        ctx.fill();
      },
      drawFbd(canvas, p, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2;
        const cy = h / 2 - 12;
        drawArrow(ctx, cx, cy, cx, cy + 84, '#dc2626', 3);
        drawVectorLabel(ctx, `G = ${state.G.toFixed(1)} N`, cx + 10, cy + 70, '#dc2626');
        drawVectorLabel(ctx, `a = −g = −${p.g} m/s²`, cx, cy - 32, '#4e635d', 'center');
        ctx.fillStyle = '#132520';
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    collision: {
      id: 'collision',
      title: '一维两球碰撞（动量守恒）',
      duration: 3.0,
      hasDecompose: false,
      paramsTip: '恢复系数 e = 1 为完全弹性碰撞（动能守恒），e = 0 为完全非弹性碰撞（共速粘合）',
      samples: [
        {
          text: '光滑水平面上，质量 2 kg 的 A 球以 6 m/s 撞向静止的 4 kg 的 B 球，发生完全弹性碰撞（e=1），求碰后两球速度。',
          params: { m1: 2, v1: 6, m2: 4, v2: 0, e: 1 },
        },
        {
          text: '质量 3 kg 的滑块以 4 m/s 撞向静止的 1 kg 滑块并粘在一起（完全非弹性碰撞 e=0），求共同速度与损失动能。',
          params: { m1: 3, v1: 4, m2: 1, v2: 0, e: 0 },
        },
      ],
      paramDefs: [
        { key: 'm1', label: 'A球质量 m1', min: 0.5, max: 8, step: 0.5, default: 2 },
        { key: 'v1', label: 'A球初速 v1', min: 1, max: 10, step: 0.5, default: 6 },
        { key: 'm2', label: 'B球质量 m2', min: 0.5, max: 8, step: 0.5, default: 4 },
        { key: 'v2', label: 'B球初速 v2', min: -6, max: 4, step: 0.5, default: 0 },
        { key: 'e', label: '恢复系数 e', min: 0, max: 1, step: 0.1, default: 1 },
      ],
      normalizeParams(p) {
        return {
          m1: clamp(Number(p.m1 ?? p.mA ?? p.m) || 2, 0.1, 500),
          v1: clamp(Number(p.v1 ?? 6), -100, 100),
          m2: clamp(Number(p.m2 ?? p.mB ?? p.M) || 4, 0.1, 500),
          v2: clamp(Number(p.v2 ?? 0), -100, 100),
          e: clamp(Number(p.e ?? 1), 0, 1),
        };
      },
      compute(p, t) {
        const tCol = 1.2;
        const pTotal = p.m1 * p.v1 + p.m2 * p.v2;
        const ekBefore = 0.5 * p.m1 * p.v1 * p.v1 + 0.5 * p.m2 * p.v2 * p.v2;
        const v1After = (p.m1 * p.v1 + p.m2 * p.v2 - p.m2 * p.e * (p.v1 - p.v2)) / (p.m1 + p.m2);
        const v2After = (p.m1 * p.v1 + p.m2 * p.v2 + p.m1 * p.e * (p.v1 - p.v2)) / (p.m1 + p.m2);
        const ekAfter = 0.5 * p.m1 * v1After * v1After + 0.5 * p.m2 * v2After * v2After;
        const collided = t >= tCol;
        const curV1 = collided ? v1After : p.v1;
        const curV2 = collided ? v2After : p.v2;
        return { tCol, collided, pTotal, ekBefore, ekAfter, dEk: ekBefore - ekAfter, v1After, v2After, curV1, curV2 };
      },
      getKpis(state) {
        return [
          { label: '碰后 v1\'', value: state.v1After.toFixed(2), unit: 'm/s' },
          { label: '碰后 v2\'', value: state.v2After.toFixed(2), unit: 'm/s' },
          { label: '系统总动量 p', value: state.pTotal.toFixed(2), unit: 'kg·m/s' },
          { label: '动能损失 ΔEk', value: state.dEk.toFixed(2), unit: 'J' },
        ];
      },
      getFormula(p, state) {
        return {
          main: `m₁v₁ + m₂v₂ = m₁v₁' + m₂v₂' = ${state.pTotal.toFixed(2)} kg·m/s`,
          sub: `碰前总动能 ${state.ekBefore.toFixed(2)} J → 碰后 ${state.ekAfter.toFixed(2)} J（${p.e >= 0.99 ? '弹性碰撞动能守恒' : `损失 ${state.dEk.toFixed(2)} J`}）。`,
        };
      },
      getThinkingSteps(p, state) {
        return [
          {
            title: '1. 判断动量守恒条件',
            hint: '光滑水平面无外力，碰撞瞬间内力远大于外力，系统总动量守恒。',
            result: `碰前总动量 p = m₁v₁ + m₂v₂ = ${state.pTotal.toFixed(2)} kg·m/s。`,
          },
          {
            title: '2. 结合碰撞类型列第二个方程',
            hint: p.e >= 0.99 ? '完全弹性碰撞同时满足机械能（动能）守恒。' : p.e <= 0.01 ? '完全非弹性碰撞碰后两球共速：v₁\' = v₂\'。' : `恢复系数 e = (v₂' − v₁') / (v₁ − v₂) = ${p.e}。`,
            result: `联立解得 v₁' = ${state.v1After.toFixed(2)} m/s，v₂' = ${state.v2After.toFixed(2)} m/s。`,
          },
          {
            title: '3. 核对动能变化',
            hint: '验证碰后总动能不超过碰前总动能（能量不增原则）。',
            result: `Ek前 = ${state.ekBefore.toFixed(2)} J，Ek后 = ${state.ekAfter.toFixed(2)} J，ΔEk = ${state.dEk.toFixed(2)} J。`,
          },
        ];
      },
      getSceneMeta(state) {
        return state.collided ? '碰撞完成 · 动量守恒' : '碰撞前逼近中';
      },
      getFbdMeta(state) {
        return `内力 F12 = −F21（等大反向）`;
      },
      getChartSeries(p, mode) {
        const pts = [];
        for (let i = 0; i <= 60; i++) {
          const t = (this.duration * i) / 60;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.curV1 : st.curV2 });
        }
        return { pts, label: mode === 'v' ? 'A球速度 (v1-t) 阶跃图' : 'B球速度 (v2-t) 阶跃图', unit: 'm/s' };
      },
      drawScene(canvas, p, t, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const floorY = h * 0.65;
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(20, floorY);
        ctx.lineTo(w - 20, floorY);
        ctx.stroke();

        const meetX = w * 0.5;
        const pxScale = 18;
        const dt = t - state.tCol;
        const r1 = 22;
        const r2 = 24;
        const x1 = clamp(meetX - r1 + (dt < 0 ? p.v1 * dt : state.v1After * dt) * pxScale, 36, w - 36);
        const x2 = clamp(meetX + r2 + (dt < 0 ? p.v2 * dt : state.v2After * dt) * pxScale, 36, w - 36);

        const drawBall = (x, r, color, label, v) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, floorY - r, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 11.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, x, floorY - r);
          if (Math.abs(v) > 0.1) {
            const len = clamp(Math.abs(v) * 8, 18, 60) * Math.sign(v);
            drawArrow(ctx, x, floorY - r * 2 - 14, x + len, floorY - r * 2 - 14, color, 2.2);
            drawVectorLabel(ctx, `${v.toFixed(1)}m/s`, x + len / 2, floorY - r * 2 - 26, color, 'center');
          }
        };

        drawBall(x1, r1, '#0f6252', `A ${p.m1}kg`, state.curV1);
        drawBall(x2, r2, '#2563eb', `B ${p.m2}kg`, state.curV2);

        if (Math.abs(dt) < 0.15) {
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(meetX, floorY - 22, 14, 0, Math.PI * 2);
          ctx.stroke();
        }
      },
      drawFbd(canvas, p, state) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cy = h / 2;
        // 碰撞瞬间相互作用力示意
        drawArrow(ctx, w * 0.42, cy, w * 0.16, cy, '#dc2626', 2.8);
        drawVectorLabel(ctx, 'F2→1', w * 0.28, cy - 16, '#dc2626', 'center');
        drawArrow(ctx, w * 0.58, cy, w * 0.84, cy, '#2563eb', 2.8);
        drawVectorLabel(ctx, 'F1→2', w * 0.72, cy - 16, '#2563eb', 'center');
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(w * 0.42, cy, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(w * 0.58, cy, 14, 0, Math.PI * 2);
        ctx.fill();
        drawVectorLabel(ctx, '牛顿第三定律：冲量等大反向', w / 2, cy + 46, '#4e635d', 'center');
      },
    },
  };

  function drawChart(canvas, series, currentT, duration) {
    const { ctx, w, h } = setupHiDPICanvas(canvas);
    const padL = 40;
    const padR = 14;
    const padT = 12;
    const padB = 22;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const ys = series.pts.map((pt) => pt.y);
    let minY = Math.min(0, ...ys);
    let maxY = Math.max(0.5, ...ys);
    if (Math.abs(maxY - minY) < 1e-4) maxY = minY + 1;

    const toX = (t) => padL + (t / duration) * innerW;
    const toY = (y) => padT + (1 - (y - minY) / (maxY - minY)) * innerH;

    ctx.strokeStyle = 'rgba(16, 44, 38, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    const zeroY = toY(0);
    ctx.strokeStyle = 'rgba(16, 44, 38, 0.2)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, zeroY);
    ctx.lineTo(w - padR, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#0f6252';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    series.pts.forEach((pt, idx) => {
      const px = toX(pt.t);
      const py = toY(pt.y);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    const curX = toX(clamp(currentT, 0, duration));
    const nearest = series.pts.reduce((best, pt) =>
      Math.abs(pt.t - currentT) < Math.abs(best.t - currentT) ? pt : best
    );
    const curY = toY(nearest.y);

    ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, h - padB);
    ctx.stroke();

    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(curX, curY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#758a84';
    ctx.font = '600 10.5px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(maxY.toFixed(1), padL - 6, padT + 6);
    ctx.fillText(minY.toFixed(1), padL - 6, h - padB);
    ctx.textAlign = 'center';
    ctx.fillText(`0s`, padL, h - 6);
    ctx.fillText(`${duration.toFixed(1)}s`, w - padR, h - 6);
  }

  /**
   * 绘制“解法对错图形化对比画布”：
   * 左半区：正确 vs 学生理解的受力矢量差异标示
   * 右半区：正确物理 v-t 曲线（实线）vs 按学生解法推演的 v-t 曲线（红色虚线）
   */
  function drawVisualDiagnosis(canvas, visualDiff) {
    const { ctx, w, h } = setupHiDPICanvas(canvas);
    const midX = w * 0.46;

    // 分隔线
    ctx.strokeStyle = 'rgba(16, 44, 38, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(midX, 14);
    ctx.lineTo(midX, h - 14);
    ctx.stroke();

    // 左半区：受力核对示意
    ctx.fillStyle = '#132520';
    ctx.font = '700 12px sans-serif';
    ctx.fillText('受力矢量核对（绿=正确，红虚=遗漏/偏差）', 14, 22);

    const cx = midX / 2;
    const cy = h / 2 + 10;
    const forces = visualDiff.forces || [
      { label: 'G', angle: 90, status: 'ok' },
      { label: 'N', angle: -60, status: 'ok' },
      { label: 'f', angle: -150, status: 'warn' },
    ];
    forces.forEach((item) => {
      const rad = item.angle * DEG2RAD;
      const len = 56;
      const x2 = cx + Math.cos(rad) * len;
      const y2 = cy + Math.sin(rad) * len;
      const isErr = item.status === 'error' || item.status === 'missing';
      const isWarn = item.status === 'warn';
      const color = isErr ? '#dc2626' : isWarn ? '#d97706' : '#059669';
      drawArrow(ctx, cx, cy, x2, y2, color, isErr ? 2.6 : 2.4, isErr);
      const tag = isErr ? `${item.label} ✗` : isWarn ? `${item.label} !` : `${item.label} ✓`;
      drawVectorLabel(ctx, tag, x2 + Math.cos(rad) * 10, y2 + Math.sin(rad) * 10, color, Math.cos(rad) < -0.2 ? 'right' : 'left');
    });
    ctx.fillStyle = '#132520';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();

    // 右半区：运动结果对比曲线（正确 vs 学生推演）
    const chartL = midX + 42;
    const chartR = w - 20;
    const chartT = 36;
    const chartB = h - 28;
    const cw = chartR - chartL;
    const ch = chartB - chartT;

    ctx.fillStyle = '#132520';
    ctx.font = '700 12px sans-serif';
    ctx.fillText('运动推演对比（v-t 曲线）', midX + 16, 22);

    const correctA = Number(visualDiff.correctAccel ?? 3.27);
    const studentA = Number(visualDiff.studentAccel ?? correctA);
    const T = 3.0;
    const maxV = Math.max(2, Math.abs(correctA) * T, Math.abs(studentA) * T) * 1.15;

    ctx.strokeStyle = 'rgba(16, 44, 38, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(chartL, chartT);
    ctx.lineTo(chartL, chartB);
    ctx.lineTo(chartR, chartB);
    ctx.stroke();

    const toY = (v) => chartB - (clamp(v, 0, maxV) / maxV) * ch;

    // 正确曲线（绿实线）
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(chartL, chartB);
    ctx.lineTo(chartR, toY(Math.max(0, correctA) * T));
    ctx.stroke();

    // 学生推演曲线（红虚线）
    ctx.save();
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(chartL, chartB);
    ctx.lineTo(chartR, toY(Math.max(0, studentA) * T));
    ctx.stroke();
    ctx.restore();

    // 图例
    ctx.font = '600 11px sans-serif';
    ctx.fillStyle = '#059669';
    ctx.fillText(`● 正确物理规律 (a=${correctA.toFixed(2)} m/s²)`, chartL + 6, chartT + 10);
    ctx.fillStyle = '#dc2626';
    ctx.fillText(`--- 学生算式推演 (a=${studentA.toFixed(2)} m/s²)`, chartL + 6, chartT + 26);

    ctx.fillStyle = '#758a84';
    ctx.textAlign = 'right';
    ctx.fillText(`${maxV.toFixed(1)}`, chartL - 6, chartT + 6);
    ctx.fillText('0', chartL - 6, chartB);
    ctx.textAlign = 'center';
    ctx.fillText('0s', chartL, chartB + 14);
    ctx.fillText(`${T}s`, chartR, chartB + 14);
  }

  global.PhysicsLab = Object.assign(global.PhysicsLab || {}, { MODELS, drawChart, drawVisualDiagnosis });
})(window);
