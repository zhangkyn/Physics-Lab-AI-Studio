/**
 * 知行 · 高中物理实验室 — 通用物理积木组合引擎（Composite Building-Block Engine）
 * 通过声明式积木协议（topology + blocks + params）装配多物体、多地形、多连接件与多阶段外力实验：
 * 1. table_pulley   — 井口/平台定滑轮 + 粗糙水平面物块 + 竖直悬物 + 外力/撤力多阶段
 * 2. incline_pulley — 斜面 + 顶端定滑轮 + 竖直悬物连接体 + 可选外力
 * 3. stacked_blocks — 叠块 / 木板-滑块双体组合模型（自动判别共速 vs 相对滑动）
 * 4. incline_spring — 斜面 + 弹簧 + 滑块组合模型（含摩擦数值积分）
 */
(function (global) {
  const DEG2RAD = Math.PI / 180;
  const Lab = global.PhysicsLab;
  if (!Lab || !Lab.MODELS) return;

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
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6.5), y2 - headLen * Math.sin(angle - Math.PI / 6.5));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6.5), y2 - headLen * Math.sin(angle + Math.PI / 6.5));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawVectorLabel(ctx, text, x, y, color, align = 'left') {
    ctx.save();
    ctx.font = '700 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function pickNum(p, keys, fallback) {
    for (const k of keys) {
      if (p[k] !== undefined && p[k] !== null && p[k] !== '' && Number.isFinite(Number(p[k]))) {
        return Number(p[k]);
      }
    }
    return fallback;
  }

  // ===== 四大高频组合拓扑定义 =====
  const TOPOLOGIES = {
    table_pulley: {
      id: 'table_pulley',
      shortName: '井口/平台滑轮+外力',
      title: '组合积木 · 井口/平台定滑轮连接体',
      duration: 4.5,
      hasDecompose: true,
      paramsTip: '支持斜拉匀速、水平加速与撤力减速多阶段：拖动撤力时刻 t切 可寻找重物 A 刚好到达井口的最短时间',
      getStagePresets(p) {
        const rad53 = 53 * DEG2RAD;
        const Funi = Math.round(((p.mA * p.g + p.mu * p.mB * p.g) / (Math.cos(rad53) + p.mu * Math.sin(rad53))) * 10) / 10;
        const Fwork = p.F > 0 ? p.F : Funi;
        const a1 = (Fwork - p.mu * p.mB * p.g - p.mA * p.g) / (p.mA + p.mB);
        const absA2 = (p.mA * p.g + p.mu * p.mB * p.g) / (p.mA + p.mB);
        const tMin = a1 > 1e-4 ? Math.round(Math.sqrt((2 * p.h) / (a1 * (1 + a1 / absA2))) * 100) / 100 : this.duration;
        return [
          { label: `① 斜拉匀速 (53°, F=${Funi}N)`, params: { F: Funi, alpha: 53, tCut: this.duration } },
          { label: `② 水平拉加速 (0°, F=${Fwork}N)`, params: { F: Fwork, alpha: 0, tCut: this.duration } },
          { label: `③ 最短撤力到井口 (${tMin}s)`, params: { F: Fwork, alpha: 0, tCut: tMin } },
        ];
      },
      samples: [
        {
          text: '深为 h=8m 的枯井中有一质量为 m=40kg 的重物 A，通过轻绳跨过光滑定滑轮与地面上质量为 M=80kg 的重物 B 相连，动摩擦因数 μ=0.25，g=10m/s²。用与水平成 53° 的力 F 拉 B 恰好匀速（F=750N）；若改用同样大小的力 F 水平拉 B，求加速度及使 A 到达井口的最短作用时间。',
          params: { topology: 'table_pulley', mA: 40, mB: 80, F: 750, alpha: 0, mu: 0.25, h: 8, tCut: 3.2, g: 10 },
        },
        {
          text: '水平粗糙桌面（μ=0.2）上放有质量 M=4kg 的木块 B，通过桌边定滑轮用轻绳与竖直悬挂的 m=2kg 重物 A 相连（无外力 F=0），从静止释放，g=10m/s²，求加速度和绳中张力。',
          params: { topology: 'table_pulley', mA: 2, mB: 4, F: 0, alpha: 0, mu: 0.2, h: 4, tCut: 4.5, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'mA', label: '悬物A质量 mA (kg)', min: 0.5, max: 100, step: 0.5, default: 40 },
        { key: 'mB', label: '地面B质量 mB (kg)', min: 0.5, max: 120, step: 0.5, default: 80 },
        { key: 'F', label: '外拉力 F (N)', min: 0, max: 1200, step: 5, default: 750 },
        { key: 'alpha', label: '拉力仰角 α (°)', min: 0, max: 65, step: 1, default: 0 },
        { key: 'mu', label: '地面摩擦 μ', min: 0, max: 0.8, step: 0.01, default: 0.25 },
        { key: 'h', label: '井深/高度 h (m)', min: 1, max: 30, step: 0.5, default: 8 },
        { key: 'tCut', label: '撤力时刻 t切 (s)', min: 0.5, max: 4.5, step: 0.1, default: 3.2 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          topology: 'table_pulley',
          mA: clamp(pickNum(p, ['mA', 'm', 'm1'], 40), 0.1, 1000),
          mB: clamp(pickNum(p, ['mB', 'M', 'm2'], 80), 0.1, 1000),
          F: clamp(pickNum(p, ['F', 'force'], 750), 0, 10000),
          alpha: clamp(pickNum(p, ['alpha', 'theta', 'angle'], 0), 0, 75),
          mu: clamp(pickNum(p, ['mu', 'muK', 'muS'], 0.25), 0, 1.2),
          h: clamp(pickNum(p, ['h', 'h0', 'depth'], 8), 0.5, 200),
          tCut: clamp(pickNum(p, ['tCut', 't1', 'cutTime'], 3.2), 0.2, 10),
          g: clamp(pickNum(p, ['g'], 10), 1, 20),
        };
      },
      getBlocks(p) {
        return [
          `地形：竖直井(h=${p.h}m) + 粗糙地面(μ=${p.mu})`,
          `物体：A(${p.mA}kg) · B(${p.mB}kg)`,
          '连接：边角定滑轮 + 轻绳',
          p.F > 0
            ? `外力：F=${p.F}N (${p.alpha}°)${p.tCut < this.duration ? ` · ${p.tCut}s撤力` : ''}`
            : '外力：无外力（靠重力驱动）',
        ];
      },
      compute(p, t) {
        const rad = p.alpha * DEG2RAD;
        const GA = p.mA * p.g;
        const GB = p.mB * p.g;
        const Mtot = p.mA + p.mB;
        const Fx = p.F * Math.cos(rad);
        const Fy = p.F * Math.sin(rad);
        const N1 = Math.max(0, GB - Fy);
        const fMax1 = p.mu * N1;

        // 阶段1（0 <= t <= tCut，有外力 F）：规定 B 向右 / A 向上为正方向
        let a1 = 0;
        let f1 = 0;
        let mode1 = 'equilibrium'; // 'right' | 'left' | 'equilibrium'
        const drive1 = Fx - GA;
        if (drive1 > fMax1 + 1e-4) {
          mode1 = 'right';
          f1 = fMax1; // 摩擦力向左
          a1 = (drive1 - f1) / Mtot;
        } else if (drive1 < -fMax1 - 1e-4) {
          mode1 = 'left';
          f1 = -fMax1; // 摩擦力向右（正方向）
          a1 = (drive1 + fMax1) / Mtot;
        } else {
          mode1 = 'equilibrium';
          f1 = drive1;
          a1 = 0;
        }

        // 计算匀速拉动 B（向右）所需的临界外力 F_uniform
        const denom = Math.cos(rad) + p.mu * Math.sin(rad);
        const FUniform = denom > 1e-4 ? (GA + p.mu * GB) / denom : 0;

        // 阶段2（t > tCut，撤去外力 F=0）
        const N2 = GB;
        const fMax2 = p.mu * N2;
        const a2Decel = -(GA + fMax2) / Mtot; // 向右运动时的减速度（负值）
        const a2Left = GA > fMax2 + 1e-4 ? -(GA - fMax2) / Mtot : 0; // 静止后若 GA > fMax2 会反向向左拉

        // 最短撤力时间（使 A 从井底恰好以 v=0 到达井口 x = h）
        let tMinCut = null;
        if (a1 > 1e-4) {
          const absA2 = Math.abs(a2Decel);
          tMinCut = Math.sqrt((2 * p.h) / (a1 * (1 + a1 / absA2)));
        }

        // 计算当前时刻 t 的运动状态（含到达井口 x=h 停止）
        const tCut = Math.max(0.01, p.tCut);
        const hasCut = t > tCut && p.F > 0;
        let x = 0;
        let v = 0;
        let a = a1;
        let activeF = p.F;
        let N = N1;
        let f = f1;
        let stageLabel = '外力作用阶段';

        if (!hasCut) {
          x = 0.5 * a1 * t * t;
          v = a1 * t;
          a = a1;
          if (mode1 === 'equilibrium') {
            stageLabel = Math.abs(p.F - FUniform) < 1.5 && p.F > 0 ? '受力平衡（恰好匀速）' : '静摩擦平衡';
          } else if (mode1 === 'left') {
            stageLabel = 'A 下降拉动 B 向左';
          }
        } else {
          const dt = t - tCut;
          const xCut = 0.5 * a1 * tCut * tCut;
          const vCut = a1 * tCut;
          activeF = 0;
          N = N2;

          if (vCut > 1e-4) {
            const tStop = vCut / Math.abs(a2Decel);
            if (dt <= tStop) {
              x = xCut + vCut * dt + 0.5 * a2Decel * dt * dt;
              v = vCut + a2Decel * dt;
              a = a2Decel;
              f = fMax2;
              stageLabel = '撤去外力 · 匀减速上升';
            } else {
              // 速度减到 0 后（在井口停住或回落；教学上以停在最高点展示）
              x = xCut + vCut * tStop + 0.5 * a2Decel * tStop * tStop;
              v = 0;
              a = 0;
              f = Math.min(GA, fMax2);
              stageLabel = x >= p.h - 0.05 ? '已到达井口！' : '已停下（未到井口）';
            }
          } else if (vCut < -1e-4) {
            x = xCut + vCut * dt + 0.5 * a2Left * dt * dt;
            v = vCut + a2Left * dt;
            a = a2Left;
            f = -fMax2;
            stageLabel = '撤去外力 · A 继续下降';
          } else {
            x = xCut;
            v = 0;
            a = a2Left;
            f = a2Left < 0 ? -fMax2 : -GA;
            stageLabel = '撤去外力';
          }
        }

        // 若 A 到达井口（x >= h）则截停展示
        let reachedTop = false;
        if (x >= p.h) {
          x = p.h;
          reachedTop = true;
          if (stageLabel !== '已到达井口！') stageLabel = '重物 A 已到达井口';
        }
        // 最大上升高度（按当前 tCut 撤力后能到达的最大位置）
        let maxReach = 0;
        if (a1 > 1e-4) {
          const xCut = 0.5 * a1 * tCut * tCut;
          const vCut = a1 * tCut;
          maxReach = xCut + (vCut * vCut) / (2 * Math.abs(a2Decel));
        }

        const T = Math.max(0, p.mA * (p.g + a));
        return {
          GA, GB, Fx, Fy, N, f, T, a, a1, a2Decel, v, x, rad, activeF,
          FUniform, tMinCut, maxReach, reachedTop, hasCut, stageLabel, mode1,
        };
      },
      getKpis(st) {
        return [
          { label: '当前加速度 a', value: st.a.toFixed(2), unit: 'm/s²' },
          { label: '绳中张力 T', value: st.T.toFixed(1), unit: 'N' },
          { label: 'A上升/B位移 x', value: st.x.toFixed(2), unit: 'm' },
          { label: '瞬时速度 v', value: st.v.toFixed(2), unit: 'm/s' },
        ];
      },
      getFormula(p, st) {
        const minStr = st.tMinCut != null ? `最短撤力时间 t切 = ${st.tMinCut.toFixed(2)} s` : '当前向右未加速';
        return {
          main: `匀速需 F = (m_A g + μm_B g)/(cosα + μsinα) = ${st.FUniform.toFixed(1)} N ｜ a_1 = ${st.a1.toFixed(2)} m/s^2`,
          sub: `撤力减速 |a_2| = (m_A g + μm_B g)/(m_A + m_B) = ${Math.abs(st.a2Decel).toFixed(2)} m/s^2；${minStr}（按当前 t切=${p.tCut}s 最大上升 ${st.maxReach.toFixed(2)} m）。`,
        };
      },
      getThinkingSteps(p, st) {
        return [
          {
            title: '1. 拆解组合系统（隔离法 + 整体法）',
            hint: '重物 A 在井内竖直运动，重物 B 在粗糙水平面上运动，两者通过定滑轮轻绳相连，加速度大小和位移大小时刻相等。',
            result: `G_A = ${st.GA.toFixed(1)} N，G_B = ${st.GB.toFixed(1)} N，系统总质量 m_总 = ${p.mA + p.mB} kg。`,
          },
          {
            title: '2. 求斜拉/水平匀速所需拉力 F',
            hint: '匀速时 T = m_A g，对 B 竖直平衡得 N = m_B g − F sinα，水平平衡得 F cosα = T + μN。',
            result: `在 α = ${p.alpha}° 时，恰好匀速所需拉力 F = ${st.FUniform.toFixed(1)} N（当前设置 F = ${p.F} N）。`,
          },
          {
            title: '3. 有外力阶段加速度与张力',
            hint: '对 A、B 整体沿绳方向列牛顿第二定律：F cosα − μ(m_B g − F sinα) − m_A g = (m_A + m_B)a_1。',
            result: `加速阶段 a_1 = ${st.a1.toFixed(3)} m/s^2；隔离 A 得绳张力 T = m_A(g + a_1) = ${(p.mA * (p.g + st.a1)).toFixed(1)} N。`,
          },
          {
            title: '4. 撤去外力后的多阶段位移分析',
            hint: '撤去 F 后，A 的重力与 B 受到的滑动摩擦力均阻碍继续前进，减速度 |a_2| = (m_A g + μm_B g)/(m_A + m_B)，令 x_1 + x_2 = h 即可求出最短作用时间。',
            result: `撤力后减速度 |a_2| = ${Math.abs(st.a2Decel).toFixed(2)} m/s^2；${st.tMinCut != null ? `要使 A 到达 h=${p.h}m 井口，最短拉动时间 t_切 = ${st.tMinCut.toFixed(2)} s。` : '请增大拉力 F 使系统向右加速。'}`,
          },
        ];
      },
      getSceneMeta(st) {
        return `${st.stageLabel} · 撤力可达 ${st.maxReach.toFixed(2)} m`;
      },
      getFbdMeta(st) {
        return `隔离法双图 · T=${st.T.toFixed(0)}N · N_B=${st.N.toFixed(0)}N`;
      },
      getChartSeries(p, mode) {
        const pts = [];
        const steps = 90;
        for (let i = 0; i <= steps; i++) {
          const t = (this.duration * i) / steps;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.x });
        }
        return {
          pts,
          label: mode === 'v' ? '组合系统速度-时间 (v-t) 折线图' : '上升高度/位移-时间 (x-t) 曲线',
          unit: mode === 'v' ? 'm/s' : 'm',
        };
      },
      drawScene(canvas, p, t, st, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const groundY = h * 0.44;
        const wellLeft = 36;
        const wellRight = Math.min(148, w * 0.27);
        const wellBottom = h - 22;
        const pulleyR = 14;
        const pulleyX = wellRight;
        const pulleyY = groundY - pulleyR;

        // 地下土层与枯井轮廓
        ctx.fillStyle = '#e7f1ee';
        ctx.fillRect(14, groundY, wellLeft - 14, wellBottom - groundY + 8);
        ctx.fillRect(wellRight, groundY, w - wellRight - 14, wellBottom - groundY + 8);
        ctx.fillStyle = '#f8faf9';
        ctx.fillRect(wellLeft, groundY, wellRight - wellLeft, wellBottom - groundY);

        // 井壁与地面边界线
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(14, groundY);
        ctx.lineTo(wellLeft, groundY);
        ctx.lineTo(wellLeft, wellBottom);
        ctx.lineTo(wellRight, wellBottom);
        ctx.lineTo(wellRight, groundY);
        ctx.lineTo(w - 14, groundY);
        ctx.stroke();

        // 地面粗糙斜纹
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.22)';
        ctx.lineWidth = 1.2;
        for (let gx = wellRight + 16; gx < w - 22; gx += 16) {
          ctx.beginPath();
          ctx.moveTo(gx, groundY);
          ctx.lineTo(gx - 7, groundY + 9);
          ctx.stroke();
        }

        // 井深标注 h
        const aRopeX = pulleyX - pulleyR;
        const wellDepthPx = wellBottom - groundY - 34;
        ctx.save();
        ctx.strokeStyle = '#0f6252';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(wellLeft + 14, groundY + 4);
        ctx.lineTo(wellLeft + 14, wellBottom - 4);
        ctx.stroke();
        ctx.fillStyle = '#0f6252';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(`h=${p.h}m`, wellLeft + 18, (groundY + wellBottom) / 2);
        ctx.restore();

        // 位置映射：x ∈ [0, h] 映射到井底到井口，B 同步向右移动
        const frac = clamp(st.x / Math.max(p.h, 0.5), -0.15, 1.0);
        const aW = 34;
        const aH = 26;
        const aBottomY = wellBottom - 6 - frac * wellDepthPx;
        const aTopY = aBottomY - aH;

        const bW = 54;
        const bH = 34;
        const bStartX = wellRight + 74;
        const bTravelPx = Math.max(60, w - wellRight - 220);
        const bCx = clamp(bStartX + frac * bTravelPx, wellRight + 46, w - 92);
        const bLeft = bCx - bW / 2;
        const bTop = groundY - bH;
        const ropeY = pulleyY - pulleyR;

        // 位移高亮条
        if (bCx > bStartX + 2) {
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(bStartX, groundY);
          ctx.lineTo(bCx, groundY);
          ctx.stroke();
        }

        // 轻绳（垂直段 + 滑轮弧 + 水平段）
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(aRopeX, aTopY);
        ctx.lineTo(aRopeX, pulleyY);
        ctx.arc(pulleyX, pulleyY, pulleyR, Math.PI, -Math.PI / 2, false);
        ctx.lineTo(bLeft, ropeY);
        ctx.stroke();

        // 边角定滑轮
        ctx.fillStyle = '#dff0ea';
        ctx.strokeStyle = '#0f6252';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(pulleyX, pulleyY, pulleyR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(pulleyX, pulleyY, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // 重物 A（井内）
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.roundRect(aRopeX - aW / 2, aTopY, aW, aH, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`A ${p.mA}kg`, aRopeX, aTopY + aH / 2);

        // 重物 B（地面）
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.roundRect(bLeft, bTop, bW, bH, 6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11.5px sans-serif';
        ctx.fillText(`B ${p.mB}kg`, bCx, bTop + bH / 2);

        // 外力 F 矢量（撤力后自动隐藏并标示“已撤去 F”）
        const anchorX = bLeft + bW;
        const anchorY = bTop + bH * 0.42;
        if (st.activeF > 0.1) {
          const fLen = clamp(32 + (st.activeF / Math.max(st.GB, 50)) * 42, 34, 82);
          const fxEnd = anchorX + Math.cos(st.rad) * fLen;
          const fyEnd = anchorY - Math.sin(st.rad) * fLen;
          if (showDecompose && p.alpha > 0) {
            drawArrow(ctx, anchorX, anchorY, fxEnd, anchorY, 'rgba(217, 119, 6, 0.55)', 1.6, true);
            drawArrow(ctx, anchorX, anchorY, anchorX, fyEnd, 'rgba(217, 119, 6, 0.55)', 1.6, true);
          }
          drawArrow(ctx, anchorX, anchorY, fxEnd, fyEnd, '#d97706', 2.8);
          drawVectorLabel(ctx, `F=${st.activeF}N${p.alpha > 0 ? ` (${p.alpha}°)` : ''}`, fxEnd + 5, fyEnd - 6, '#d97706');
        } else if (st.hasCut) {
          drawVectorLabel(ctx, '已撤去外力 F=0', anchorX + 8, anchorY - 4, '#dc2626');
        }

        // 顶部状态标签
        ctx.fillStyle = st.reachedTop ? '#059669' : st.hasCut ? '#d97706' : '#0f6252';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`阶段：${st.stageLabel}`, 20, 22);
      },
      drawFbd(canvas, p, st, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const midX = w * 0.36;
        // 分隔线
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.14)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(midX, 16);
        ctx.lineTo(midX, h - 16);
        ctx.stroke();
        ctx.setLineDash([]);

        // 左侧：重物 A 隔离受力图
        const ax = midX * 0.52;
        const ay = h * 0.54;
        const maxFA = Math.max(st.GA, st.T, 1);
        const scA = 62 / maxFA;
        drawVectorLabel(ctx, '物体 A（井内）', ax, 20, '#2563eb', 'center');
        drawArrow(ctx, ax, ay, ax, ay - st.T * scA, '#059669', 2.6);
        drawVectorLabel(ctx, `T=${st.T.toFixed(0)}`, ax, ay - st.T * scA - 10, '#059669', 'center');
        drawArrow(ctx, ax, ay, ax, ay + st.GA * scA, '#dc2626', 2.6);
        drawVectorLabel(ctx, `GA=${st.GA.toFixed(0)}`, ax, ay + st.GA * scA + 12, '#dc2626', 'center');
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(ax, ay, 5, 0, Math.PI * 2);
        ctx.fill();

        // 右侧：重物 B 隔离受力图
        const bx = midX + (w - midX) * 0.5;
        const by = h * 0.54;
        const maxFB = Math.max(st.GB, st.activeF, st.T, st.N, 1);
        const scB = 64 / maxFB;
        drawVectorLabel(ctx, '物体 B（地面）', bx, 20, '#0f6252', 'center');

        // GB & NB
        drawArrow(ctx, bx, by, bx, by + st.GB * scB, '#dc2626', 2.6);
        drawVectorLabel(ctx, `GB=${st.GB.toFixed(0)}`, bx + 6, by + st.GB * scB + 4, '#dc2626');
        if (st.N > 0.1) {
          drawArrow(ctx, bx, by, bx, by - st.N * scB, '#2563eb', 2.6);
          drawVectorLabel(ctx, `N=${st.N.toFixed(0)}`, bx - 6, by - st.N * scB - 4, '#2563eb', 'right');
        }
        // T (向左)
        if (st.T > 0.1) {
          const tLen = Math.max(20, st.T * scB);
          drawArrow(ctx, bx, by, bx - tLen, by, '#059669', 2.5);
          drawVectorLabel(ctx, `T`, bx - tLen - 5, by - 9, '#059669', 'right');
        }
        // 摩擦力 f
        if (Math.abs(st.f) > 0.1) {
          const dir = st.f > 0 ? -1 : 1; // st.f > 0 表示阻碍向右运动 -> 指向左
          const fLen = Math.max(16, Math.abs(st.f) * scB);
          drawArrow(ctx, bx, by + 6, bx + dir * fLen, by + 6, '#0d9488', 2.2);
          drawVectorLabel(ctx, `f=${Math.abs(st.f).toFixed(0)}`, bx + dir * (fLen + 5), by + 16, '#0d9488', dir < 0 ? 'right' : 'left');
        }
        // 外力 F
        if (st.activeF > 0.1) {
          const fpx = st.activeF * scB;
          const fx = bx + Math.cos(st.rad) * fpx;
          const fy = by - Math.sin(st.rad) * fpx;
          if (showDecompose && p.alpha > 0) {
            drawArrow(ctx, bx, by, fx, by, 'rgba(217, 119, 6, 0.5)', 1.5, true);
            drawArrow(ctx, bx, by, bx, fy, 'rgba(217, 119, 6, 0.5)', 1.5, true);
          }
          drawArrow(ctx, bx, by, fx, fy, '#d97706', 2.6);
          drawVectorLabel(ctx, `F`, fx + 5, fy - 4, '#d97706');
        }
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    incline_pulley: {
      id: 'incline_pulley',
      shortName: '斜面+顶端定滑轮',
      title: '组合积木 · 斜面与定滑轮连接体',
      duration: 3.0,
      hasDecompose: true,
      paramsTip: '比较悬物重力 mA g 与斜面分力 mB g sinθ 的大小，自动判别向上拉、向下滑或静摩擦平衡',
      stagePresets: [
        { label: '重物拉动上滑', params: { mA: 4, mB: 3, theta: 30, mu: 0.2, g: 10 } },
        { label: '斜面向下滑落', params: { mA: 1, mB: 5, theta: 37, mu: 0.15, g: 10 } },
      ],
      samples: [
        {
          text: '倾角 30° 的粗糙斜面（μ=0.2）上放有质量 3 kg 的物块 B，通过斜面顶端的定滑轮用轻绳与竖直悬挂的 4 kg 重物 A 相连，g=10m/s²，求加速度与绳中张力。',
          params: { topology: 'incline_pulley', mA: 4, mB: 3, theta: 30, mu: 0.2, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'mA', label: '悬物A质量 mA (kg)', min: 0.5, max: 30, step: 0.5, default: 4 },
        { key: 'mB', label: '斜面B质量 mB (kg)', min: 0.5, max: 30, step: 0.5, default: 3 },
        { key: 'theta', label: '斜面倾角 θ (°)', min: 10, max: 60, step: 1, default: 30 },
        { key: 'mu', label: '斜面摩擦 μ', min: 0, max: 0.8, step: 0.02, default: 0.2 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          topology: 'incline_pulley',
          mA: clamp(pickNum(p, ['mA', 'm1', 'm'], 4), 0.1, 500),
          mB: clamp(pickNum(p, ['mB', 'm2', 'M'], 3), 0.1, 500),
          theta: clamp(pickNum(p, ['theta', 'angle'], 30), 5, 70),
          mu: clamp(pickNum(p, ['mu', 'muK'], 0.2), 0, 1.2),
          g: clamp(pickNum(p, ['g'], 10), 1, 20),
        };
      },
      getBlocks(p) {
        return [
          `地形：粗糙斜面(θ=${p.theta}°, μ=${p.mu})`,
          `物体：悬物A(${p.mA}kg) · 斜面B(${p.mB}kg)`,
          '连接：斜面顶端定滑轮 + 轻绳',
        ];
      },
      compute(p, t) {
        const rad = p.theta * DEG2RAD;
        const GA = p.mA * p.g;
        const GB = p.mB * p.g;
        const GBx = GB * Math.sin(rad);
        const GBy = GB * Math.cos(rad);
        const N = GBy;
        const fMax = p.mu * N;
        const diff = GA - GBx; // 正值表示 A 倾向下降、B 沿斜面上滑
        let a = 0;
        let f = 0;
        let dirLabel = '静摩擦平衡';
        if (diff > fMax + 1e-4) {
          f = fMax;
          a = (diff - fMax) / (p.mA + p.mB);
          dirLabel = 'A 下降 · B 沿斜面上滑';
        } else if (diff < -fMax - 1e-4) {
          f = -fMax;
          a = (diff + fMax) / (p.mA + p.mB);
          dirLabel = 'B 沿斜面下滑 · A 上升';
        } else {
          f = diff;
          a = 0;
        }
        const T = p.mA * (p.g - a);
        const v = a * t;
        const x = 0.5 * a * t * t;
        return { GA, GB, GBx, GBy, N, f, T, a, v, x, rad, dirLabel };
      },
      getKpis(st) {
        return [
          { label: '加速度 a', value: st.a.toFixed(2), unit: 'm/s²' },
          { label: '绳中张力 T', value: st.T.toFixed(1), unit: 'N' },
          { label: '沿绳位移 x', value: Math.abs(st.x).toFixed(2), unit: 'm' },
          { label: '支持力 N_B', value: st.N.toFixed(1), unit: 'N' },
        ];
      },
      getFormula(p, st) {
        return {
          main: `a = (m_A g − m_B g sinθ ∓ μm_B g cosθ) / (m_A + m_B) = ${st.a.toFixed(3)} m/s^2`,
          sub: `G_A = ${st.GA.toFixed(1)} N，G_{Bx} = ${st.GBx.toFixed(1)} N，摩擦力 f = ${Math.abs(st.f).toFixed(1)} N，绳张力 T = ${st.T.toFixed(1)} N。`,
        };
      },
      getThinkingSteps(p, st) {
        return [
          {
            title: '1. 比较驱动力判别运动趋势',
            hint: '比较悬物重力 m_A g 与斜面物块下滑分力 m_B g sinθ 的差值，再与最大静摩擦力 μm_B g cosθ 对比。',
            result: `G_A = ${st.GA.toFixed(1)} N，G_{Bx} = ${st.GBx.toFixed(1)} N，判定结果：${st.dirLabel}。`,
          },
          {
            title: '2. 整体法求加速度',
            hint: '以 A、B 为整体，绳张力 T 为内力消去，沿绳方向合力除以总质量 (m_A + m_B)。',
            result: `a = ${st.a.toFixed(3)} m/s^2（正号代表 B 沿斜面上滑）。`,
          },
          {
            title: '3. 隔离 A 求绳中张力',
            hint: '对悬物 A 列竖直方向牛顿第二定律：m_A g − T = m_A a。',
            result: `T = m_A(g − a) = ${st.T.toFixed(2)} N。`,
          },
        ];
      },
      getSceneMeta(st) {
        return `${st.dirLabel} · |x|=${Math.abs(st.x).toFixed(2)}m`;
      },
      getFbdMeta(st) {
        return `T=${st.T.toFixed(1)}N · N_B=${st.N.toFixed(1)}N · f=${Math.abs(st.f).toFixed(1)}N`;
      },
      getChartSeries(p, mode) {
        const pts = [];
        for (let i = 0; i <= 60; i++) {
          const t = (this.duration * i) / 60;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? Math.abs(st.v) : Math.abs(st.x) });
        }
        return { pts, label: mode === 'v' ? '速率-时间 (|v|-t) 曲线' : '位移-时间 (|x|-t) 曲线', unit: mode === 'v' ? 'm/s' : 'm' };
      },
      drawScene(canvas, p, t, st) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const baseY = h - 30;
        const apexX = w * 0.66;
        const run = Math.min(w * 0.5, 250);
        const rise = Math.min(h - 74, run * Math.tan(st.rad));
        const realRun = rise / Math.tan(st.rad);
        const leftX = apexX - realRun;
        const apexY = baseY - rise;
        const pR = 14;
        const pX = apexX + pR * 0.55;
        const pY = apexY - pR * 0.55;

        // 地面与斜面体
        ctx.strokeStyle = '#cbd5d2';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(16, baseY);
        ctx.lineTo(w - 16, baseY);
        ctx.stroke();

        ctx.fillStyle = '#e0f0eb';
        ctx.beginPath();
        ctx.moveTo(leftX, baseY);
        ctx.lineTo(apexX, apexY);
        ctx.lineTo(apexX, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // 滑块位置
        const slopeLen = Math.hypot(realRun, rise);
        const maxD = Math.max(4, 0.5 * Math.abs(st.a) * this.duration * this.duration);
        const shiftPx = clamp((st.x / maxD) * Math.min(60, slopeLen * 0.3), -slopeLen * 0.3, slopeLen * 0.3);
        const ux = Math.cos(st.rad);
        const uy = -Math.sin(st.rad); // 沿斜面向上
        const nx = -Math.sin(st.rad);
        const ny = -Math.cos(st.rad); // 垂直斜面向上
        const midSlope = slopeLen * 0.48 + shiftPx;
        const bContactX = leftX + ux * midSlope;
        const bContactY = baseY + uy * midSlope;
        const bCx = bContactX + nx * 14;
        const bCy = bContactY + ny * 14;

        // 悬物 A 位置
        const aX = pX + pR;
        const aY = clamp(pY + 56 + shiftPx, pY + 24, baseY - 34);

        // 轻绳
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(bCx, bCy);
        ctx.lineTo(pX + nx * pR, pY + ny * pR);
        ctx.arc(pX, pY, pR, Math.atan2(ny, nx), 0, false);
        ctx.lineTo(aX, aY);
        ctx.stroke();

        // 定滑轮
        ctx.fillStyle = '#dff0ea';
        ctx.strokeStyle = '#0f6252';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(pX, pY, pR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 斜面物块 B
        ctx.save();
        ctx.translate(bCx, bCy);
        ctx.rotate(-st.rad);
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.roundRect(-22, -13, 44, 26, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`B ${p.mB}kg`, 0, 0);
        ctx.restore();

        // 悬物 A
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.roundRect(aX - 18, aY, 36, 28, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`A ${p.mA}kg`, aX, aY + 14);

        ctx.fillStyle = '#0f6252';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`θ=${p.theta}°`, leftX + 26, baseY - 10);
      },
      drawFbd(canvas, p, st, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const midX = w * 0.36;
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.14)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(midX, 16);
        ctx.lineTo(midX, h - 16);
        ctx.stroke();
        ctx.setLineDash([]);

        // A
        const ax = midX * 0.52;
        const ay = h * 0.54;
        const scA = 62 / Math.max(st.GA, st.T, 1);
        drawVectorLabel(ctx, '物体 A', ax, 20, '#2563eb', 'center');
        drawArrow(ctx, ax, ay, ax, ay - st.T * scA, '#059669', 2.6);
        drawVectorLabel(ctx, `T`, ax + 6, ay - st.T * scA, '#059669');
        drawArrow(ctx, ax, ay, ax, ay + st.GA * scA, '#dc2626', 2.6);
        drawVectorLabel(ctx, `GA`, ax + 6, ay + st.GA * scA, '#dc2626');
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(ax, ay, 5, 0, Math.PI * 2);
        ctx.fill();

        // B
        const bx = midX + (w - midX) * 0.5;
        const by = h * 0.54;
        const scB = 64 / Math.max(st.GB, st.T, 1);
        const ux = Math.cos(st.rad);
        const uy = -Math.sin(st.rad);
        const nx = -Math.sin(st.rad);
        const ny = -Math.cos(st.rad);
        drawVectorLabel(ctx, '物体 B（斜面）', bx, 20, '#0f6252', 'center');
        if (showDecompose) {
          drawArrow(ctx, bx, by, bx - ux * st.GBx * scB, by - uy * st.GBx * scB, 'rgba(220,38,38,0.5)', 1.6, true);
          drawArrow(ctx, bx, by, bx - nx * st.GBy * scB, by - ny * st.GBy * scB, 'rgba(220,38,38,0.5)', 1.6, true);
        }
        drawArrow(ctx, bx, by, bx, by + st.GB * scB, '#dc2626', 2.6);
        drawVectorLabel(ctx, 'GB', bx + 6, by + st.GB * scB, '#dc2626');
        drawArrow(ctx, bx, by, bx + nx * st.N * scB, by + ny * st.N * scB, '#2563eb', 2.6);
        drawVectorLabel(ctx, 'N', bx + nx * st.N * scB - 8, by + ny * st.N * scB, '#2563eb', 'right');
        drawArrow(ctx, bx, by, bx + ux * st.T * scB, by + uy * st.T * scB, '#059669', 2.6);
        drawVectorLabel(ctx, 'T', bx + ux * st.T * scB + 6, by + uy * st.T * scB, '#059669');
        if (Math.abs(st.f) > 0.1) {
          const sign = st.f > 0 ? -1 : 1;
          const fl = Math.max(18, Math.abs(st.f) * scB);
          drawArrow(ctx, bx, by, bx + sign * ux * fl, by + sign * uy * fl, '#d97706', 2.3);
          drawVectorLabel(ctx, 'f', bx + sign * ux * (fl + 8), by + sign * uy * (fl + 8) + 8, '#d97706');
        }
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    stacked_blocks: {
      id: 'stacked_blocks',
      shortName: '叠块/板块双体',
      title: '组合积木 · 叠块双体（共速 ↔ 相对滑动）',
      duration: 3.0,
      hasDecompose: false,
      paramsTip: '拉下方木板 B 时，自动计算临界拉力 F临；超过 F临 后上物块 A 与下木板 B 发生相对滑动',
      stagePresets: [
        { label: '共同加速（未打滑）', params: { mA: 2, mB: 4, F: 15, mu1: 0.3, mu2: 0.1, g: 10 } },
        { label: '发生相对滑动（打滑）', params: { mA: 2, mB: 4, F: 32, mu1: 0.3, mu2: 0.1, g: 10 } },
      ],
      samples: [
        {
          text: '光滑或粗糙水平面上（μ2=0.1）放有质量 4 kg 的长木板 B，其上叠放质量 2 kg 的物块 A（A、B 间动摩擦因数 μ1=0.3）。用 32 N 水平拉力拉木板 B，g=10m/s²，判断是否相对滑动并求各自加速度。',
          params: { topology: 'stacked_blocks', mA: 2, mB: 4, F: 32, mu1: 0.3, mu2: 0.1, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'mA', label: '上物块 mA (kg)', min: 0.5, max: 20, step: 0.5, default: 2 },
        { key: 'mB', label: '下木板 mB (kg)', min: 0.5, max: 30, step: 0.5, default: 4 },
        { key: 'F', label: '拉B外力 F (N)', min: 0, max: 80, step: 1, default: 32 },
        { key: 'mu1', label: 'AB间摩擦 μ1', min: 0, max: 0.8, step: 0.02, default: 0.3 },
        { key: 'mu2', label: '地面摩擦 μ2', min: 0, max: 0.6, step: 0.02, default: 0.1 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          topology: 'stacked_blocks',
          mA: clamp(pickNum(p, ['mA', 'm1', 'm'], 2), 0.1, 500),
          mB: clamp(pickNum(p, ['mB', 'm2', 'M'], 4), 0.1, 500),
          F: clamp(pickNum(p, ['F'], 32), 0, 5000),
          mu1: clamp(pickNum(p, ['mu1', 'muAB', 'mu'], 0.3), 0, 1.2),
          mu2: clamp(pickNum(p, ['mu2', 'muGround'], 0.1), 0, 1.2),
          g: clamp(pickNum(p, ['g'], 10), 1, 20),
        };
      },
      getBlocks(p) {
        return [
          `地形：粗糙水平面(μ2=${p.mu2})`,
          `物体：上块A(${p.mA}kg) + 下板B(${p.mB}kg)`,
          `连接：叠放摩擦接触面(μ1=${p.mu1})`,
          `外力：水平拉B F=${p.F}N`,
        ];
      },
      compute(p, t) {
        const GA = p.mA * p.g;
        const GB = p.mB * p.g;
        const N1 = GA;
        const N2 = GA + GB;
        const f1Max = p.mu1 * N1;
        const f2Max = p.mu2 * N2;
        const aMaxA = p.mu1 * p.g;
        const FCrit = (p.mA + p.mB) * aMaxA + f2Max;

        let aA = 0, aB = 0, f1 = 0, f2 = 0, slipping = false, moving = false;
        if (p.F <= f2Max + 1e-4) {
          moving = false;
          f2 = p.F;
        } else if (p.F <= FCrit + 1e-4) {
          moving = true;
          slipping = false;
          f2 = f2Max;
          aA = aB = (p.F - f2Max) / (p.mA + p.mB);
          f1 = p.mA * aA;
        } else {
          moving = true;
          slipping = true;
          f2 = f2Max;
          f1 = f1Max;
          aA = f1Max / p.mA;
          aB = (p.F - f1Max - f2Max) / p.mB;
        }
        return {
          GA, GB, N1, N2, f1, f2, f1Max, f2Max, FCrit, aA, aB, slipping, moving,
          vA: aA * t, vB: aB * t, xA: 0.5 * aA * t * t, xB: 0.5 * aB * t * t,
        };
      },
      getKpis(st) {
        return [
          { label: '上块加速度 aA', value: st.aA.toFixed(2), unit: 'm/s²' },
          { label: '下板加速度 aB', value: st.aB.toFixed(2), unit: 'm/s²' },
          { label: '临界拉力 F临', value: st.FCrit.toFixed(1), unit: 'N' },
          { label: '相对位移 Δx', value: Math.max(0, st.xB - st.xA).toFixed(2), unit: 'm' },
        ];
      },
      getFormula(p, st) {
        return {
          main: `临界打滑拉力 F_临 = (m_A + m_B)μ_1 g + μ_2(m_A + m_B)g = ${st.FCrit.toFixed(1)} N`,
          sub: st.slipping
            ? `F > F_临，发生相对滑动：a_A = μ_1 g = ${st.aA.toFixed(2)} m/s^2，a_B = ${st.aB.toFixed(2)} m/s^2。`
            : st.moving
            ? `F ≤ F_临，A 与 B 相对静止共同加速：a_A = a_B = ${st.aA.toFixed(2)} m/s^2，静摩擦力 f_1 = ${st.f1.toFixed(1)} N。`
            : `F ≤ f_{2max} (${st.f2Max.toFixed(1)} N)，整体保持静止。`,
        };
      },
      getThinkingSteps(p, st) {
        return [
          {
            title: '1. 求上物块 A 能获得的最大加速度',
            hint: 'A 在水平方向仅靠 B 给它的摩擦力提供动力，最大加速度 a_{Amax} = μ_1 g。',
            result: `f_{1max} = μ_1 m_A g = ${st.f1Max.toFixed(1)} N，a_{Amax} = ${(p.mu1 * p.g).toFixed(2)} m/s^2。`,
          },
          {
            title: '2. 求临界打滑拉力 F_临',
            hint: '当整体以 a_{Amax} 刚好共速加速时，F_临 − μ_2(m_A + m_B)g = (m_A + m_B)a_{Amax}。',
            result: `F_临 = ${st.FCrit.toFixed(1)} N（当前 F = ${p.F} N，判定：${st.slipping ? '相对滑动' : st.moving ? '共速加速' : '整体静止'}）。`,
          },
          {
            title: '3. 隔离法求解各自加速度',
            hint: '若发生滑动，A、B 间按滑动摩擦力 f_1 = μ_1 m_A g 分别列式。',
            result: `a_A = ${st.aA.toFixed(2)} m/s^2，a_B = ${st.aB.toFixed(2)} m/s^2，AB 间摩擦力 f_1 = ${st.f1.toFixed(1)} N。`,
          },
        ];
      },
      getSceneMeta(st) {
        return st.slipping ? '发生相对滑动（B 快于 A）' : st.moving ? '相对静止 · 共同加速' : '静摩擦平衡';
      },
      getFbdMeta(st) {
        return `AB内力 f1=${st.f1.toFixed(1)}N · 地面 f2=${st.f2.toFixed(1)}N`;
      },
      getChartSeries(p, mode) {
        const pts = [];
        for (let i = 0; i <= 60; i++) {
          const t = (this.duration * i) / 60;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.vB : st.vA });
        }
        return { pts, label: mode === 'v' ? '下木板速度 (vB-t) 曲线' : '上物块速度 (vA-t) 曲线', unit: 'm/s' };
      },
      drawScene(canvas, p, t, st) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const floorY = h - 44;
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(20, floorY);
        ctx.lineTo(w - 20, floorY);
        ctx.stroke();

        const maxD = Math.max(8, 0.5 * Math.max(st.aB, 1) * this.duration * this.duration * 1.15);
        const startX = 90;
        const usable = w - 240;
        const bX = startX + Math.min(usable, (st.xB / maxD) * usable);
        const aX = startX + Math.min(usable, (st.xA / maxD) * usable);
        const bW = 112, bH = 26;
        const aW = 48, aH = 28;

        // 下木板 B
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.roundRect(bX - bW / 2, floorY - bH, bW, bH, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`木板 B (${p.mB}kg)`, bX, floorY - bH / 2);

        // 上物块 A
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.roundRect(aX - aW / 2, floorY - bH - aH, aW, aH, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`A ${p.mA}kg`, aX, floorY - bH - aH / 2);

        // 拉力 F
        if (p.F > 0.1) {
          const fl = clamp(24 + p.F * 1.2, 26, 80);
          drawArrow(ctx, bX + bW / 2, floorY - bH / 2, bX + bW / 2 + fl, floorY - bH / 2, '#d97706', 2.8);
          drawVectorLabel(ctx, `F=${p.F}N`, bX + bW / 2 + fl + 6, floorY - bH / 2, '#d97706');
        }
      },
      drawFbd(canvas, p, st) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const midX = w * 0.45;
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.14)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(midX, 16);
        ctx.lineTo(midX, h - 16);
        ctx.stroke();
        ctx.setLineDash([]);

        // A
        const ax = midX * 0.5, ay = h * 0.54;
        const sc = 56 / Math.max(st.N2, p.F, 1);
        drawVectorLabel(ctx, '上块 A', ax, 20, '#2563eb', 'center');
        drawArrow(ctx, ax, ay, ax, ay + st.GA * sc, '#dc2626', 2.5);
        drawArrow(ctx, ax, ay, ax, ay - st.N1 * sc, '#2563eb', 2.5);
        if (st.f1 > 0.1) {
          const fl = Math.max(18, st.f1 * sc);
          drawArrow(ctx, ax, ay, ax + fl, ay, '#059669', 2.6);
          drawVectorLabel(ctx, `f1=${st.f1.toFixed(1)}`, ax + fl + 4, ay - 10, '#059669');
        }
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(ax, ay, 5, 0, Math.PI * 2);
        ctx.fill();

        // B
        const bx = midX + (w - midX) * 0.5, by = h * 0.54;
        drawVectorLabel(ctx, '下板 B', bx, 20, '#0f6252', 'center');
        drawArrow(ctx, bx, by, bx, by + st.N2 * sc, '#dc2626', 2.5);
        drawArrow(ctx, bx, by, bx, by - st.N2 * sc, '#2563eb', 2.5);
        if (p.F > 0.1) {
          const fl = Math.max(20, p.F * sc);
          drawArrow(ctx, bx, by, bx + fl, by, '#d97706', 2.6);
          drawVectorLabel(ctx, 'F', bx + fl + 4, by - 10, '#d97706');
        }
        if (st.f1 > 0.1) {
          drawArrow(ctx, bx, by - 4, bx - Math.max(16, st.f1 * sc), by - 4, '#059669', 2.3);
          drawVectorLabel(ctx, "f1'", bx - Math.max(16, st.f1 * sc) - 4, by - 14, '#059669', 'right');
        }
        if (st.f2 > 0.1) {
          drawArrow(ctx, bx, by + 6, bx - Math.max(16, st.f2 * sc), by + 6, '#0d9488', 2.3);
          drawVectorLabel(ctx, 'f2', bx - Math.max(16, st.f2 * sc) - 4, by + 16, '#0d9488', 'right');
        }
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },

    incline_spring: {
      id: 'incline_spring',
      shortName: '斜面+弹簧振子',
      title: '组合积木 · 斜面弹簧滑块系统',
      duration: 4.0,
      hasDecompose: true,
      paramsTip: '光滑斜面时滑块围绕平衡压缩点 x_平 = mg sinθ / k 做简谐振动；加入摩擦 μ 可观察阻尼衰减',
      stagePresets: [
        { label: '光滑斜面简谐振动', params: { m: 2, theta: 30, k: 50, x0: 0.4, mu: 0, g: 10 } },
        { label: '粗糙斜面阻尼衰减', params: { m: 2, theta: 30, k: 50, x0: 0.4, mu: 0.12, g: 10 } },
      ],
      samples: [
        {
          text: '倾角 30° 的斜面上固定劲度系数 k=50 N/m 的轻弹簧，将质量 2 kg 的滑块把弹簧压缩 0.4 m 后静止释放（μ=0），g=10m/s²，求平衡位置及最大速度。',
          params: { topology: 'incline_spring', m: 2, theta: 30, k: 50, x0: 0.4, mu: 0, g: 10 },
        },
      ],
      paramDefs: [
        { key: 'm', label: '质量 m (kg)', min: 0.5, max: 10, step: 0.5, default: 2 },
        { key: 'theta', label: '倾角 θ (°)', min: 10, max: 60, step: 1, default: 30 },
        { key: 'k', label: '劲度系数 k', min: 10, max: 200, step: 5, default: 50 },
        { key: 'x0', label: '初压缩量 x0 (m)', min: 0.1, max: 0.8, step: 0.05, default: 0.4 },
        { key: 'mu', label: '斜面摩擦 μ', min: 0, max: 0.4, step: 0.02, default: 0 },
        { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
      ],
      normalizeParams(p) {
        return {
          topology: 'incline_spring',
          m: clamp(pickNum(p, ['m', 'mA'], 2), 0.1, 100),
          theta: clamp(pickNum(p, ['theta', 'angle'], 30), 5, 70),
          k: clamp(pickNum(p, ['k'], 50), 2, 2000),
          x0: clamp(pickNum(p, ['x0', 'A'], 0.4), 0.05, 3),
          mu: clamp(pickNum(p, ['mu', 'muK'], 0), 0, 1),
          g: clamp(pickNum(p, ['g'], 10), 1, 20),
        };
      },
      getBlocks(p) {
        return [
          `地形：斜面(θ=${p.theta}°, μ=${p.mu})`,
          `物体：滑块(${p.m}kg)`,
          `连接：底端挡板 + 轻弹簧(k=${p.k}N/m)`,
        ];
      },
      compute(p, t) {
        const rad = p.theta * DEG2RAD;
        const G = p.m * p.g;
        const Gx = G * Math.sin(rad);
        const Gy = G * Math.cos(rad);
        const N = Gy;
        const fMax = p.mu * N;
        const xEq = Gx / p.k; // 平衡点相对原长的压缩量（向上为正坐标，原长 s=0，压缩为 s=-x0）
        // 数值小步长积分（dt=0.005s），同时精确支持无摩擦简谐与有摩擦阻尼停振
        const dt = 0.005;
        const steps = Math.round(t / dt);
        let s = -p.x0; // 相对弹簧原长位移，沿斜面向上为正
        let v = 0;
        let a = 0;
        let f = 0;
        for (let i = 0; i <= steps; i++) {
          const Fspr = -p.k * s; // 压缩(s<0)时弹力沿斜面向上(>0)
          const FnoFric = Fspr - Gx;
          if (Math.abs(v) < 1e-4) {
            if (Math.abs(FnoFric) <= fMax) {
              f = -FnoFric;
              a = 0;
              v = 0;
            } else {
              f = -Math.sign(FnoFric) * fMax;
              a = (FnoFric + f) / p.m;
            }
          } else {
            f = -Math.sign(v) * fMax;
            a = (FnoFric + f) / p.m;
          }
          if (i < steps) {
            const vNext = v + a * dt;
            if (v !== 0 && v * vNext < 0 && Math.abs(FnoFric) <= fMax) {
              v = 0;
            } else {
              v = vNext;
            }
            s += v * dt;
          }
        }
        const Fspr = -p.k * s;
        const omega = Math.sqrt(p.k / p.m);
        const T = (2 * Math.PI) / omega;
        return { G, Gx, Gy, N, f, Fspr, a, v, s, xEq, omega, T, rad };
      },
      getKpis(st) {
        return [
          { label: '相对原长 s', value: st.s.toFixed(3), unit: 'm' },
          { label: '瞬时速度 v', value: st.v.toFixed(2), unit: 'm/s' },
          { label: '弹簧弹力 F弹', value: st.Fspr.toFixed(1), unit: 'N' },
          { label: '平衡压缩 x平', value: st.xEq.toFixed(3), unit: 'm' },
        ];
      },
      getFormula(p, st) {
        return {
          main: `平衡点压缩量 x_平 = mg sinθ / k = ${st.xEq.toFixed(3)} m ｜ T = 2π√(m/k) = ${st.T.toFixed(2)} s`,
          sub: `当前弹力 F_弹 = ${st.Fspr.toFixed(1)} N，重力分力 G_x = ${st.Gx.toFixed(1)} N，加速度 a = ${st.a.toFixed(2)} m/s^2。`,
        };
      },
      getThinkingSteps(p, st) {
        return [
          {
            title: '1. 寻找速度最大的平衡位置',
            hint: '沿斜面合力为零处速度最大（光滑时 kx_平 = mg sinθ）。',
            result: `G_x = ${st.Gx.toFixed(1)} N → 平衡点压缩量 x_平 = ${st.xEq.toFixed(3)} m。`,
          },
          {
            title: '2. 计算简谐振幅与周期',
            hint: '初压缩量 x_0 与平衡点压缩量 x_平 的差值即为振幅 A = |x_0 − x_平|。',
            result: `A = ${Math.abs(p.x0 - st.xEq).toFixed(3)} m，固有周期 T = ${st.T.toFixed(2)} s。`,
          },
          {
            title: '3. 能量与摩擦影响分析',
            hint: '光滑时机械能（弹性势能+重力势能+动能）守恒；有摩擦时振幅逐周期衰减。',
            result: `初弹性势能 E_p0 = ${(0.5 * p.k * p.x0 * p.x0).toFixed(2)} J；当前速度 v = ${st.v.toFixed(2)} m/s。`,
          },
        ];
      },
      getSceneMeta(st) {
        return `平衡点 x平=${st.xEq.toFixed(2)}m · 周期 T=${st.T.toFixed(2)}s`;
      },
      getFbdMeta(st) {
        return `F弹=${st.Fspr.toFixed(1)}N · G=${st.G.toFixed(1)}N · N=${st.N.toFixed(1)}N`;
      },
      getDuration(p) {
        const T = (2 * Math.PI) / Math.sqrt(p.k / p.m);
        return Math.round(clamp(T * 2.5, 2.0, 16.0) * 10) / 10;
      },
      getChartSeries(p, mode) {
        const dur = this.getDuration(p);
        const pts = [];
        for (let i = 0; i <= 80; i++) {
          const t = (dur * i) / 80;
          const st = this.compute(p, t);
          pts.push({ t, y: mode === 'v' ? st.v : st.s });
        }
        return { pts, label: mode === 'v' ? '沿斜面速度 (v-t) 曲线' : '弹簧形变位置 (s-t) 曲线', unit: mode === 'v' ? 'm/s' : 'm' };
      },
      drawScene(canvas, p, t, st) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const baseY = h - 32;
        const maxRun = w - 110;
        const maxRise = h - 70;
        let run = maxRun;
        let rise = run * Math.tan(st.rad);
        if (rise > maxRise) {
          rise = maxRise;
          run = rise / Math.tan(st.rad);
        }
        const xLeft = (w - run) / 2;
        const xRight = xLeft + run;
        const yTop = baseY - rise;
        const slopeLen = Math.hypot(run, rise);

        ctx.fillStyle = '#e0f0eb';
        ctx.beginPath();
        ctx.moveTo(xLeft, baseY);
        ctx.lineTo(xRight, yTop);
        ctx.lineTo(xRight, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // 坐标系沿斜面向上
        ctx.save();
        ctx.translate(xLeft, baseY);
        ctx.rotate(-st.rad);

        // 底端挡板
        ctx.fillStyle = '#0f3d35';
        ctx.fillRect(0, -34, 8, 34);

        const natLenPx = slopeLen * 0.52;
        const pxPerM = Math.min(130, (slopeLen * 0.32) / Math.max(p.x0, 0.2));
        const blockDist = clamp(natLenPx + st.s * pxPerM, 34, slopeLen - 30);

        // 弹簧线圈
        const coils = 10;
        const sStart = 12;
        const sEnd = blockDist - 20;
        const step = (sEnd - sStart) / coils;
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(8, -14);
        ctx.lineTo(sStart, -14);
        for (let i = 0; i < coils; i++) {
          ctx.lineTo(sStart + i * step + step * 0.25, -23);
          ctx.lineTo(sStart + i * step + step * 0.75, -5);
          ctx.lineTo(sStart + (i + 1) * step, -14);
        }
        ctx.lineTo(blockDist - 18, -14);
        ctx.stroke();

        // 滑块
        ctx.fillStyle = '#0f6252';
        ctx.beginPath();
        ctx.roundRect(blockDist - 18, -28, 36, 28, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${p.m}kg`, blockDist, -14);
        ctx.restore();
      },
      drawFbd(canvas, p, st, showDecompose) {
        const { ctx, w, h } = setupHiDPICanvas(canvas);
        const cx = w / 2, cy = h / 2 + 4;
        const sc = 70 / Math.max(st.G, Math.abs(st.Fspr), 1);
        const ux = Math.cos(st.rad), uy = -Math.sin(st.rad);
        const nx = -Math.sin(st.rad), ny = -Math.cos(st.rad);

        if (showDecompose) {
          drawArrow(ctx, cx, cy, cx - ux * st.Gx * sc, cy - uy * st.Gx * sc, 'rgba(220,38,38,0.5)', 1.6, true);
          drawArrow(ctx, cx, cy, cx - nx * st.Gy * sc, cy - ny * st.Gy * sc, 'rgba(220,38,38,0.5)', 1.6, true);
        }
        drawArrow(ctx, cx, cy, cx, cy + st.G * sc, '#dc2626', 2.8);
        drawVectorLabel(ctx, `G(${st.G.toFixed(1)})`, cx + 8, cy + st.G * sc, '#dc2626');
        drawArrow(ctx, cx, cy, cx + nx * st.N * sc, cy + ny * st.N * sc, '#2563eb', 2.8);
        drawVectorLabel(ctx, `N(${st.N.toFixed(1)})`, cx + nx * st.N * sc - 6, cy + ny * st.N * sc, '#2563eb', 'right');
        if (Math.abs(st.Fspr) > 0.1) {
          const sign = Math.sign(st.Fspr);
          const fl = Math.max(18, Math.abs(st.Fspr) * sc);
          drawArrow(ctx, cx, cy, cx + sign * ux * fl, cy + sign * uy * fl, '#059669', 2.8);
          drawVectorLabel(ctx, `F弹`, cx + sign * ux * (fl + 8), cy + sign * uy * (fl + 8), '#059669');
        }
        ctx.fillStyle = '#132520';
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },
  };

  function getTopo(p) {
    const id = p && p.topology && TOPOLOGIES[p.topology] ? p.topology : 'table_pulley';
    return TOPOLOGIES[id];
  }

  // 注册为统一的 composite 模型，供 app.js 无缝调用
  const compositeModel = {
    id: 'composite',
    title: TOPOLOGIES.incline_pulley.title,
    duration: TOPOLOGIES.incline_pulley.duration,
    hasDecompose: true,
    paramsTip: TOPOLOGIES.incline_pulley.paramsTip,
    samples: TOPOLOGIES.incline_pulley.samples,
    paramDefs: TOPOLOGIES.incline_pulley.paramDefs,
    currentTopology: 'incline_pulley',
    setTopology(topoId) {
      const topo = TOPOLOGIES[topoId] || TOPOLOGIES.table_pulley;
      this.currentTopology = topo.id;
      this.title = topo.title;
      this.duration = topo.duration;
      this.hasDecompose = topo.hasDecompose;
      this.paramsTip = topo.paramsTip;
      this.samples = topo.samples;
      this.paramDefs = topo.paramDefs;
      return topo;
    },
    getBlocks(p) {
      return getTopo(p).getBlocks(p);
    },
    getStagePresets(p) {
      const topo = getTopo(p);
      if (typeof topo.getStagePresets === 'function') return topo.getStagePresets(p);
      return topo.stagePresets || [];
    },
    normalizeParams(p) {
      const topo = this.setTopology((p && p.topology) || this.currentTopology);
      return topo.normalizeParams(p || {});
    },
    getDuration(p) {
      const topo = getTopo(p || { topology: this.currentTopology });
      return typeof topo.getDuration === 'function' ? topo.getDuration(p) : topo.duration;
    },
    compute(p, t) {
      return getTopo(p).compute(p, t);
    },
    getKpis(st, p) {
      return getTopo(p || { topology: this.currentTopology }).getKpis(st);
    },
    getFormula(p, st) {
      return getTopo(p).getFormula(p, st);
    },
    getThinkingSteps(p, st) {
      return getTopo(p).getThinkingSteps(p, st);
    },
    getSceneMeta(st, p) {
      return getTopo(p || { topology: this.currentTopology }).getSceneMeta(st);
    },
    getFbdMeta(st, p) {
      return getTopo(p || { topology: this.currentTopology }).getFbdMeta(st);
    },
    getChartSeries(p, mode) {
      return getTopo(p).getChartSeries(p, mode);
    },
    drawScene(canvas, p, t, st, showDecompose) {
      return getTopo(p).drawScene(canvas, p, t, st, showDecompose);
    },
    drawFbd(canvas, p, st, showDecompose) {
      return getTopo(p).drawFbd(canvas, p, st, showDecompose);
    },
  };

  Lab.MODELS.composite = compositeModel;
  Lab.COMPOSITE_TOPOLOGIES = TOPOLOGIES;
})(window);
