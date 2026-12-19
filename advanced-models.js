/**
 * 知行 · 高中物理实验室 — 扩充高频物理模型库（advanced-models.js）
 * 严格遵循分层防重叠规范（Layer 1 地形/轨道 → Layer 2 物体 → Layer 3 矢量箭头 → Layer 4 LabelPlacer 标签）：
 * 1. pulley_table    — 水平桌面/地面 + 悬挂滑轮连接体（支持井深 h、摩擦 μ、斜拉/水平外力 F、仰角 θ、撤力 t切）
 * 2. conveyor        — 传送带模型（水平/倾斜、顺时针/逆时针、共速后自动判别 μ vs tanθ）
 * 3. plank           — 板块模型（滑块-木板双体、外力作用对象切换、相对速度与双摩擦力反向标注、双 v-t 曲线）
 * 4. vertical_circle — 竖直面圆周运动（轻绳/内轨 vs 轻杆/管道、最高点/最低点/任意角 θ、临界速度标注）
 * 5. orbit           — 卫星变轨 / 天体运动（轨道 1/2/3、近地点/远地点速度与加速度方向、点火变轨提示）
 */
(function (global) {
  const Lab = global.PhysicsLab;
  if (!Lab || !Lab.MODELS || !Lab.DrawUtils) return;

  const {
    DEG2RAD,
    clamp,
    pickNum,
    setupHiDPICanvas,
    drawArrow,
    drawAngleArc,
    LabelPlacer,
  } = Lab.DrawUtils;

  // =========================================================================
  // 1. 水平桌面/地面 + 悬挂式定滑轮（pulley_table）
  // =========================================================================
  Lab.MODELS.pulley_table = {
    id: 'pulley_table',
    title: '水平桌面/地面 + 悬挂滑轮',
    duration: 4.5,
    hasDecompose: true,
    paramsTip: '物体 B 在粗糙水平面受外力 F(θ) 拉动，经边缘定滑轮连接井内/悬空物体 A；支持匀速、加速与撤力多阶段',
    samples: [
      {
        text: '深为 h=8m 的枯井中有一质量为 m=40kg 的重物 A，通过轻绳跨过光滑的定滑轮与地面上质量为 M=80kg 的重物 B 相连。某人用与水平方向成 θ=53° 的力 F 拉重物 B，恰好使其匀速运动，重物 B 与地面之间的动摩擦因数为 μ=0.25，g 取 10 m/s²。',
        params: { m: 40, M: 80, F: 748.6, theta: 53, mu: 0.25, h: 8, tCut: 4.5, g: 10 },
      },
      {
        text: '若该人改用同样大小的力 F=750N 水平拉重物 B，并将井深 h=8m 中的重物 A（m=40kg）拉到井口，M=80kg，μ=0.25，g=10m/s²，求 B 的加速度及拉力作用的最短时间。',
        params: { m: 40, M: 80, F: 750, theta: 0, mu: 0.25, h: 8, tCut: 3.2, g: 10 },
      },
      {
        text: '粗糙水平桌面（μ=0.2）上放有质量 M=4kg 的木块 B，通过桌边定滑轮与悬挂的质量 m=2kg 的重物 A 相连（无外力 F=0），g=10m/s²，求加速度与绳张力。',
        params: { m: 2, M: 4, F: 0, theta: 0, mu: 0.2, h: 4, tCut: 4.5, g: 10 },
      },
    ],
    paramDefs: [
      { key: 'm', label: '悬物A质量 m (kg)', min: 0.5, max: 100, step: 0.5, default: 40 },
      { key: 'M', label: '地面B质量 M (kg)', min: 0.5, max: 120, step: 0.5, default: 80 },
      { key: 'F', label: '外拉力 F (N)', min: 0, max: 1200, step: 1, default: 748.6 },
      { key: 'theta', label: '拉力倾角 θ (°)', min: 0, max: 65, step: 1, default: 53 },
      { key: 'mu', label: '动摩擦因数 μ', min: 0, max: 0.8, step: 0.01, default: 0.25 },
      { key: 'h', label: '井深/高度 h (m)', min: 1, max: 30, step: 0.5, default: 8 },
      { key: 'tCut', label: '撤力时刻 t切 (s)', min: 0.5, max: 4.5, step: 0.1, default: 4.5 },
      { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
    ],
    getSubControls(p) {
      const rad = p.theta * DEG2RAD;
      const rad53 = 53 * DEG2RAD;
      const Funi = Math.round(((p.m * p.g + p.mu * p.M * p.g) / (Math.cos(rad53) + p.mu * Math.sin(rad53))) * 10) / 10;
      const Fwork = p.F > 1 ? p.F : Funi;
      const a1 = (Fwork - p.mu * p.M * p.g - p.m * p.g) / (p.m + p.M);
      const absA2 = (p.m * p.g + p.mu * p.M * p.g) / (p.m + p.M);
      const tMin = a1 > 1e-4 ? Math.round(Math.sqrt((2 * p.h) / (a1 * (1 + a1 / absA2))) * 100) / 100 : this.duration;
      return {
        label: '滑轮结构 / 工况切换',
        switches: [
          { label: '竖直悬挂式（阿特伍德机）', active: false, action: 'switch_model', target: 'pulley' },
          { label: '水平桌面/地面 + 悬挂式', active: true, action: 'switch_model', target: 'pulley_table' },
        ],
        presets: [
          { label: `① 斜拉匀速 (θ=${p.theta || 53}°, F=${Math.round(((p.m * p.g + p.mu * p.M * p.g) / (Math.cos(rad || rad53) + p.mu * Math.sin(rad || rad53))) * 10) / 10}N)`, params: { F: Math.round(((p.m * p.g + p.mu * p.M * p.g) / (Math.cos(rad || rad53) + p.mu * Math.sin(rad || rad53))) * 10) / 10, theta: p.theta || 53, tCut: this.duration } },
          { label: `② 水平拉加速 (θ=0°, F=${Fwork}N)`, params: { F: Fwork, theta: 0, tCut: this.duration } },
          { label: `③ 最短撤力到井口 (t切=${tMin}s)`, params: { F: Fwork, theta: 0, tCut: tMin } },
        ],
      };
    },
    normalizeParams(p) {
      return {
        m: clamp(pickNum(p, ['m', 'mA', 'm1'], 40), 0.1, 1000),
        M: clamp(pickNum(p, ['M', 'mB', 'm2'], 80), 0.1, 1000),
        F: clamp(pickNum(p, ['F', 'force'], 748.6), 0, 20000),
        theta: clamp(pickNum(p, ['theta', 'alpha', 'angle'], 53), 0, 75),
        mu: clamp(pickNum(p, ['mu', 'muK', 'muS'], 0.25), 0, 1.2),
        h: clamp(pickNum(p, ['h', 'h0', 'depth'], 8), 0.5, 200),
        tCut: clamp(pickNum(p, ['tCut', 't1', 'cutTime'], 4.5), 0.2, 10),
        g: clamp(pickNum(p, ['g'], 10), 1, 20),
      };
    },
    compute(p, t) {
      const rad = p.theta * DEG2RAD;
      const GA = p.m * p.g;
      const GB = p.M * p.g;
      const Mtot = p.m + p.M;
      const Fx = p.F * Math.cos(rad);
      const Fy = p.F * Math.sin(rad);
      const N1 = Math.max(0, GB - Fy);
      const fMax1 = p.mu * N1;
      const denom = Math.cos(rad) + p.mu * Math.sin(rad);
      const FUniform = denom > 1e-4 ? (GA + p.mu * GB) / denom : 0;

      // 阶段1：0 <= t <= tCut（规定 B 向右 / A 向上为正方向）
      let a1 = 0, f1 = 0, mode1 = 'equilibrium';
      const drive1 = Fx - GA;
      if (drive1 > fMax1 + 0.05) {
        mode1 = 'right';
        f1 = fMax1;
        a1 = (drive1 - f1) / Mtot;
      } else if (drive1 < -fMax1 - 0.05) {
        mode1 = 'left';
        f1 = -fMax1;
        a1 = (drive1 + fMax1) / Mtot;
      } else {
        mode1 = 'equilibrium';
        f1 = drive1;
        a1 = 0;
      }

      const N2 = GB;
      const fMax2 = p.mu * N2;
      const a2Decel = -(GA + fMax2) / Mtot;
      const a2Left = GA > fMax2 + 1e-4 ? -(GA - fMax2) / Mtot : 0;
      let tMinCut = null;
      if (a1 > 1e-4) {
        tMinCut = Math.sqrt((2 * p.h) / (a1 * (1 + a1 / Math.abs(a2Decel))));
      }

      const tCut = Math.max(0.01, p.tCut);
      const hasCut = t > tCut && p.F > 0;
      let x = 0, v = 0, a = a1, activeF = p.F, N = N1, f = f1;
      let stageLabel = '外力作用阶段';

      if (!hasCut) {
        if (mode1 === 'equilibrium' && p.F > 1 && Math.abs(p.F - FUniform) <= 2.5) {
          // 恰好匀速运动展示：以温和演示速度匀速上升
          const vDemo = 1.2;
          v = vDemo;
          x = vDemo * t;
          a = 0;
          stageLabel = '受力平衡 · 恰好匀速运动';
        } else {
          x = 0.5 * a1 * t * t;
          v = a1 * t;
          a = a1;
          stageLabel = mode1 === 'equilibrium' ? '静摩擦平衡' : mode1 === 'left' ? 'A 下降拉动 B 向左' : '外力加速上升';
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
            x = xCut + vCut * tStop + 0.5 * a2Decel * tStop * tStop;
            v = 0;
            a = 0;
            f = Math.min(GA, fMax2);
            stageLabel = x >= p.h - 0.06 ? '恰好到达井口！' : '已停下（未达井口）';
          }
        } else {
          x = xCut + vCut * dt + 0.5 * a2Left * dt * dt;
          v = vCut + a2Left * dt;
          a = a2Left;
          f = a2Left < 0 ? -fMax2 : -GA;
          stageLabel = '撤去外力';
        }
      }

      let reachedTop = false;
      if (x >= p.h) {
        x = p.h;
        reachedTop = true;
        if (stageLabel !== '恰好到达井口！') stageLabel = '重物 A 已到达井口';
      }
      let maxReach = 0;
      if (a1 > 1e-4) {
        const xCut = 0.5 * a1 * tCut * tCut;
        const vCut = a1 * tCut;
        maxReach = xCut + (vCut * vCut) / (2 * Math.abs(a2Decel));
      }
      const T = Math.max(0, p.m * (p.g + a));
      return {
        GA, GB, Fx, Fy, N, f, T, a, a1, a2Decel, v, x, rad, activeF,
        FUniform, tMinCut, maxReach, reachedTop, hasCut, stageLabel, mode1,
      };
    },
    getKpis(st) {
      return [
        { label: '加速度 a', value: st.a.toFixed(2), unit: 'm/s²' },
        { label: '绳中张力 T', value: st.T.toFixed(1), unit: 'N' },
        { label: '地面支持力 N', value: st.N.toFixed(1), unit: 'N' },
        { label: '上升位移 x', value: st.x.toFixed(2), unit: 'm' },
      ];
    },
    getFormula(p, st) {
      const minStr = st.tMinCut != null ? `最短撤力时间 t_切 = ${st.tMinCut.toFixed(2)} s` : `当前匀速临界拉力 F = ${st.FUniform.toFixed(1)} N`;
      return {
        main: `匀速条件：F(cosθ + μsinθ) = mg + μMg → F = ${st.FUniform.toFixed(1)} N`,
        sub: `N = Mg − F sinθ = ${st.N.toFixed(1)} N，f = ${Math.abs(st.f).toFixed(1)} N，T = ${st.T.toFixed(1)} N；${minStr}。`,
      };
    },
    getThinkingSteps(p, st) {
      return [
        {
          title: '1. 识别组合拓扑：水平面 + 边缘定滑轮 + 竖直悬物',
          hint: '重物 A（m）在竖直井内受重力和绳张力；重物 B（M）在粗糙水平面受重力、支持力、绳张力、摩擦力和斜向/水平外力 F。',
          result: `m = ${p.m} kg (G_A=${st.GA.toFixed(1)}N)，M = ${p.M} kg (G_B=${st.GB.toFixed(1)}N)，μ = ${p.mu}，θ = ${p.theta}°，h = ${p.h} m。`,
        },
        {
          title: '2. 求解匀速拉动所需拉力 F',
          hint: '匀速时 T = mg，竖直平衡 N = Mg − F sinθ，水平平衡 F cosθ = T + μN。',
          result: `解得 F = (mg + μMg)/(cosθ + μsinθ) = ${st.FUniform.toFixed(1)} N（按考试常用 sin53°=0.8, cos53°=0.6 约为 750 N）。`,
        },
        {
          title: '3. 整体法求加速阶段加速度',
          hint: '沿绳方向列整体牛顿第二定律：F cosθ − μ(Mg − F sinθ) − mg = (m + M)a_1。',
          result: `当前设置下 a_1 = ${st.a1.toFixed(2)} m/s^2，绳张力 T = m(g + a_1) = ${(p.m * (p.g + st.a1)).toFixed(1)} N。`,
        },
        {
          title: '4. 撤去外力后的匀减速与最短作用时间',
          hint: '撤力后 |a_2| = (mg + μMg)/(m + M)，由 x_1 + x_2 = h 可求出到达井口的最短时间。',
          result: `|a_2| = ${Math.abs(st.a2Decel).toFixed(2)} m/s^2；${st.tMinCut != null ? `最短撤力时间 t_切 = ${st.tMinCut.toFixed(2)} s（最大上升 ${st.maxReach.toFixed(2)} m）。` : '切换至「② 水平拉加速」或「③ 最短撤力」可演示撤力减速过程。'}`,
        },
      ];
    },
    getSceneMeta(st) {
      return `${st.stageLabel} · x=${st.x.toFixed(2)}m`;
    },
    getFbdMeta(st) {
      return `A/B 隔离受力 · T=${st.T.toFixed(0)}N · N=${st.N.toFixed(0)}N`;
    },
    getDuration(p) {
      const st0 = this.compute(p, 0);
      if (st0.mode1 === 'equilibrium' && p.F > 1 && Math.abs(p.F - st0.FUniform) <= 2.5) {
        return Math.round(clamp(p.h / 1.2 + 0.3, 2.5, 20.0) * 10) / 10;
      }
      if (st0.a1 > 1e-4) {
        const tCut = Math.max(0.2, p.tCut);
        const xCut = 0.5 * st0.a1 * tCut * tCut;
        if (xCut >= p.h) {
          return Math.round(clamp(Math.sqrt((2 * p.h) / st0.a1) + 0.4, 2.0, 20.0) * 10) / 10;
        }
        const vCut = st0.a1 * tCut;
        const tStop = tCut + vCut / Math.abs(st0.a2Decel);
        return Math.round(clamp(tStop + 0.4, 2.5, 20.0) * 10) / 10;
      }
      if (st0.a1 < -1e-4) {
        return Math.round(clamp(Math.sqrt((2 * p.h) / Math.abs(st0.a1)) + 0.4, 2.0, 15.0) * 10) / 10;
      }
      return 4.0;
    },
    getChartSeries(p, mode) {
      const dur = this.getDuration(p);
      const pts = [];
      for (let i = 0; i <= 90; i++) {
        const t = (dur * i) / 90;
        const st = this.compute(p, t);
        pts.push({ t, y: mode === 'v' ? st.v : st.x });
      }
      return {
        pts,
        label: mode === 'v' ? '速度-时间 (v-t) 曲线' : '上升高度/位移 (x-t) 曲线',
        unit: mode === 'v' ? 'm/s' : 'm',
      };
    },
    drawScene(canvas, p, t, st, showDecompose, viewOpts = {}) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 8);
      const showForces = viewOpts.showForces !== false;

      // Layer 1: 枯井、粗糙水平面与辅助线
      const groundY = h * 0.46;
      const wellLeft = 36;
      const wellRight = Math.min(152, w * 0.28);
      const wellBottom = h - 20;
      const pulleyR = 14;
      const pulleyX = wellRight;
      const pulleyY = groundY - pulleyR;

      ctx.fillStyle = '#e7f1ee';
      ctx.fillRect(14, groundY, wellLeft - 14, wellBottom - groundY + 6);
      ctx.fillRect(wellRight, groundY, w - wellRight - 14, wellBottom - groundY + 6);
      ctx.fillStyle = '#fbfdfc';
      ctx.fillRect(wellLeft, groundY, wellRight - wellLeft, wellBottom - groundY);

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

      ctx.strokeStyle = 'rgba(15, 61, 53, 0.22)';
      ctx.lineWidth = 1.2;
      for (let gx = wellRight + 16; gx < w - 22; gx += 16) {
        ctx.beginPath();
        ctx.moveTo(gx, groundY);
        ctx.lineTo(gx - 7, groundY + 9);
        ctx.stroke();
      }

      // 井深标尺
      ctx.save();
      ctx.strokeStyle = '#0f6252';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(wellLeft + 12, groundY + 4);
      ctx.lineTo(wellLeft + 12, wellBottom - 4);
      ctx.stroke();
      ctx.restore();
      placer.add(`h=${p.h}m`, wellLeft + 16, (groundY + wellBottom) / 2, '#0f6252', 'left', true, 11);

      // Layer 2: 绳子、定滑轮、物块 A 与物块 B
      const aRopeX = pulleyX - pulleyR;
      const wellDepthPx = Math.max(30, wellBottom - groundY - 34);
      const frac = clamp(st.x / Math.max(p.h, 0.5), -0.15, 1.0);
      const aW = 42, aH = 26;
      const aBottomY = wellBottom - 6 - frac * wellDepthPx;
      const aTopY = aBottomY - aH;

      const bW = 58, bH = 34;
      const bStartX = wellRight + 80;
      const bTravelPx = Math.max(60, w - wellRight - 225);
      const bCx = clamp(bStartX + frac * bTravelPx, wellRight + 48, w - 95);
      const bLeft = bCx - bW / 2;
      const bTop = groundY - bH;
      const ropeY = pulleyY - pulleyR;

      if (bCx > bStartX + 2) {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(bStartX, groundY);
        ctx.lineTo(bCx, groundY);
        ctx.stroke();
      }

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(aRopeX, aTopY);
      ctx.lineTo(aRopeX, pulleyY);
      ctx.arc(pulleyX, pulleyY, pulleyR, Math.PI, -Math.PI / 2, false);
      ctx.lineTo(bLeft, ropeY);
      ctx.stroke();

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

      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.roundRect(aRopeX - aW / 2, aTopY, aW, aH, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`A ${p.m}kg`, aRopeX, aTopY + aH / 2);

      ctx.fillStyle = '#0f6252';
      ctx.beginPath();
      ctx.roundRect(bLeft, bTop, bW, bH, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(`B ${p.M}kg`, bCx, bTop + bH / 2);

      // Layer 3: 外力 F 与角度弧（题目原图本身包含外力 F 与倾角 θ；分解虚线仅在受力视图显示）
      const anchorX = bLeft + bW;
      const anchorY = bTop + bH * 0.42;
      if (st.activeF > 0.1) {
        const fLen = clamp(36 + (st.activeF / Math.max(st.GB, 50)) * 42, 38, 84);
        const fxEnd = anchorX + Math.cos(st.rad) * fLen;
        const fyEnd = anchorY - Math.sin(st.rad) * fLen;

        if (p.theta > 2) {
          ctx.save();
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.42)';
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(anchorX, anchorY);
          ctx.lineTo(anchorX + fLen * 0.85, anchorY);
          ctx.stroke();
          ctx.restore();
          drawAngleArc(ctx, anchorX, anchorY, 24, -st.rad, 0, `θ=${p.theta}°`, '#b45309', placer);
        }

        if (showForces && showDecompose && p.theta > 0) {
          drawArrow(ctx, anchorX, anchorY, fxEnd, anchorY, 'rgba(217, 119, 6, 0.55)', 1.6, true);
          drawArrow(ctx, anchorX, anchorY, anchorX, fyEnd, 'rgba(217, 119, 6, 0.55)', 1.6, true);
        }
        drawArrow(ctx, anchorX, anchorY, fxEnd, fyEnd, '#d97706', 2.8);
        placer.add(`F=${st.activeF.toFixed(0)}N`, fxEnd + 6, fyEnd - 4, '#d97706', 'left', true);
      } else if (st.hasCut) {
        placer.add('已撤去外力 F=0', anchorX + 8, anchorY - 4, '#dc2626', 'left', true);
      }

      if (showForces && Math.abs(st.v) > 0.05) {
        const vLen = clamp(Math.abs(st.v) * 14, 18, 52) * Math.sign(st.v);
        drawArrow(ctx, bCx, bTop - 12, bCx + vLen, bTop - 12, '#2563eb', 2.2);
        placer.add(`v=${st.v.toFixed(1)}m/s`, bCx + vLen / 2, bTop - 25, '#2563eb', 'center', true, 10.5);
      }

      placer.add(`μ=${p.mu}`, Math.min(w - 44, wellRight + 95), groundY + 18, '#4e635d', 'center', true, 11);
      placer.add(`阶段：${st.stageLabel}`, 18, 18, st.reachedTop ? '#059669' : '#0f6252', 'left', true, 11.5);

      // Layer 4: 统一防重叠渲染标签
      placer.flush();
    },
    drawFbd(canvas, p, st, showDecompose) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 6);
      const midX = w * 0.37;
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.14)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(midX, 16);
      ctx.lineTo(midX, h - 16);
      ctx.stroke();
      ctx.setLineDash([]);

      // 左侧 A
      const ax = midX * 0.5;
      const ay = h * 0.54;
      const scA = 58 / Math.max(st.GA, st.T, 1);
      placer.add('物体 A（井内）', ax, 16, '#2563eb', 'center', false, 11.5);
      drawArrow(ctx, ax, ay, ax, ay - st.T * scA, '#059669', 2.6);
      placer.add(`T=${st.T.toFixed(0)}`, ax, ay - st.T * scA - 12, '#059669', 'center', true, 10.5);
      drawArrow(ctx, ax, ay, ax, ay + st.GA * scA, '#dc2626', 2.6);
      placer.add(`GA=${st.GA.toFixed(0)}`, ax, ay + st.GA * scA + 12, '#dc2626', 'center', true, 10.5);
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(ax, ay, 5, 0, Math.PI * 2);
      ctx.fill();

      // 右侧 B
      const bx = midX + (w - midX) * 0.5;
      const by = h * 0.54;
      const scB = 60 / Math.max(st.GB, st.activeF, st.T, st.N, 1);
      placer.add('物体 B（地面）', bx, 16, '#0f6252', 'center', false, 11.5);

      drawArrow(ctx, bx, by, bx, by + st.GB * scB, '#dc2626', 2.6);
      placer.add(`GB=${st.GB.toFixed(0)}`, bx + 8, by + st.GB * scB + 4, '#dc2626', 'left', true, 10.5);
      if (st.N > 0.1) {
        drawArrow(ctx, bx, by, bx, by - st.N * scB, '#2563eb', 2.6);
        placer.add(`N=${st.N.toFixed(0)}`, bx - 6, by - st.N * scB - 8, '#2563eb', 'right', true, 10.5);
      }
      if (st.T > 0.1) {
        const tLen = Math.max(20, st.T * scB);
        drawArrow(ctx, bx, by - 4, bx - tLen, by - 4, '#059669', 2.5);
        placer.add(`T`, bx - tLen - 6, by - 14, '#059669', 'right', true, 10.5);
      }
      if (Math.abs(st.f) > 0.1) {
        const dir = st.f > 0 ? -1 : 1;
        const fLen = Math.max(18, Math.abs(st.f) * scB);
        drawArrow(ctx, bx, by + 6, bx + dir * fLen, by + 6, '#0d9488', 2.3);
        placer.add(`f=${Math.abs(st.f).toFixed(0)}`, bx + dir * (fLen + 6), by + 18, '#0d9488', dir < 0 ? 'right' : 'left', true, 10.5);
      }
      if (st.activeF > 0.1) {
        const fpx = st.activeF * scB;
        const fx = bx + Math.cos(st.rad) * fpx;
        const fy = by - Math.sin(st.rad) * fpx;
        if (showDecompose && p.theta > 0) {
          drawArrow(ctx, bx, by, fx, by, 'rgba(217, 119, 6, 0.5)', 1.5, true);
          drawArrow(ctx, bx, by, bx, fy, 'rgba(217, 119, 6, 0.5)', 1.5, true);
        }
        drawArrow(ctx, bx, by, fx, fy, '#d97706', 2.6);
        placer.add(`F`, fx + 6, fy - 4, '#d97706', 'left', true, 10.5);
      }
      ctx.fillStyle = '#0f6252';
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();

      placer.flush();
    },
  };

  // =========================================================================
  // 2. 传送带模型（conveyor）
  // =========================================================================
  Lab.MODELS.conveyor = {
    id: 'conveyor',
    title: '传送带模型（水平 / 倾斜）',
    duration: 4.0,
    hasDecompose: true,
    paramsTip: '自动对比 v0 与 v带 判定滑动摩擦力方向；共速后若倾斜，自动比较 μ 与 tanθ 判定匀速还是继续加速',
    samples: [
      {
        text: '倾角 θ=30° 的倾斜传送带以 v带=4 m/s 顺时针向上匀速运转，动摩擦因数 μ=0.8。将质量 m=2 kg 的滑块从底端静止（v0=0）轻放上传送带，g=10m/s²，分析共速前后的加速度与运动状态。',
        params: { beltType: 'inclined', dir: 1, m: 2, theta: 30, mu: 0.8, v0: 0, vBelt: 4, L: 12, g: 10 },
      },
      {
        text: '水平传送带以 v带=5 m/s 顺时针向右运转，动摩擦因数 μ=0.25，将质量 2 kg 的煤块无初速轻放左端，求加速时间及相对划痕长度。',
        params: { beltType: 'horizontal', dir: 1, m: 2, theta: 0, mu: 0.25, v0: 0, vBelt: 5, L: 12, g: 10 },
      },
      {
        text: '倾角 θ=37° 的倾斜传送带以 v带=4 m/s 逆时针向下运转，μ=0.5（μ < tan37°），滑块从顶端静止释放，观察共速前后摩擦力方向突变！',
        params: { beltType: 'inclined', dir: -1, m: 2, theta: 37, mu: 0.5, v0: 0, vBelt: 4, L: 14, g: 10 },
      },
    ],
    paramDefs: [
      { key: 'm', label: '滑块质量 m (kg)', min: 0.5, max: 20, step: 0.5, default: 2 },
      { key: 'theta', label: '传送带倾角 θ (°)', min: 0, max: 50, step: 1, default: 30 },
      { key: 'mu', label: '动摩擦因数 μ', min: 0.05, max: 1.2, step: 0.05, default: 0.8 },
      { key: 'v0', label: '滑块初速 v0 (m/s)', min: -8, max: 10, step: 0.5, default: 0 },
      { key: 'vBelt', label: '带速大小 v带', min: 1, max: 12, step: 0.5, default: 4 },
      { key: 'L', label: '传送带长 L (m)', min: 4, max: 25, step: 1, default: 12 },
      { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
    ],
    getSubControls(p) {
      const isHoriz = p.theta < 0.5;
      return {
        label: '传送带姿态与转向',
        switches: [
          { label: '水平传送带', active: isHoriz, params: { beltType: 'horizontal', theta: 0 } },
          { label: '倾斜传送带', active: !isHoriz, params: { beltType: 'inclined', theta: isHoriz ? 30 : p.theta } },
          { label: '顺时针（向右/上）', active: p.dir >= 0, params: { dir: 1 } },
          { label: '逆时针（向左/下）', active: p.dir < 0, params: { dir: -1 } },
        ],
        presets: [
          { label: '倾斜 μ>tanθ（共速匀速）', params: { beltType: 'inclined', dir: 1, theta: 30, mu: 0.8, v0: 0, vBelt: 4 } },
          { label: '逆时针向下 μ<tanθ（摩擦力突变）', params: { beltType: 'inclined', dir: -1, theta: 37, mu: 0.5, v0: 0, vBelt: 4 } },
        ],
      };
    },
    normalizeParams(p) {
      const thetaRaw = p.beltType === 'horizontal' ? 0 : pickNum(p, ['theta', 'angle'], 30);
      const theta = clamp(thetaRaw, 0, 55);
      const dir = Number(p.dir) < 0 ? -1 : 1;
      return {
        beltType: theta < 0.5 ? 'horizontal' : 'inclined',
        dir,
        m: clamp(pickNum(p, ['m', 'M'], 2), 0.1, 200),
        theta,
        mu: clamp(pickNum(p, ['mu', 'muK'], 0.8), 0.01, 1.5),
        v0: clamp(pickNum(p, ['v0'], 0), -30, 30),
        vBelt: clamp(pickNum(p, ['vBelt', 'vb', 'v_belt'], 4), 0.5, 30),
        L: clamp(pickNum(p, ['L'], 12), 2, 100),
        g: clamp(pickNum(p, ['g'], 10), 1, 20),
      };
    },
    compute(p, t) {
      // 正方向规定：水平向右 / 沿斜面向上
      const rad = p.theta * DEG2RAD;
      const tanT = Math.tan(rad);
      const G = p.m * p.g;
      const Gx = G * Math.sin(rad); // 沿斜面向下分力大小
      const Gy = G * Math.cos(rad);
      const N = Gy;
      const fKinMax = p.mu * N;
      const vB = p.dir * p.vBelt; // 带速（带符号）

      // 阶段 1（共速前）
      let f1 = 0;
      let a1 = 0;
      let startsSynced = Math.abs(p.v0 - vB) < 1e-4;
      if (!startsSynced) {
        const relSign = Math.sign(p.v0 - vB); // 相对带运动方向
        f1 = -relSign * fKinMax; // 滑动摩擦力反向于相对运动
        a1 = (-Gx + f1) / p.m;
      }

      // 共速时刻 tSync
      let tSync = startsSynced ? 0 : Infinity;
      if (!startsSynced && Math.abs(a1) > 1e-5) {
        const cand = (vB - p.v0) / a1;
        if (cand > 0) tSync = cand;
      }

      // 阶段 2（共速后）
      let f2 = 0;
      let a2 = 0;
      let postDesc = '';
      if (p.theta < 0.5) {
        f2 = 0;
        a2 = 0;
        postDesc = '水平共速后匀速（f = 0）';
      } else if (p.mu >= tanT - 1e-5) {
        f2 = Gx; // 静摩擦力沿斜面向上平衡 Gx
        a2 = 0;
        postDesc = `μ(${p.mu.toFixed(2)}) ≥ tanθ(${tanT.toFixed(2)})：静摩擦共速匀速`;
      } else {
        f2 = fKinMax; // 最大静摩擦不够，沿斜面向下加速，滑动摩擦力沿斜面向上
        a2 = (-Gx + f2) / p.m;
        postDesc = `μ(${p.mu.toFixed(2)}) < tanθ(${tanT.toFixed(2)})：共速后仍向下加速`;
      }

      const synced = t >= tSync;
      let v, x, a, f, phaseLabel;
      if (!synced) {
        v = p.v0 + a1 * t;
        x = p.v0 * t + 0.5 * a1 * t * t;
        a = a1;
        f = f1;
        phaseLabel = f >= 0 ? '共速前 · 滑动摩擦力沿带向上/右' : '共速前 · 滑动摩擦力沿带向下/左';
      } else {
        const dt = t - tSync;
        const xSync = p.v0 * tSync + 0.5 * a1 * tSync * tSync;
        v = vB + a2 * dt;
        x = xSync + vB * dt + 0.5 * a2 * dt * dt;
        a = a2;
        f = f2;
        phaseLabel = postDesc;
      }

      const beltDisp = vB * t;
      const scratch = Math.abs(x - beltDisp);
      return {
        G, Gx, Gy, N, f, f1, f2, a, a1, a2, v, vB, x, rad, tanT, tSync, synced,
        postDesc, phaseLabel, scratch, fKinMax,
      };
    },
    getKpis(st) {
      return [
        { label: '滑块速度 v', value: st.v.toFixed(2), unit: 'm/s' },
        { label: '当前加速度 a', value: st.a.toFixed(2), unit: 'm/s²' },
        { label: '摩擦力 f', value: st.f.toFixed(1), unit: 'N' },
        { label: '共速时刻 t共', value: Number.isFinite(st.tSync) ? st.tSync.toFixed(2) : '不共速', unit: Number.isFinite(st.tSync) ? 's' : '' },
      ];
    },
    getFormula(p, st) {
      return {
        main: `a_1 = ${st.a1.toFixed(2)} m/s^2 ｜ 共速后：${st.postDesc}`,
        sub: `传送带速度 v_带 = ${st.vB >= 0 ? '+' : ''}${st.vB.toFixed(1)} m/s，μ = ${p.mu.toFixed(2)}，tanθ = ${st.tanT.toFixed(2)}，相对位移（划痕）Δx = ${st.scratch.toFixed(2)} m。`,
      };
    },
    getThinkingSteps(p, st) {
      return [
        {
          title: '1. 比较 v_0 与 v_带 确定初始滑动摩擦力方向',
          hint: '滑动摩擦力方向始终与滑块相对传送带的运动方向相反（以沿带向右/向上为正）。',
          result: `v_0 = ${p.v0} m/s，v_带 = ${st.vB.toFixed(1)} m/s → 初始滑动摩擦力 f_1 = ${st.f1.toFixed(1)} N，a_1 = ${st.a1.toFixed(2)} m/s^2。`,
        },
        {
          title: '2. 计算达到共速的时间 t_共',
          hint: '由 v_带 = v_0 + a_1 t_共 求解；若 t_共 ≤ 0 说明无法追上带速。',
          result: Number.isFinite(st.tSync) ? `经 t_共 = ${st.tSync.toFixed(2)} s 达到共速 v = ${st.vB.toFixed(1)} m/s。` : '当前参数下无法在传送带上达到共速。',
        },
        {
          title: '3. 共速后对比 μ 与 tanθ 判别后续运动',
          hint: '水平带共速后不受摩擦做匀速；倾斜带需比较 μ 与 tanθ 决定静摩擦匀速还是继续变速。',
          result: `${st.postDesc}（a_2 = ${st.a2.toFixed(2)} m/s^2，f_2 = ${st.f2.toFixed(1)} N）。`,
        },
      ];
    },
    getSceneMeta(st) {
      return `${st.synced ? '已共速' : '未共速'} · ${st.phaseLabel}`;
    },
    getFbdMeta(st) {
      return `G=${st.G.toFixed(1)}N · N=${st.N.toFixed(1)}N · f=${st.f.toFixed(1)}N`;
    },
    getDuration(p) {
      const st0 = this.compute(p, 0);
      const tBelt = p.L / Math.max(p.vBelt, 0.8);
      const base = Number.isFinite(st0.tSync) ? Math.max(st0.tSync + 1.5, Math.min(tBelt, st0.tSync + 3.0)) : tBelt;
      return Math.round(clamp(base, 2.5, 20.0) * 10) / 10;
    },
    getChartSeries(p, mode) {
      const dur = this.getDuration(p);
      const pts = [];
      const st0 = this.compute(p, 0);
      for (let i = 0; i <= 80; i++) {
        const t = (dur * i) / 80;
        const st = this.compute(p, t);
        pts.push({ t, y: mode === 'v' ? st.v : st.x });
      }
      return {
        pts,
        refLineY: mode === 'v' ? st0.vB : undefined,
        refLineLabel: mode === 'v' ? `v带=${st0.vB.toFixed(1)}` : undefined,
        label: mode === 'v' ? '滑块速度 (v-t) 与带速对比' : '沿带位移 (x-t) 曲线',
        unit: mode === 'v' ? 'm/s' : 'm',
      };
    },
    drawScene(canvas, p, t, st, showDecompose, viewOpts = {}) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 8);
      const showForces = viewOpts.showForces !== false;

      // Layer 1: 传送带机身、滚轮与运动刻度
      const cx = w * 0.5;
      const cy = h * 0.56;
      const beltLen = Math.min(w * 0.68, 320);
      const wheelR = 20;

      // 水平参考虚线与倾角弧
      const lx = cx - (beltLen / 2) * Math.cos(st.rad);
      const ly = cy + (beltLen / 2) * Math.sin(st.rad);
      if (p.theta > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 61, 53, 0.25)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(lx - 10, ly + wheelR);
        ctx.lineTo(lx + 115, ly + wheelR);
        ctx.stroke();
        ctx.restore();
        drawAngleArc(ctx, lx, ly + wheelR, 34, -st.rad, 0, `θ=${p.theta}°`, '#0f6252', placer);
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-st.rad);

      // 传送带外框
      ctx.fillStyle = '#e2f1ec';
      ctx.strokeStyle = '#0f3d35';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-beltLen / 2 - wheelR, -wheelR, beltLen + wheelR * 2, wheelR * 2, wheelR);
      ctx.fill();
      ctx.stroke();

      // 动态传送带纹路（展示顺/逆时针运动）
      const phasePx = ((st.vB * t * 24) % 24 + 24) % 24;
      ctx.strokeStyle = 'rgba(15, 98, 82, 0.35)';
      ctx.lineWidth = 1.6;
      for (let bx = -beltLen / 2 + phasePx; bx < beltLen / 2; bx += 24) {
        ctx.beginPath();
        ctx.moveTo(bx, -wheelR);
        ctx.lineTo(bx + p.dir * 5, -wheelR + 5);
        ctx.stroke();
      }

      // 两端滚轮及旋转辐条
      const rotAngle = (st.vB * t * 24) / wheelR;
      [-beltLen / 2, beltLen / 2].forEach((wx) => {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f6252';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(wx, 0, wheelR - 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(wx - Math.cos(rotAngle) * 10, -Math.sin(rotAngle) * 10);
        ctx.lineTo(wx + Math.cos(rotAngle) * 10, Math.sin(rotAngle) * 10);
        ctx.stroke();
      });

      // Layer 2: 滑块位置
      const startRatio = p.dir >= 0 ? -0.36 : 0.36;
      const pxPerM = (beltLen * 0.72) / Math.max(p.L, 6);
      const bxLocal = clamp(beltLen * startRatio + st.x * pxPerM, -beltLen / 2 + 16, beltLen / 2 - 16);
      const bw = 42, bh = 28;
      ctx.fillStyle = '#0f6252';
      ctx.beginPath();
      ctx.roundRect(bxLocal - bw / 2, -wheelR - bh, bw, bh, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${p.m}kg`, bxLocal, -wheelR - bh / 2);

      // 传送带运行方向箭头（带内中央）
      drawArrow(ctx, -28 * p.dir, 0, 28 * p.dir, 0, '#d97706', 2.2);

      // Layer 3: 速度与摩擦力矢量（受力视图显示）
      if (showForces) {
        if (Math.abs(st.v) > 0.1) {
          const vl = clamp(Math.abs(st.v) * 10, 18, 62) * Math.sign(st.v);
          drawArrow(ctx, bxLocal, -wheelR - bh - 12, bxLocal + vl, -wheelR - bh - 12, '#2563eb', 2.3);
        }
        if (Math.abs(st.f) > 0.1) {
          const fl = clamp(Math.abs(st.f) * 2.5, 20, 56) * Math.sign(st.f);
          drawArrow(ctx, bxLocal, -wheelR - 2, bxLocal + fl, -wheelR - 2, '#059669', 2.5);
        }
      }
      ctx.restore();

      // Layer 4: 防重叠文字标签
      placer.add(`v带=${p.vBelt}m/s (${p.dir >= 0 ? '顺时针↗' : '逆时针↙'})`, cx, cy + wheelR + 24, '#b45309', 'center', true, 11.5);
      if (showForces) {
        placer.add(`v=${st.v.toFixed(1)}m/s · f=${st.f.toFixed(1)}N`, 18, 18, '#0f6252', 'left', true, 11.5);
      }
      placer.add(st.postDesc, w - 16, 18, st.synced ? '#059669' : '#4e635d', 'right', true, 11);
      placer.flush();
    },
    drawFbd(canvas, p, st, showDecompose) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 6);
      const cx = w / 2, cy = h / 2 + 6;
      const sc = 68 / Math.max(st.G, Math.abs(st.f), 1);
      const ux = Math.cos(st.rad), uy = -Math.sin(st.rad);
      const nx = -Math.sin(st.rad), ny = -Math.cos(st.rad);

      if (showDecompose && p.theta > 0) {
        drawArrow(ctx, cx, cy, cx - ux * st.Gx * sc, cy - uy * st.Gx * sc, 'rgba(220,38,38,0.52)', 1.7, true);
        drawArrow(ctx, cx, cy, cx - nx * st.Gy * sc, cy - ny * st.Gy * sc, 'rgba(220,38,38,0.52)', 1.7, true);
        placer.add('Gx', cx - ux * st.Gx * sc - 8, cy - uy * st.Gx * sc, '#dc2626', 'right', true, 10.5);
      }
      drawArrow(ctx, cx, cy, cx, cy + st.G * sc, '#dc2626', 2.8);
      placer.add(`G(${st.G.toFixed(1)}N)`, cx + 8, cy + st.G * sc + 6, '#dc2626', 'left', true, 10.5);

      drawArrow(ctx, cx, cy, cx + nx * st.N * sc, cy + ny * st.N * sc, '#2563eb', 2.8);
      placer.add(`N(${st.N.toFixed(1)}N)`, cx + nx * st.N * sc - 6, cy + ny * st.N * sc - 6, '#2563eb', 'right', true, 10.5);

      if (Math.abs(st.f) > 0.05) {
        const sign = Math.sign(st.f);
        const fl = Math.max(20, Math.abs(st.f) * sc);
        drawArrow(ctx, cx, cy, cx + sign * ux * fl, cy + sign * uy * fl, '#059669', 2.8);
        placer.add(`f(${st.f.toFixed(1)}N)`, cx + sign * ux * (fl + 10), cy + sign * uy * (fl + 10) - 6, '#059669', sign >= 0 ? 'left' : 'right', true, 10.5);
      }
      ctx.fillStyle = '#132520';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      placer.flush();
    },
  };

  // =========================================================================
  // 3. 板块模型（plank：滑块 m + 木板 M）
  // =========================================================================
  Lab.MODELS.plank = {
    id: 'plank',
    title: '板块模型（滑块-木板双体）',
    duration: 3.5,
    hasDecompose: false,
    paramsTip: '支持切换外力作用于木板 M 或滑块 m，并支持滑块带初速冲上木板；自动计算临界打滑力并标注双反向摩擦力',
    samples: [
      {
        text: '粗糙水平面（μ2=0.1）上放有质量 M=4kg、长 L=3m 的长木板，其上叠放质量 m=2kg 的滑块（间动摩擦因数 μ1=0.3）。用 F=32N 水平拉力拉木板 M，g=10m/s²，判断是否相对滑动及滑块脱离木板后的落地过程。',
        params: { forceOn: 'M', m: 2, M: 4, L: 3.0, F: 32, v0: 0, mu1: 0.3, mu2: 0.1, g: 10 },
      },
      {
        text: '光滑水平面（μ2=0）上静止放置质量 M=3kg、长 L=4m 的木板，质量 m=1kg 的滑块以初速 v0=6m/s 冲上木板（μ1=0.3，无外力 F=0），观察滑块减速、木板加速直至共速！',
        params: { forceOn: 'M', m: 1, M: 3, L: 4.0, F: 0, v0: 6, mu1: 0.3, mu2: 0, g: 10 },
      },
      {
        text: '质量 m=2kg 的滑块叠放在质量 M=4kg、长 L=2m 的木板上（μ1=0.4，地面 μ2=0.1），用 F=16N 的水平力直接拉上方滑块 m，观察是否相对滑动及脱离木板。',
        params: { forceOn: 'm', m: 2, M: 4, L: 2.0, F: 16, v0: 0, mu1: 0.4, mu2: 0.1, g: 10 },
      },
    ],
    paramDefs: [
      { key: 'm', label: '滑块质量 m (kg)', min: 0.5, max: 20, step: 0.5, default: 2 },
      { key: 'M', label: '木板质量 M (kg)', min: 0.5, max: 30, step: 0.5, default: 4 },
      { key: 'L', label: '木板长度 L (m)', min: 0.8, max: 12, step: 0.2, default: 3.0 },
      { key: 'F', label: '水平外力 F (N)', min: 0, max: 80, step: 1, default: 32 },
      { key: 'v0', label: '滑块初速 v0', min: 0, max: 12, step: 0.5, default: 0 },
      { key: 'mu1', label: '板-块摩擦 μ1', min: 0, max: 0.8, step: 0.02, default: 0.3 },
      { key: 'mu2', label: '板-地摩擦 μ2', min: 0, max: 0.6, step: 0.02, default: 0.1 },
      { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
    ],
    getSubControls(p) {
      return {
        label: '外力作用对象 / 典型工况',
        switches: [
          { label: '外力拉木板（作用于 M）', active: p.forceOn !== 'm', params: { forceOn: 'M' } },
          { label: '外力拉滑块（作用于 m）', active: p.forceOn === 'm', params: { forceOn: 'm' } },
        ],
        presets: [
          { label: '共同加速（未打滑）', params: { forceOn: 'M', m: 2, M: 4, L: 3.0, F: 16, v0: 0, mu1: 0.3, mu2: 0.1 } },
          { label: '拉木板打滑并脱离落地', params: { forceOn: 'M', m: 2, M: 4, L: 2.0, F: 32, v0: 0, mu1: 0.3, mu2: 0.1 } },
          { label: '滑块冲上木板至共速', params: { forceOn: 'M', m: 1, M: 3, L: 5.0, F: 0, v0: 6, mu1: 0.3, mu2: 0 } },
        ],
      };
    },
    normalizeParams(p) {
      return {
        forceOn: p.forceOn === 'm' ? 'm' : 'M',
        m: clamp(pickNum(p, ['m', 'mA', 'm1'], 2), 0.1, 500),
        M: clamp(pickNum(p, ['M', 'mB', 'm2'], 4), 0.1, 500),
        L: clamp(pickNum(p, ['L', 'l', 'length'], 3.0), 0.6, 50),
        F: clamp(pickNum(p, ['F'], 32), 0, 5000),
        v0: clamp(pickNum(p, ['v0'], 0), 0, 50),
        mu1: clamp(pickNum(p, ['mu1', 'muAB', 'mu'], 0.3), 0, 1.2),
        mu2: clamp(pickNum(p, ['mu2', 'muGround'], 0.1), 0, 1.2),
        g: clamp(pickNum(p, ['g'], 10), 1, 20),
      };
    },
    compute(p, t) {
      const Gm = p.m * p.g;
      const GM = p.M * p.g;
      const hBoard = 0.36; // 木板厚度（用于滑离木板后的平抛/自由落体落地高度）
      const f1Max = p.mu1 * Gm;
      const f2MaxBoth = p.mu2 * (Gm + GM);
      const f2MaxAlone = p.mu2 * GM;
      const fGroundmMax = p.mu2 * Gm;
      const Fm = p.forceOn === 'm' ? p.F : 0;
      const FM = p.forceOn === 'M' ? p.F : 0;

      // 临界相对滑动拉力（滑块在木板上时）
      let FCrit = 0;
      if (p.forceOn === 'M') {
        FCrit = (p.m + p.M) * p.mu1 * p.g + f2MaxBoth;
      } else {
        const aMaxM = Math.max(0, (f1Max - f2MaxBoth) / p.M);
        FCrit = f1Max + p.m * aMaxM;
      }

      // 精确小步长耦合积分（dt=0.005s）：完整模拟「在板上 → 滑离木板边缘平抛下落 → 落地滑行」
      const dt = 0.005;
      const steps = Math.round(t / dt);
      const xm0 = p.v0 > 0.1 ? -p.L * 0.38 : 0;
      let xm = xm0, xM = 0, vm = p.v0, vM = 0;
      let ym = hBoard, vy = 0;
      let am = 0, aM = 0, f1Onm = 0, f2OnM = 0, fGroundm = 0;
      let N1 = Gm, N2 = Gm + GM;
      let slipping = false;
      let blockState = 'on_plank'; // 'on_plank' | 'falling' | 'on_ground'
      let tOff = null;

      for (let i = 0; i <= steps; i++) {
        // 判定滑块是否滑离木板左右边界（相对位移超出 ±L/2）
        if (blockState === 'on_plank' && Math.abs(xm - xM) > p.L / 2) {
          blockState = 'falling';
          tOff = i * dt;
        }

        if (blockState === 'on_plank') {
          N1 = Gm;
          N2 = Gm + GM;
          fGroundm = 0;
          const vRel = vm - vM;
          if (Math.abs(vRel) > 1e-3) {
            slipping = true;
            f1Onm = -Math.sign(vRel) * f1Max;
            const f1OnM = -f1Onm;
            am = (Fm + f1Onm) / p.m;
            const driveM = FM + f1OnM;
            if (Math.abs(vM) > 1e-3) {
              f2OnM = -Math.sign(vM) * f2MaxBoth;
              aM = (driveM + f2OnM) / p.M;
            } else if (Math.abs(driveM) <= f2MaxBoth + 1e-5) {
              f2OnM = -driveM;
              aM = 0;
            } else {
              f2OnM = -Math.sign(driveM) * f2MaxBoth;
              aM = (driveM + f2OnM) / p.M;
            }
          } else {
            const totalDrive = Fm + FM;
            let aCo = 0;
            if (Math.abs(vM) > 1e-3) {
              f2OnM = -Math.sign(vM) * f2MaxBoth;
              aCo = (totalDrive + f2OnM) / (p.m + p.M);
            } else if (Math.abs(totalDrive) <= f2MaxBoth + 1e-5) {
              f2OnM = -totalDrive;
              aCo = 0;
            } else {
              f2OnM = -Math.sign(totalDrive) * f2MaxBoth;
              aCo = (totalDrive + f2OnM) / (p.m + p.M);
            }
            const f1ReqOnm = p.m * aCo - Fm;
            if (Math.abs(f1ReqOnm) <= f1Max + 1e-5) {
              slipping = false;
              f1Onm = f1ReqOnm;
              am = aM = aCo;
            } else {
              slipping = true;
              f1Onm = Math.sign(f1ReqOnm) * f1Max;
              const f1OnM = -f1Onm;
              am = (Fm + f1Onm) / p.m;
              const driveM = FM + f1OnM;
              if (Math.abs(vM) > 1e-3) {
                f2OnM = -Math.sign(vM) * f2MaxBoth;
                aM = (driveM + f2OnM) / p.M;
              } else if (Math.abs(driveM) <= f2MaxBoth + 1e-5) {
                f2OnM = -driveM;
                aM = 0;
              } else {
                f2OnM = -Math.sign(driveM) * f2MaxBoth;
                aM = (driveM + f2OnM) / p.M;
              }
            }
          }
        } else {
          // 已脱离木板：板-块间接触力与摩擦力归零，木板正压力降为 Mg
          slipping = true;
          N1 = blockState === 'on_ground' ? Gm : 0;
          N2 = GM;
          f1Onm = 0;

          // 木板 M 在地面独立运动
          if (Math.abs(vM) > 1e-3) {
            f2OnM = -Math.sign(vM) * f2MaxAlone;
            aM = (FM + f2OnM) / p.M;
          } else if (Math.abs(FM) <= f2MaxAlone + 1e-5) {
            f2OnM = -FM;
            aM = 0;
          } else {
            f2OnM = -Math.sign(FM) * f2MaxAlone;
            aM = (FM + f2OnM) / p.M;
          }

          if (blockState === 'falling') {
            fGroundm = 0;
            am = Fm / p.m;
          } else {
            // 滑块落地后在水平地面滑行（受地面摩擦 μ2·mg）
            if (Math.abs(vm) > 1e-3) {
              fGroundm = -Math.sign(vm) * fGroundmMax;
              am = (Fm + fGroundm) / p.m;
            } else if (Math.abs(Fm) <= fGroundmMax + 1e-5) {
              fGroundm = -Fm;
              am = 0;
            } else {
              fGroundm = -Math.sign(Fm) * fGroundmMax;
              am = (Fm + fGroundm) / p.m;
            }
          }
        }

        if (i < steps) {
          const vmNext = vm + am * dt;
          const vMNext = vM + aM * dt;
          if (blockState === 'on_plank' && (vm - vM) * (vmNext - vMNext) < 0) {
            const vSync = (vm + vM) / 2;
            vm = vM = vSync;
          } else {
            vm = vmNext;
            vM = vMNext;
          }
          if (blockState === 'on_ground' && Fm === 0 && vm * (vm - am * dt) <= 0 && Math.abs(vm) < 0.05 && p.mu2 > 0) {
            vm = 0;
          }
          if (FM === 0 && Math.abs(vM) < 0.02 && p.mu2 > 0) {
            vM = 0;
          }
          xm += vm * dt;
          xM += vM * dt;

          if (blockState === 'falling') {
            vy -= p.g * dt;
            ym += vy * dt;
            if (ym <= 0) {
              ym = 0;
              vy = 0;
              blockState = 'on_ground';
            }
          }
        }
      }

      const vRel = vm - vM;
      const dxRel = (xm - xM) - xm0;
      return {
        Gm, GM, N1, N2, f1Max, f2Max: f2MaxBoth, FCrit,
        f1Onm, f1OnM: -f1Onm, f2OnM, fGroundm,
        am, aM, vm, vM, xm, xM, xm0, ym, vy, hBoard,
        vRel, dxRel, slipping, blockState, tOff,
      };
    },
    getKpis(st) {
      return [
        { label: '滑块加速度 am', value: st.am.toFixed(2), unit: 'm/s²' },
        { label: '木板加速度 aM', value: st.aM.toFixed(2), unit: 'm/s²' },
        { label: '相对速度 Δv', value: st.vRel.toFixed(2), unit: 'm/s' },
        { label: '临界拉力 F临', value: st.FCrit.toFixed(1), unit: 'N' },
      ];
    },
    getFormula(p, st) {
      const stateText = st.blockState === 'falling'
        ? `滑块已滑离木板（t=${st.tOff.toFixed(2)}s），正平抛下落`
        : st.blockState === 'on_ground'
        ? `滑块已落地滑行（板-块脱离，木板正压力降为 Mg）`
        : st.slipping
        ? '相对滑动（未离板）'
        : '相对静止/共速';
      return {
        main: `临界打滑力 F_临 = ${st.FCrit.toFixed(1)} N ｜ 板长 L = ${p.L} m`,
        sub: `当前状态：${stateText}；板-块摩擦 f_1 = ${Math.abs(st.f1Onm).toFixed(1)} N，木板地面摩擦 f_2 = ${Math.abs(st.f2OnM).toFixed(1)} N。`,
      };
    },
    getThinkingSteps(p, st) {
      return [
        {
          title: '1. 判定接触面最大静摩擦力',
          hint: '滑块在板上时，板-块正压力 N_1 = mg，木板与地面正压力 N_2 = (m + M)g。',
          result: `f_{1max} = μ_1 mg = ${st.f1Max.toFixed(1)} N，f_{2max} = μ_2(m+M)g = ${st.f2Max.toFixed(1)} N。`,
        },
        {
          title: '2. 假设共速法求临界拉力 F_临',
          hint: p.forceOn === 'M' ? '拉木板时，滑块最大加速度 a_{max} = μ_1 g，代入整体得 F_临。' : '拉滑块时，木板最大加速度 a_{Mmax} = (f_{1max} − f_{2max})/M，再求 F_临。',
          result: `F_临 = ${st.FCrit.toFixed(1)} N；板长 L = ${p.L} m（相对位移超 L/2 即脱离木板下落）。`,
        },
        {
          title: '3. 隔离法与脱离木板后的状态转换',
          hint: '滑块未脱离时 f_1 与 f_1\' 等大反向；一旦滑离木板边缘，f_1 瞬间归零，滑块平抛落至地面，木板对地正压力变为 Mg。',
          result: `当前 a_m = ${st.am.toFixed(2)} m/s^2，a_M = ${st.aM.toFixed(2)} m/s^2，${st.tOff != null ? `滑块于 t = ${st.tOff.toFixed(2)} s 脱离木板落地。` : `相对速度 Δv = ${st.vRel.toFixed(2)} m/s。`}`,
        },
      ];
    },
    getSceneMeta(st) {
      if (st.blockState === 'falling') return `滑块已滑离木板 · 平抛下落中`;
      if (st.blockState === 'on_ground') return `滑块已落地滑行 · vm=${st.vm.toFixed(1)}m/s`;
      return `${st.slipping ? '相对滑动中' : '共速/相对静止'} · Δv=${st.vRel.toFixed(2)}m/s`;
    },
    getFbdMeta(st) {
      if (st.blockState === 'falling') return `滑块脱离平抛 (f1=0) · 木板 N2=Mg`;
      if (st.blockState === 'on_ground') return `滑块已落地 (f地=${Math.abs(st.fGroundm).toFixed(1)}N) · 木板 f2=${Math.abs(st.f2OnM).toFixed(1)}N`;
      return `f1=${Math.abs(st.f1Onm).toFixed(1)}N (反向成对) · f2=${Math.abs(st.f2OnM).toFixed(1)}N`;
    },
    getDuration(p) {
      if (p.v0 > 0.2 && p.mu1 > 0.01) {
        const aRel = p.mu1 * p.g * (1 + p.m / Math.max(p.M, 0.1));
        const tSync = p.v0 / Math.max(aRel, 0.2);
        return Math.round(clamp(tSync + 1.2, 2.5, 14.0) * 10) / 10;
      }
      const st0 = this.compute(p, 0);
      const aMax = Math.max(Math.abs(st0.am), Math.abs(st0.aM));
      if (aMax > 0.1) {
        return Math.round(clamp(Math.sqrt(24 / aMax), 2.5, 9.0) * 10) / 10;
      }
      return 3.5;
    },
    getChartSeries(p, mode) {
      const dur = this.getDuration(p);
      const ptsM = [];
      const ptsm = [];
      for (let i = 0; i <= 70; i++) {
        const t = (dur * i) / 70;
        const st = this.compute(p, t);
        ptsm.push({ t, y: mode === 'v' ? st.vm : st.xm });
        ptsM.push({ t, y: mode === 'v' ? st.vM : st.xM });
      }
      return {
        datasets: [
          { pts: ptsm, color: '#2563eb', label: mode === 'v' ? '滑块 vm' : '滑块 xm' },
          { pts: ptsM, color: '#0f6252', label: mode === 'v' ? '木板 vM' : '木板 xM' },
        ],
        label: mode === 'v' ? '双体速度对比 (vm / vM - t)' : '双体位移对比 (xm / xM - t)',
        unit: mode === 'v' ? 'm/s' : 'm',
      };
    },
    drawScene(canvas, p, t, st, showDecompose, viewOpts = {}) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 8);
      const showForces = viewOpts.showForces !== false;

      // Layer 1: 地面
      const floorY = h - 46;
      ctx.strokeStyle = '#0f3d35';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(18, floorY);
      ctx.lineTo(w - 18, floorY);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.2)';
      ctx.lineWidth = 1.2;
      for (let gx = 28; gx < w - 24; gx += 16) {
        ctx.beginPath();
        ctx.moveTo(gx, floorY);
        ctx.lineTo(gx - 7, floorY + 9);
        ctx.stroke();
      }

      // Layer 2: 统一物理比例尺（保证画布上滑离木板边缘与物理 |xm - xM| > L/2 毫秒级同步，绝不悬空！）
      const stEnd = this.compute(p, this.getDuration(p));
      const minX = Math.min(-p.L * 0.65, stEnd.xm - 0.6, stEnd.xM - p.L * 0.6);
      const maxX = Math.max(p.L * 0.85, stEnd.xm + 0.8, stEnd.xM + p.L * 0.65);
      const spanM = Math.max(p.L * 1.6, maxX - minX);
      const usableW = Math.max(180, w - 120);
      const pxPerM = usableW / spanM;
      const toPxX = (mx) => 56 + (mx - minX) * pxPerM;

      const bW = clamp(p.L * pxPerM, 56, usableW * 0.55);
      const bH = 26;
      const aW = clamp(bW * 0.34, 34, 50);
      const aH = 28;
      const xMpx = toPxX(st.xM);
      // 相对坐标严格按 bW / p.L 映射，使板缘与物理判据 L/2 精确一致
      const xmpx = xMpx + (st.xm - st.xM) * (bW / p.L);
      const bTop = floorY - bH;
      // 滑块底部高度随物理 ym ∈ [0, hBoard] 连续下落至地面 floorY！
      const dropRatio = clamp(st.ym / Math.max(st.hBoard, 0.01), 0, 1);
      const aBottomY = floorY - dropRatio * bH;
      const aTop = aBottomY - aH;

      // 木板 M
      ctx.fillStyle = '#0f6252';
      ctx.beginPath();
      ctx.roundRect(xMpx - bW / 2, bTop, bW, bH, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bW >= 88 ? `木板 M=${p.M}kg` : `M=${p.M}`, xMpx, bTop + bH / 2);

      // 滑块 m（在板上 / 下落中 / 已落地）
      ctx.fillStyle = st.blockState === 'on_plank' ? '#2563eb' : '#1d4ed8';
      ctx.beginPath();
      ctx.roundRect(xmpx - aW / 2, aTop, aW, aH, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`m=${p.m}`, xmpx, aTop + aH / 2);

      // Layer 3: 外力 F 与双反向摩擦力箭头
      if (p.F > 0.1) {
        const fl = clamp(28 + p.F * 0.85, 30, 70);
        const fx0 = p.forceOn === 'm' ? xmpx + aW / 2 : xMpx + bW / 2;
        const fy0 = p.forceOn === 'm' ? aTop + aH / 2 : bTop + bH / 2;
        drawArrow(ctx, fx0, fy0, fx0 + fl, fy0, '#d97706', 2.8);
        placer.add(`F=${p.F}N`, fx0 + fl + 6, fy0, '#d97706', 'left', true, 11);
      }

      if (showForces) {
        if (st.blockState === 'on_plank' && Math.abs(st.f1Onm) > 0.1) {
          const s1 = Math.sign(st.f1Onm);
          const fl1 = 32;
          drawArrow(ctx, xmpx, bTop - 4, xmpx + s1 * fl1, bTop - 4, '#059669', 2.3);
          placer.add(`f1=${Math.abs(st.f1Onm).toFixed(1)}N`, xmpx + s1 * (fl1 + 6), bTop - 16, '#059669', s1 > 0 ? 'left' : 'right', true, 10.5);
          drawArrow(ctx, xmpx, bTop + 5, xmpx - s1 * fl1, bTop + 5, '#dc2626', 2.3);
          placer.add(`f1'`, xmpx - s1 * (fl1 + 6), bTop + 14, '#dc2626', s1 < 0 ? 'left' : 'right', true, 10.5);
        } else if (st.blockState === 'on_ground' && Math.abs(st.fGroundm) > 0.1) {
          const sg = Math.sign(st.fGroundm);
          drawArrow(ctx, xmpx, floorY - 4, xmpx + sg * 28, floorY - 4, '#0d9488', 2.2);
          placer.add(`f地=${Math.abs(st.fGroundm).toFixed(1)}N`, xmpx + sg * 34, floorY - 16, '#0d9488', sg > 0 ? 'left' : 'right', true, 10);
        }
        if (Math.abs(st.vm) > 0.05) {
          drawArrow(ctx, xmpx, aTop - 12, xmpx + clamp(st.vm * 8, 16, 46) * Math.sign(st.vm), aTop - 12, '#2563eb', 2.1);
          placer.add(`vm=${st.vm.toFixed(1)}`, xmpx, aTop - 25, '#2563eb', 'center', true, 10.5);
        }
      }

      const statusTxt = st.blockState === 'falling'
        ? '滑块已滑离木板 · 下落中'
        : st.blockState === 'on_ground'
        ? '滑块已落地滑行'
        : `相对速度 Δv=${st.vRel.toFixed(2)} m/s`;
      placer.add(`L=${p.L}m  μ1=${p.mu1}  μ2=${p.mu2}`, 18, 18, '#4e635d', 'left', true, 11);
      placer.add(statusTxt, w - 18, 18, st.blockState !== 'on_plank' ? '#dc2626' : st.slipping ? '#d97706' : '#059669', 'right', true, 11);
      placer.flush();
    },
    drawFbd(canvas, p, st) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 6);
      const midX = w * 0.46;
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.14)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(midX, 16);
      ctx.lineTo(midX, h - 16);
      ctx.stroke();
      ctx.setLineDash([]);

      const sc = 54 / Math.max(st.Gm + st.GM, p.F, 1);
      // 滑块 m
      const ax = midX * 0.5, ay = h * 0.55;
      const aTitle = st.blockState === 'falling' ? '滑块 m（脱离下落）' : st.blockState === 'on_ground' ? '滑块 m（已落地）' : '滑块 m';
      placer.add(aTitle, ax, 16, '#2563eb', 'center', false, 11);
      drawArrow(ctx, ax, ay, ax, ay + st.Gm * sc, '#dc2626', 2.5);
      placer.add('mg', ax + 6, ay + st.Gm * sc + 4, '#dc2626', 'left', true, 10);
      if (st.N1 > 0.05) {
        drawArrow(ctx, ax, ay, ax, ay - st.N1 * sc, '#2563eb', 2.5);
        placer.add(st.blockState === 'on_ground' ? 'N地' : 'N1', ax + 6, ay - st.N1 * sc - 4, '#2563eb', 'left', true, 10);
      }
      if (p.forceOn === 'm' && p.F > 0.1) {
        const fl = Math.max(20, p.F * sc);
        drawArrow(ctx, ax, ay - 5, ax + fl, ay - 5, '#d97706', 2.5);
        placer.add('F', ax + fl + 4, ay - 12, '#d97706', 'left', true, 10);
      }
      if (st.blockState === 'on_plank' && Math.abs(st.f1Onm) > 0.1) {
        const s = Math.sign(st.f1Onm);
        const fl = Math.max(18, Math.abs(st.f1Onm) * sc);
        drawArrow(ctx, ax, ay + 4, ax + s * fl, ay + 4, '#059669', 2.5);
        placer.add('f1', ax + s * (fl + 6), ay + 14, '#059669', s > 0 ? 'left' : 'right', true, 10);
      } else if (st.blockState === 'on_ground' && Math.abs(st.fGroundm) > 0.1) {
        const s = Math.sign(st.fGroundm);
        const fl = Math.max(18, Math.abs(st.fGroundm) * sc);
        drawArrow(ctx, ax, ay + 4, ax + s * fl, ay + 4, '#0d9488', 2.5);
        placer.add('f地', ax + s * (fl + 6), ay + 14, '#0d9488', s > 0 ? 'left' : 'right', true, 10);
      }
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(ax, ay, 5, 0, Math.PI * 2);
      ctx.fill();

      // 木板 M
      const bx = midX + (w - midX) * 0.5, by = h * 0.55;
      placer.add('木板 M', bx, 16, '#0f6252', 'center', false, 11);
      drawArrow(ctx, bx, by, bx, by + st.N2 * sc, '#dc2626', 2.5);
      placer.add(st.blockState === 'on_plank' ? "Mg+N1'" : 'Mg', bx + 6, by + st.N2 * sc + 4, '#dc2626', 'left', true, 10);
      drawArrow(ctx, bx, by, bx, by - st.N2 * sc, '#2563eb', 2.5);
      placer.add('N2', bx + 6, by - st.N2 * sc - 4, '#2563eb', 'left', true, 10);
      if (p.forceOn === 'M' && p.F > 0.1) {
        const fl = Math.max(20, p.F * sc);
        drawArrow(ctx, bx, by - 4, bx + fl, by - 4, '#d97706', 2.5);
        placer.add('F', bx + fl + 4, by - 10, '#d97706', 'left', true, 10);
      }
      if (st.blockState === 'on_plank' && Math.abs(st.f1OnM) > 0.1) {
        const s = Math.sign(st.f1OnM);
        const fl = Math.max(18, Math.abs(st.f1OnM) * sc);
        drawArrow(ctx, bx, by - 6, bx + s * fl, by - 6, '#dc2626', 2.3);
        placer.add("f1'", bx + s * (fl + 6), by - 16, '#dc2626', s > 0 ? 'left' : 'right', true, 10);
      }
      if (Math.abs(st.f2OnM) > 0.1) {
        const s = Math.sign(st.f2OnM);
        const fl = Math.max(16, Math.abs(st.f2OnM) * sc);
        drawArrow(ctx, bx, by + 6, bx + s * fl, by + 6, '#0d9488', 2.3);
        placer.add('f2', bx + s * (fl + 6), by + 18, '#0d9488', s > 0 ? 'left' : 'right', true, 10);
      }
      ctx.fillStyle = '#0f6252';
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
      placer.flush();
    },
  };

  // =========================================================================
  // 4. 竖直面圆周运动（vertical_circle）
  // =========================================================================
  Lab.MODELS.vertical_circle = {
    id: 'vertical_circle',
    title: '竖直面圆周运动（绳轨 vs 杆管）',
    duration: 4.0,
    hasDecompose: true,
    paramsTip: '轻绳/内轨最高点临界速度 v临 = √(gR)；轻杆/管道最高点临界速度 v临 = 0，速度小于 √(gR) 时杆提供向外支持力',
    samples: [
      {
        text: '长 R=1.0 m 的轻绳系着质量 m=1 kg 的小球在竖直面内做圆周运动，最高点速度 v顶=4.0 m/s，g=10m/s²，求最高点与最低点的绳拉力及临界速度。',
        params: { supportType: 'rope', viewPoint: 'anim', m: 1, R: 1.0, vTop: 4.0, theta: 0, g: 10 },
      },
      {
        text: '长 R=1.0 m 的轻杆带着质量 m=1 kg 的小球在竖直面内转动，最高点速度 v顶=2.0 m/s（小于 √gR），观察最高点轻杆表现为向上的支持力。',
        params: { supportType: 'rod', viewPoint: 'top', m: 1, R: 1.0, vTop: 2.0, theta: 0, g: 10 },
      },
    ],
    paramDefs: [
      { key: 'm', label: '质量 m (kg)', min: 0.2, max: 10, step: 0.2, default: 1 },
      { key: 'R', label: '轨道半径 R (m)', min: 0.4, max: 5, step: 0.2, default: 1.0 },
      { key: 'vTop', label: '最高点速度 v顶', min: 0, max: 12, step: 0.2, default: 4.0 },
      { key: 'theta', label: '位置角 θ (°)', min: 0, max: 360, step: 5, default: 0 },
      { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
    ],
    getSubControls(p) {
      return {
        label: '约束类型与受力视图',
        switches: [
          { label: '轻绳 / 内轨 (v临=√gR)', active: p.supportType !== 'rod', params: { supportType: 'rope' } },
          { label: '轻杆 / 管道 (v临=0)', active: p.supportType === 'rod', params: { supportType: 'rod' } },
        ],
        presets: [
          { label: '最高点 (0°)', params: { viewPoint: 'top', theta: 0 } },
          { label: '最低点 (180°)', params: { viewPoint: 'bottom', theta: 180 } },
          { label: '任意角 (60°)', params: { viewPoint: 'custom', theta: 60 } },
          { label: '连续圆周动画', params: { viewPoint: 'anim' } },
        ],
      };
    },
    normalizeParams(p) {
      return {
        supportType: p.supportType === 'rod' ? 'rod' : 'rope',
        viewPoint: ['anim', 'top', 'bottom', 'custom'].includes(p.viewPoint) ? p.viewPoint : 'anim',
        m: clamp(pickNum(p, ['m', 'M'], 1), 0.1, 100),
        R: clamp(pickNum(p, ['R', 'L', 'r'], 1.0), 0.2, 50),
        vTop: clamp(pickNum(p, ['vTop', 'v0', 'v'], 4.0), 0, 50),
        theta: clamp(pickNum(p, ['theta', 'angle'], 0), 0, 360),
        g: clamp(pickNum(p, ['g'], 10), 1, 20),
      };
    },
    compute(p, t) {
      const G = p.m * p.g;
      const vCritRope = Math.sqrt(p.g * p.R);
      const vCrit = p.supportType === 'rod' ? 0 : vCritRope;
      const canPassTop = p.vTop >= vCrit - 1e-4;

      // 确定当前角度（0°=最高点，顺时针为正，180°=最低点）
      let angleDeg = p.theta;
      if (p.viewPoint === 'top') angleDeg = 0;
      else if (p.viewPoint === 'bottom') angleDeg = 180;
      else if (p.viewPoint === 'anim') {
        const avgOmega = Math.max(1.2, (p.vTop + Math.sqrt(p.vTop * p.vTop + 4 * p.g * p.R)) / (2 * p.R));
        angleDeg = ((p.theta + (avgOmega * t * 180) / Math.PI) % 360 + 360) % 360;
      }
      const rad = angleDeg * DEG2RAD;

      // 机械能守恒：v² = vTop² + 2gR(1 - cosθ)
      const vSq = Math.max(0, p.vTop * p.vTop + 2 * p.g * p.R * (1 - Math.cos(rad)));
      const v = Math.sqrt(vSq);
      const Fc = (p.m * vSq) / p.R;
      const FN = Fc - G * Math.cos(rad); // >0 指向圆心（拉力/向内弹力），<0 背离圆心（杆的向外支持力）
      const vBot = Math.sqrt(p.vTop * p.vTop + 4 * p.g * p.R);
      const FNTop = (p.m * p.vTop * p.vTop) / p.R - G;
      const FNBot = (p.m * vBot * vBot) / p.R + G;
      const detached = p.supportType === 'rope' && FN < -1e-4;
      return {
        G, vCrit, vCritRope, canPassTop, angleDeg, rad, v, Fc, FN,
        vBot, FNTop, FNBot, detached,
        fnType: p.supportType === 'rope'
          ? (detached ? '已脱离/松弛' : '指向圆心拉力/弹力')
          : (FN >= 0 ? '指向圆心拉力' : '背离圆心支持力'),
      };
    },
    getKpis(st) {
      return [
        { label: '当前速度 v', value: st.v.toFixed(2), unit: 'm/s' },
        { label: '约束力 F_N/T', value: st.FN.toFixed(1), unit: 'N' },
        { label: '最高点临界 v临', value: st.vCrit.toFixed(2), unit: 'm/s' },
        { label: '最低点速度 v底', value: st.vBot.toFixed(2), unit: 'm/s' },
      ];
    },
    getFormula(p, st) {
      return {
        main: p.supportType === 'rope'
          ? `轻绳/内轨：v_临 = √(gR) = ${st.vCritRope.toFixed(2)} m/s ｜ F_N + mg cosθ = mv^2/R`
          : `轻杆/管道：v_临 = 0 ｜ 临界变向 v = √(gR) = ${st.vCritRope.toFixed(2)} m/s`,
        sub: `最高点 F_顶 = ${st.FNTop.toFixed(1)} N，最低点 F_底 = ${st.FNBot.toFixed(1)} N（差值 ΔF = 6mg = ${(6 * st.G).toFixed(1)} N）。`,
      };
    },
    getThinkingSteps(p, st) {
      return [
        {
          title: '1. 区分约束模型与最高点临界速度',
          hint: '轻绳/内轨只能提供指向圆心的力，临界速度 √(gR)；轻杆/管道可拉可支，最高点临界速度为 0。',
          result: `当前为「${p.supportType === 'rope' ? '轻绳/内轨' : '轻杆/管道'}」，v_临 = ${st.vCrit.toFixed(2)} m/s，${st.canPassTop ? '能完整通过最高点。' : '低于临界速度，最高点前将脱离轨道！'}`,
        },
        {
          title: '2. 任意角 θ 处的动力学与能量方程',
          hint: '由机械能守恒求速度 v^2 = v_顶^2 + 2gR(1 − cosθ)，再沿径向列向心力方程。',
          result: `在 θ = ${st.angleDeg.toFixed(0)}° 处：v = ${st.v.toFixed(2)} m/s，F_向 = ${st.Fc.toFixed(1)} N，约束力 F_N = ${st.FN.toFixed(1)} N（${st.fnType}）。`,
        },
        {
          title: '3. 经典结论核对（最高点与最低点力差）',
          hint: '无阻力时，最低点与最高点弹力之差恒为 6mg（杆模型含符号）。',
          result: `F_底 − F_顶 = ${st.FNBot.toFixed(1)} − (${st.FNTop.toFixed(1)}) = ${(st.FNBot - st.FNTop).toFixed(1)} N = 6mg。`,
        },
      ];
    },
    getSceneMeta(st) {
      return `θ=${st.angleDeg.toFixed(0)}° · ${st.fnType}`;
    },
    getFbdMeta(st) {
      return `F向=${st.Fc.toFixed(1)}N · G=${st.G.toFixed(1)}N · FN=${st.FN.toFixed(1)}N`;
    },
    getDuration(p) {
      const avgOmega = Math.max(1.2, (p.vTop + Math.sqrt(p.vTop * p.vTop + 4 * p.g * p.R)) / (2 * p.R));
      const T = (2 * Math.PI) / avgOmega;
      return Math.round(clamp(T * 2.0, 2.0, 12.0) * 10) / 10;
    },
    getChartSeries(p, mode) {
      const dur = this.getDuration(p);
      const pts = [];
      for (let i = 0; i <= 72; i++) {
        const t = (dur * i) / 72;
        const st = this.compute({ ...p, viewPoint: 'anim' }, t);
        pts.push({ t, y: mode === 'v' ? st.v : st.FN });
      }
      return {
        pts,
        label: mode === 'v' ? '速率-时间 (v-t) 周期变化' : '约束力-时间 (FN-t) 曲线',
        unit: mode === 'v' ? 'm/s' : 'N',
      };
    },
    drawScene(canvas, p, t, st, showDecompose, viewOpts = {}) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 8);
      const showForces = viewOpts.showForces !== false;

      const cx = w * 0.48;
      const cy = h * 0.52;
      const rPx = Math.min(w, h) * 0.36;

      // Layer 1: 竖直轨道（绳/内轨单圈，杆/管道双圈）与参考竖直线
      ctx.save();
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.2)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, cy - rPx - 14);
      ctx.lineTo(cx, cy + rPx + 14);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = p.supportType === 'rod' ? '#0f6252' : 'rgba(15, 98, 82, 0.45)';
      ctx.lineWidth = p.supportType === 'rod' ? 2.4 : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();
      if (p.supportType === 'rod') {
        ctx.strokeStyle = 'rgba(15, 98, 82, 0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, rPx - 8, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 最高点与最低点小圆点标注
      ctx.fillStyle = '#0f6252';
      ctx.beginPath();
      ctx.arc(cx, cy - rPx, 3.5, 0, Math.PI * 2);
      ctx.arc(cx, cy + rPx, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Layer 2: 绳/杆与小球
      const bx = cx + rPx * Math.sin(st.rad);
      const by = cy - rPx * Math.cos(st.rad);
      ctx.strokeStyle = p.supportType === 'rod' ? '#0f3d35' : '#475569';
      ctx.lineWidth = p.supportType === 'rod' ? 3.5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.fillStyle = '#0f3d35';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();

      if (st.angleDeg > 6 && st.angleDeg < 354) {
        drawAngleArc(ctx, cx, cy, 24, -Math.PI / 2, -Math.PI / 2 + st.rad, `θ=${st.angleDeg.toFixed(0)}°`, '#0f6252', placer);
      }

      // Layer 3: 切向速度与约束力箭头
      if (showForces) {
        const tx = Math.cos(st.rad);
        const ty = Math.sin(st.rad);
        const vLen = clamp(st.v * 9, 18, 56);
        drawArrow(ctx, bx, by, bx + tx * vLen, by + ty * vLen, '#2563eb', 2.4);
        placer.add(`v=${st.v.toFixed(1)}`, bx + tx * (vLen + 10), by + ty * (vLen + 10), '#2563eb', 'center', true, 10.5);

        if (!st.detached && Math.abs(st.FN) > 0.1) {
          const rx = -Math.sin(st.rad);
          const ry = Math.cos(st.rad); // 指向圆心
          const sign = Math.sign(st.FN);
          const fLen = clamp(Math.abs(st.FN) * 1.4, 20, 50);
          drawArrow(ctx, bx, by, bx + sign * rx * fLen, by + sign * ry * fLen, '#059669', 2.4);
        }
      }

      ctx.fillStyle = st.detached ? '#dc2626' : '#0f6252';
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Layer 4: 临界速度与状态标注
      placer.add(`最高点 v临=${p.supportType === 'rope' ? `√(gR)=${st.vCritRope.toFixed(2)}` : '0'} m/s`, 16, 18, st.canPassTop ? '#0f6252' : '#dc2626', 'left', true, 11);
      placer.add(`R=${p.R}m`, cx + 10, cy + 10, '#4e635d', 'left', true, 10.5);
      placer.add(`最低点 v=${st.vBot.toFixed(1)}m/s`, cx, cy + rPx + 16, '#4e635d', 'center', true, 10.5);
      placer.flush();
    },
    drawFbd(canvas, p, st, showDecompose) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 6);
      const cx = w / 2, cy = h / 2;
      const sc = 64 / Math.max(st.G, Math.abs(st.FN), st.Fc, 1);
      const rx = -Math.sin(st.rad), ry = Math.cos(st.rad); // 指向圆心

      // 径向辅助虚线
      ctx.save();
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.16)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx - rx * 86, cy - ry * 86);
      ctx.lineTo(cx + rx * 86, cy + ry * 86);
      ctx.stroke();
      ctx.restore();

      if (showDecompose) {
        drawArrow(ctx, cx, cy, cx + rx * st.Fc * sc, cy + ry * st.Fc * sc, '#d97706', 2, true);
        placer.add(`F向(${st.Fc.toFixed(1)})`, cx + rx * (st.Fc * sc + 14), cy + ry * (st.Fc * sc + 14), '#d97706', 'center', true, 10.5);
      }

      drawArrow(ctx, cx, cy, cx, cy + st.G * sc, '#dc2626', 2.8);
      placer.add(`G(${st.G.toFixed(1)}N)`, cx + 10, cy + st.G * sc + 6, '#dc2626', 'left', true, 10.5);

      if (!st.detached && Math.abs(st.FN) > 0.1) {
        const sign = Math.sign(st.FN);
        const fl = Math.max(20, Math.abs(st.FN) * sc);
        drawArrow(ctx, cx, cy, cx + sign * rx * fl, cy + sign * ry * fl, '#059669', 2.8);
        placer.add(`${sign >= 0 ? 'T/N拉' : 'N支'}(${Math.abs(st.FN).toFixed(1)}N)`, cx + sign * rx * (fl + 10), cy + sign * ry * (fl + 10), '#059669', 'center', true, 10.5);
      } else if (st.detached) {
        placer.add('绳松弛/脱轨 (FN=0)', cx, 22, '#dc2626', 'center', true, 11);
      }

      ctx.fillStyle = '#132520';
      ctx.beginPath();
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      placer.flush();
    },
  };

  // =========================================================================
  // 5. 卫星变轨 / 天体运动（orbit）
  // =========================================================================
  Lab.MODELS.orbit = {
    id: 'orbit',
    title: '卫星变轨与天体运动（轨道 1·2·3）',
    duration: 6.0,
    hasDecompose: false,
    paramsTip: '近地点 P 点火加速离心进入椭圆轨道 2，远地点 A 再次点火加速圆化进入高圆轨道 3；切点处同点加速度相等',
    samples: [
      {
        text: '某卫星先在半径 r1=7×10³ km 的近地圆轨道 1 运行，在近地点 P 点火加速进入椭圆转移轨道 2，到达远地点 A（r2=21×10³ km）再次点火进入高圆轨道 3，比较各点速度、加速度与变轨原理。',
        params: { orbitStage: 'auto', r1: 7, r2: 21, GM: 400, m: 1000 },
      },
      {
        text: '同步卫星变轨问题：近地圆轨道 r1=6.6×10³ km 变轨至高圆轨道 r2=42×10³ km，比较轨道 1、2、3 在切点 P 和 A 的速度与向心加速度。',
        params: { orbitStage: 'o2', r1: 6.6, r2: 42, GM: 400, m: 1200 },
      },
    ],
    paramDefs: [
      { key: 'r1', label: '低轨半径 r1 (10³km)', min: 6.5, max: 18, step: 0.5, default: 7 },
      { key: 'r2', label: '高轨半径 r2 (10³km)', min: 10, max: 45, step: 1, default: 21 },
      { key: 'GM', label: '引力常量 GM', min: 100, max: 800, step: 20, default: 400 },
      { key: 'm', label: '卫星质量 m (kg)', min: 200, max: 5000, step: 100, default: 1000 },
    ],
    getSubControls(p) {
      return {
        label: '轨道阶段选择',
        switches: [
          { label: '全流程自动变轨', active: p.orbitStage === 'auto', params: { orbitStage: 'auto' } },
          { label: '轨道 1（低圆）', active: p.orbitStage === 'o1', params: { orbitStage: 'o1' } },
          { label: '轨道 2（椭圆变轨）', active: p.orbitStage === 'o2', params: { orbitStage: 'o2' } },
          { label: '轨道 3（高圆）', active: p.orbitStage === 'o3', params: { orbitStage: 'o3' } },
        ],
        presets: [
          { label: '经典 1:3 霍曼转移', params: { r1: 7, r2: 21, GM: 400 } },
          { label: '同步卫星大跨度变轨', params: { r1: 6.6, r2: 42, GM: 400 } },
        ],
      };
    },
    normalizeParams(p) {
      const toThousandKm = (val, fallback) => {
        if (!Number.isFinite(val) || val <= 0) return fallback;
        if (val > 1e5) return val / 1e6; // 米 -> 10^3 km
        if (val > 200) return val / 1e3; // 千米 -> 10^3 km
        return val;
      };
      const r1Raw = toThousandKm(pickNum(p, ['r1', 'R1'], 7), 7);
      const r2Raw = toThousandKm(pickNum(p, ['r2', 'R2'], 21), 21);
      const r1 = clamp(Math.round(r1Raw * 10) / 10, 4, 40);
      const r2 = Math.max(r1 + 2, clamp(Math.round(r2Raw * 10) / 10, 6, 80));
      return {
        orbitStage: ['auto', 'o1', 'o2', 'o3'].includes(p.orbitStage) ? p.orbitStage : 'auto',
        r1,
        r2,
        GM: clamp(pickNum(p, ['GM'], 400), 50, 2000),
        m: clamp(pickNum(p, ['m', 'M'], 1000), 50, 20000),
      };
    },
    compute(p, t) {
      // GM 单位 10^12 m^3/s^2，r 单位 10^6 m (10^3 km) → v = √(GM/r) 单位 km/s，a = GM/r^2 单位 m/s^2
      const aSemi = (p.r1 + p.r2) / 2;
      const ecc = (p.r2 - p.r1) / (p.r2 + p.r1);
      const v1 = Math.sqrt(p.GM / p.r1);
      const v3 = Math.sqrt(p.GM / p.r2);
      const v2P = Math.sqrt(p.GM * (2 / p.r1 - 1 / aSemi));
      const v2A = Math.sqrt(p.GM * (2 / p.r2 - 1 / aSemi));
      const dv1 = v2P - v1;
      const dv2 = v3 - v2A;
      const aP = p.GM / (p.r1 * p.r1);
      const aA = p.GM / (p.r2 * p.r2);

      // 确定当前所处轨道与真近点角 nu（nu=0 在右侧近地点 P，nu=π 在左侧远地点 A）
      let curOrbit = p.orbitStage;
      let nu = 0;
      let burnTip = '匀速圆周运行';
      const dur = this.getDuration(p);
      const t1 = dur / 3;
      const t2 = (dur * 2) / 3;
      if (p.orbitStage === 'auto') {
        if (t < t1) {
          curOrbit = 'o1';
          nu = (t / t1) * Math.PI * 2;
          burnTip = t > t1 * 0.86 ? '近地点 P 点火加速离心！(+Δv1)' : '轨道 1：低圆轨道运行';
        } else if (t < t2) {
          curOrbit = 'o2';
          nu = ((t - t1) / (t2 - t1)) * Math.PI; // 从 P(0) 飞到 A(π)
          burnTip = t < t1 + 0.25 ? 'P 点刚点火加速，离心攀升' : t > t2 - 0.25 ? '远地点 A 再次点火加速入轨！(+Δv2)' : '轨道 2：椭圆转移（减速攀升）';
        } else {
          curOrbit = 'o3';
          nu = Math.PI + ((t - t2) / (dur - t2)) * Math.PI * 2;
          burnTip = '轨道 3：高圆轨道稳定运行（速度更慢）';
        }
      } else if (p.orbitStage === 'o1') {
        nu = (t / dur) * Math.PI * 2;
        burnTip = '轨道 1：低圆轨道（若在 P 加速则离心变轨）';
      } else if (p.orbitStage === 'o2') {
        nu = (t / dur) * Math.PI * 2;
        burnTip = Math.sin(nu) >= 0 ? '椭圆轨道 2：近地点→远地点（引力做负功减速）' : '椭圆轨道 2：远地点→近地点（引力做正功加速）';
      } else {
        nu = Math.PI + (t / dur) * Math.PI * 2;
        burnTip = '轨道 3：高圆轨道（若在 A 减速则向心降轨）';
      }

      const rCur = curOrbit === 'o1'
        ? p.r1
        : curOrbit === 'o3'
        ? p.r2
        : (aSemi * (1 - ecc * ecc)) / (1 + ecc * Math.cos(nu));
      const vCur = curOrbit === 'o1'
        ? v1
        : curOrbit === 'o3'
        ? v3
        : Math.sqrt(p.GM * (2 / rCur - 1 / aSemi));
      const aCur = p.GM / (rCur * rCur);

      return {
        aSemi, ecc, v1, v3, v2P, v2A, dv1, dv2, aP, aA,
        curOrbit, nu, rCur, vCur, aCur, burnTip,
      };
    },
    getKpis(st) {
      return [
        { label: '当前速率 v', value: st.vCur.toFixed(2), unit: 'km/s' },
        { label: '向心加速度 a', value: st.aCur.toFixed(2), unit: 'm/s²' },
        { label: 'P点点火 Δv1', value: `+${st.dv1.toFixed(2)}`, unit: 'km/s' },
        { label: 'A点点火 Δv2', value: `+${st.dv2.toFixed(2)}`, unit: 'km/s' },
      ];
    },
    getFormula(p, st) {
      return {
        main: `速度大小：v_{2P}(${st.v2P.toFixed(2)}) > v_1(${st.v1.toFixed(2)}) > v_3(${st.v3.toFixed(2)}) > v_{2A}(${st.v2A.toFixed(2)}) km/s`,
        sub: `切点加速度相等：a_{1P} = a_{2P} = ${st.aP.toFixed(2)} m/s^2，a_{2A} = a_{3A} = ${st.aA.toFixed(2)} m/s^2（仅由距地心距离 r 决定）。`,
      };
    },
    getThinkingSteps(p, st) {
      return [
        {
          title: '1. 高低圆轨道速度比较（高轨低速大周期）',
          hint: '由 GMm/r^2 = mv^2/r 得 v = √(GM/r)，轨道半径越大，环绕线速度越小。',
          result: `轨道 1：v_1 = ${st.v1.toFixed(2)} km/s；轨道 3：v_3 = ${st.v3.toFixed(2)} km/s（v_1 > v_3）。`,
        },
        {
          title: '2. 近地点 P 与远地点 A 点火变轨原理',
          hint: '加速时所需向心力 mv^2/r > 万有引力，卫星做离心运动升轨；减速时做向心运动降轨。',
          result: `P 点加速 +${st.dv1.toFixed(2)} km/s 进入椭圆轨道 2（v_{2P}=${st.v2P.toFixed(2)}）；A 点再加速 +${st.dv2.toFixed(2)} km/s 入高圆轨道 3。`,
        },
        {
          title: '3. 高考高频易错点：切点处加速度比较',
          hint: '加速度由万有引力决定 a = GM/r^2，与所在轨道形状和瞬时速度无关！',
          result: `在 P 点：a_{1P} = a_{2P} = ${st.aP.toFixed(2)} m/s^2；在 A 点：a_{2A} = a_{3A} = ${st.aA.toFixed(2)} m/s^2。`,
        },
      ];
    },
    getSceneMeta(st) {
      return st.burnTip;
    },
    getFbdMeta(st) {
      return `切点原理 · aP=${st.aP.toFixed(2)} · aA=${st.aA.toFixed(2)} m/s²`;
    },
    getDuration(p) {
      const ratio = p.r2 / Math.max(p.r1, 1);
      return Math.round(clamp(4.2 + ratio * 0.6, 4.5, 12.0) * 10) / 10;
    },
    getChartSeries(p, mode) {
      const dur = this.getDuration(p);
      const pts = [];
      for (let i = 0; i <= 90; i++) {
        const t = (dur * i) / 90;
        const st = this.compute(p, t);
        pts.push({ t, y: mode === 'v' ? st.vCur : st.rCur });
      }
      return {
        pts,
        label: mode === 'v' ? '变轨全过程速率 (v-t) 阶跃图' : '距地心距离 (r-t) 变化',
        unit: mode === 'v' ? 'km/s' : '10³km',
      };
    },
    drawScene(canvas, p, t, st, showDecompose, viewOpts = {}) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 8);
      const showForces = viewOpts.showForces !== false;

      // 坐标系映射到画布（地心略偏右，给左侧远地点留出空间）
      const maxR = p.r2;
      const scale = Math.min(w * 0.41, h * 0.43) / maxR;
      const ex = w * 0.54;
      const ey = h * 0.52;
      const r1Px = Math.max(24, p.r1 * scale);
      const r2Px = Math.max(r1Px + 24, p.r2 * scale);

      // 椭圆轨道 2 参数（右端切 P=ex+r1Px，左端切 A=ex-r2Px）
      const ellCx = ex - (r2Px - r1Px) / 2;
      const ellRx = (r1Px + r2Px) / 2;
      const ellRy = Math.sqrt(r1Px * r2Px);

      // Layer 1: 三条轨道与切点 P / A
      // 轨道 3（高圆）
      ctx.strokeStyle = st.curOrbit === 'o3' ? '#0f6252' : 'rgba(15, 98, 82, 0.35)';
      ctx.lineWidth = st.curOrbit === 'o3' ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.arc(ex, ey, r2Px, 0, Math.PI * 2);
      ctx.stroke();

      // 轨道 2（椭圆转移）
      ctx.save();
      ctx.strokeStyle = st.curOrbit === 'o2' ? '#d97706' : 'rgba(217, 119, 6, 0.55)';
      ctx.lineWidth = st.curOrbit === 'o2' ? 2.6 : 1.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(ellCx, ey, ellRx, ellRy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 轨道 1（低圆）
      ctx.strokeStyle = st.curOrbit === 'o1' ? '#2563eb' : 'rgba(37, 99, 235, 0.45)';
      ctx.lineWidth = st.curOrbit === 'o1' ? 2.6 : 1.7;
      ctx.beginPath();
      ctx.arc(ex, ey, r1Px, 0, Math.PI * 2);
      ctx.stroke();

      // 近地点 P & 远地点 A 切点标注
      const pX = ex + r1Px, pY = ey;
      const aX = ex - r2Px, aY = ey;
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(pX, pY, 4.5, 0, Math.PI * 2);
      ctx.arc(aX, aY, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Layer 2: 中心天体（地球）与当前卫星
      const earthR = Math.max(10, Math.min(18, r1Px * 0.45));
      const eGrad = ctx.createRadialGradient(ex - 3, ey - 3, 2, ex, ey, earthR);
      eGrad.addColorStop(0, '#38bdf8');
      eGrad.addColorStop(1, '#0f6252');
      ctx.fillStyle = eGrad;
      ctx.beginPath();
      ctx.arc(ex, ey, earthR, 0, Math.PI * 2);
      ctx.fill();

      // 计算卫星屏幕位置（逆时针旋转：nu=0 在右侧 P，nu=π/2 在上方，nu=π 在左侧 A）
      let sx, sy, vxDir, vyDir;
      if (st.curOrbit === 'o1') {
        sx = ex + r1Px * Math.cos(st.nu);
        sy = ey - r1Px * Math.sin(st.nu);
        vxDir = -Math.sin(st.nu);
        vyDir = -Math.cos(st.nu);
      } else if (st.curOrbit === 'o3') {
        sx = ex + r2Px * Math.cos(st.nu);
        sy = ey - r2Px * Math.sin(st.nu);
        vxDir = -Math.sin(st.nu);
        vyDir = -Math.cos(st.nu);
      } else {
        const rPx = st.rCur * scale;
        sx = ex + rPx * Math.cos(st.nu);
        sy = ey - rPx * Math.sin(st.nu);
        // 数值切向方向
        const dnu = 0.02;
        const rNext = ((st.aSemi * (1 - st.ecc * st.ecc)) / (1 + st.ecc * Math.cos(st.nu + dnu))) * scale;
        const dx = rNext * Math.cos(st.nu + dnu) - rPx * Math.cos(st.nu);
        const dy = -(rNext * Math.sin(st.nu + dnu) - rPx * Math.sin(st.nu));
        const dl = Math.hypot(dx, dy) || 1;
        vxDir = dx / dl;
        vyDir = dy / dl;
      }

      // Layer 3: 卫星速度箭头 v 与指向地心的加速度/引力箭头 a
      if (showForces) {
        const vLen = clamp(st.vCur * 4.5, 22, 48);
        drawArrow(ctx, sx, sy, sx + vxDir * vLen, sy + vyDir * vLen, '#2563eb', 2.4);
        placer.add(`v=${st.vCur.toFixed(1)}`, sx + vxDir * (vLen + 10), sy + vyDir * (vLen + 10), '#2563eb', 'center', true, 10.5);

        const toEx = ex - sx;
        const toEy = ey - sy;
        const toLen = Math.hypot(toEx, toEy) || 1;
        const aLen = clamp(18 + st.aCur * 3.5, 20, Math.min(44, toLen - earthR - 4));
        if (aLen > 8) {
          drawArrow(ctx, sx, sy, sx + (toEx / toLen) * aLen, sy + (toEy / toLen) * aLen, '#dc2626', 2.4);
          placer.add('a/F万', sx + (toEx / toLen) * (aLen + 10), sy + (toEy / toLen) * (aLen + 10), '#dc2626', 'center', true, 10);
        }
      }

      ctx.fillStyle = '#0f3d35';
      ctx.beginPath();
      ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Layer 4: 轨道号与点火变轨提示（防重叠）
      placer.add('轨道1', ex + r1Px * 0.72, ey - r1Px * 0.72 - 8, '#2563eb', 'left', true, 10.5);
      placer.add('轨道2(椭圆)', ellCx, ey - ellRy - 10, '#d97706', 'center', true, 10.5);
      placer.add('轨道3(高圆)', ex + r2Px * 0.62, ey + r2Px * 0.78, '#0f6252', 'left', true, 10.5);
      placer.add('近地点P · 加速离心(+Δv1)', pX + 10, pY + 14, '#b45309', 'left', true, 10.5);
      placer.add('远地点A · 加速入轨/减速降轨', aX + 4, aY - 18, '#0f6252', 'left', true, 10.5);
      placer.add(st.burnTip, 14, 16, '#0f3d35', 'left', true, 11);
      placer.flush();
    },
    drawFbd(canvas, p, st) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 6);
      const midX = w * 0.5;
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.14)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(midX, 16);
      ctx.lineTo(midX, h - 16);
      ctx.stroke();
      ctx.setLineDash([]);

      // 左：近地点 P 变轨（F万 < mv²/r → 离心）
      const px = midX * 0.5, py = h * 0.56;
      placer.add('近地点 P 点火加速', px, 18, '#b45309', 'center', false, 11);
      drawArrow(ctx, px, py, px - 36, py, '#dc2626', 2.6);
      placer.add('F万', px - 42, py - 10, '#dc2626', 'right', true, 10);
      drawArrow(ctx, px, py, px, py - 58, '#2563eb', 2.8);
      placer.add(`v2P=${st.v2P.toFixed(1)}`, px + 8, py - 54, '#2563eb', 'left', true, 10);
      placer.add('F万 < mv²/r → 离心升轨', px, h - 22, '#b45309', 'center', true, 10);
      ctx.fillStyle = '#0f3d35';
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();

      // 右：远地点 A 变轨（加速入高圆 / 减速降轨）
      const ax = midX + (w - midX) * 0.5, ay = h * 0.56;
      placer.add('远地点 A 入轨对比', ax, 18, '#0f6252', 'center', false, 11);
      drawArrow(ctx, ax, ay, ax + 32, ay, '#dc2626', 2.6);
      placer.add('F万', ax + 36, ay - 10, '#dc2626', 'left', true, 10);
      drawArrow(ctx, ax, ay, ax, ay + 48, '#2563eb', 2.6);
      placer.add(`v3=${st.v3.toFixed(1)}`, ax - 8, ay + 46, '#2563eb', 'right', true, 10);
      placer.add('加速入轨3 · 减速向心降轨', ax, h - 22, '#0f6252', 'center', true, 10);
      ctx.fillStyle = '#0f3d35';
      ctx.beginPath();
      ctx.arc(ax, ay, 5, 0, Math.PI * 2);
      ctx.fill();
      placer.flush();
    },
  };

  // =========================================================================
  // 6. 共点力平衡 / 双绳吊运（equilibrium：支持双绳斜上拉 & 高处上拉+地面下拉）
  // =========================================================================
  Lab.MODELS.equilibrium = {
    id: 'equilibrium',
    title: '共点力平衡（双绳吊运 / 三力平衡）',
    duration: 4.0,
    hasDecompose: true,
    paramsTip: '支持「高处绳 P 上拉 + 地面绳 Q 斜下拉」（2024新课标卷第24题）与经典「双绳斜上悬挂」一键切换，实时求解双绳拉力与总功',
    samples: [
      {
        text: '将质量 m=42 kg 的重物从高层楼房窗外缓慢竖直下降（h=10 m），高处绳 P 与竖直方向夹角 α=37°，地面绳 Q 与竖直方向夹角 β=53°（sin37°=0.6），g=10 m/s²，求两绳拉力及下降过程中两绳拉力所做总功。',
        params: { qDir: 'down', m: 42, alpha: 37, beta: 53, h: 10, g: 10 },
      },
      {
        text: '质量 m=10 kg 的重物由两根轻绳 P、Q 斜向上对称或非对称悬挂静止，P 绳与竖直方向成 37°，Q 绳与竖直方向成 53°，g=10 m/s²，求两绳拉力。',
        params: { qDir: 'up', m: 10, alpha: 37, beta: 53, h: 6, g: 10 },
      },
    ],
    paramDefs: [
      { key: 'm', label: '重物质量 m (kg)', min: 1, max: 100, step: 1, default: 42 },
      { key: 'alpha', label: 'P绳竖直角 α (°)', min: 5, max: 75, step: 1, default: 37 },
      { key: 'beta', label: 'Q绳竖直角 β (°)', min: 5, max: 75, step: 1, default: 53 },
      { key: 'h', label: '下降高度 h (m)', min: 1, max: 30, step: 1, default: 10 },
      { key: 'g', label: '重力加速度 g', min: 9.5, max: 10.5, step: 0.1, default: 10 },
    ],
    getSubControls(p) {
      return {
        label: '双绳受力结构',
        switches: [
          { label: '高处 P 上拉 + 地面 Q 下拉（楼房吊运）', active: p.qDir !== 'up', params: { qDir: 'down' } },
          { label: '双绳 P、Q 均斜向上悬挂', active: p.qDir === 'up', params: { qDir: 'up' } },
        ],
        presets: [
          { label: '2024新课标第24题 (42kg, 37°/53°)', params: { qDir: 'down', m: 42, alpha: 37, beta: 53, h: 10, g: 10 } },
          { label: '经典双绳上吊 (10kg, 37°/53°)', params: { qDir: 'up', m: 10, alpha: 37, beta: 53, h: 6, g: 10 } },
        ],
      };
    },
    normalizeParams(p) {
      const qDir = p.qDir === 'up' ? 'up' : 'down';
      let alpha = clamp(pickNum(p, ['alpha', 'theta1', 'theta'], 37), 5, 78);
      let beta = clamp(pickNum(p, ['beta', 'theta2'], 53), 5, 78);
      if (qDir === 'down' && beta <= alpha + 2) {
        beta = Math.min(80, alpha + 8);
      }
      return {
        qDir,
        m: clamp(pickNum(p, ['m', 'M'], 42), 0.5, 500),
        alpha,
        beta,
        h: clamp(pickNum(p, ['h', 'h0'], 10), 1, 100),
        g: clamp(pickNum(p, ['g'], 10), 1, 20),
      };
    },
    getDuration(p) {
      return Math.round(clamp(p.h / 2.2, 2.5, 10.0) * 10) / 10;
    },
    compute(p, t) {
      const aRad = p.alpha * DEG2RAD;
      const bRad = p.beta * DEG2RAD;
      const G = p.m * p.g;
      // 水平方向平衡：TP sinα = TQ sinβ
      // 竖直方向平衡：
      //   qDir='down'（Q 绳在地面斜向下拉）：TP cosα - TQ cosβ = G  =>  det = sin(β - α)
      //   qDir='up'  （Q 绳斜向上拉）      ：TP cosα + TQ cosβ = G  =>  det = sin(α + β)
      const det = p.qDir === 'down' ? Math.sin(bRad - aRad) : Math.sin(aRad + bRad);
      const safeDet = Math.max(0.02, Math.abs(det));
      const TP = (G * Math.sin(bRad)) / safeDet;
      const TQ = (G * Math.sin(aRad)) / safeDet;
      const dur = this.getDuration(p);
      const frac = clamp(t / Math.max(dur, 0.1), 0, 1);
      const drop = p.h * frac;
      const y = Math.max(0, p.h - drop);
      const WTotal = -G * p.h;
      const WCur = -G * drop;
      return { G, TP, TQ, aRad, bRad, drop, y, WTotal, WCur, frac };
    },
    getKpis(st) {
      return [
        { label: 'P绳拉力 TP', value: st.TP.toFixed(1), unit: 'N' },
        { label: 'Q绳拉力 TQ', value: st.TQ.toFixed(1), unit: 'N' },
        { label: '当前高度 y', value: st.y.toFixed(2), unit: 'm' },
        { label: '两绳总功 W总', value: st.WTotal.toFixed(0), unit: 'J' },
      ];
    },
    getFormula(p, st) {
      const vertEq = p.qDir === 'down'
        ? `T_P cosα − T_Q cosβ = mg`
        : `T_P cosα + T_Q cosβ = mg`;
      return {
        main: `T_P sinα = T_Q sinβ，${vertEq} ｜ W_总 = −mgh = ${st.WTotal.toFixed(0)} J`,
        sub: `重力 G = ${st.G.toFixed(1)} N → 解得 T_P = ${st.TP.toFixed(1)} N，T_Q = ${st.TQ.toFixed(1)} N（缓慢下降动能变化 ΔE_k = 0，由动能定理直接得 W_总 = −mgh）。`,
      };
    },
    getThinkingSteps(p, st) {
      const is2024 = p.qDir === 'down' && Math.abs(p.alpha - 37) < 0.5 && Math.abs(p.beta - 53) < 0.5 && Math.abs(p.m - 42) < 0.5;
      return [
        {
          title: '1. 明确三力方向（极易错点：Q 绳拉向地面！）',
          hint: p.qDir === 'down'
            ? '高处绳 P 斜向上拉重物（与竖直夹角 α），地面绳 Q 斜向下拉重物（与竖直夹角 β），重力 G 竖直向下。'
            : '两根绳子 P、Q 均斜向上提拉重物，水平分力相互抵消，竖直分力之和平衡重力。',
          result: `重力 G = mg = ${st.G.toFixed(1)} N；水平平衡：T_P sin${p.alpha}° = T_Q sin${p.beta}°。`,
        },
        {
          title: '2. 正交分解联立求解 T_P 与 T_Q',
          hint: p.qDir === 'down'
            ? '竖直方向平衡方程是 T_P cosα − T_Q cosβ = mg（切勿错写成加号！）。'
            : '竖直方向平衡方程是 T_P cosα + T_Q cosβ = mg。',
          result: `解得 T_P = ${st.TP.toFixed(1)} N，T_Q = ${st.TQ.toFixed(1)} N${is2024 ? '（按高考指定 sin37°=0.6、cos37°=0.8 精确得 T_P = 1200 N，T_Q = 900 N）' : ''}。`,
        },
        {
          title: '3. 用动能定理一步求两绳总功',
          hint: '重物「缓慢」竖直下降，初末动能均为 0，变力做功无需积分，直接由 W_G + W_绳 = ΔE_k = 0 求解。',
          result: `重力做功 W_G = mgh = ${(st.G * p.h).toFixed(0)} J → 两绳总功 W_总 = −mgh = ${st.WTotal.toFixed(0)} J。`,
        },
      ];
    },
    getSceneMeta(st) {
      return `缓慢平衡下降 · 当前已做功 ${st.WCur.toFixed(0)} J`;
    },
    getFbdMeta(st) {
      return `TP=${st.TP.toFixed(0)}N · TQ=${st.TQ.toFixed(0)}N · G=${st.G.toFixed(0)}N`;
    },
    getChartSeries(p, mode) {
      const dur = this.getDuration(p);
      const pts = [];
      for (let i = 0; i <= 60; i++) {
        const t = (dur * i) / 60;
        const st = this.compute(p, t);
        pts.push({ t, y: mode === 'v' ? st.WCur : st.y });
      }
      return {
        pts,
        label: mode === 'v' ? '两绳累计做功 (W-t) 曲线' : '重物离地高度 (y-t) 曲线',
        unit: mode === 'v' ? 'J' : 'm',
      };
    },
    drawScene(canvas, p, t, st, showDecompose, viewOpts = {}) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 8);
      const showForces = viewOpts.showForces !== false;

      const groundY = h - 26;
      const wallX = 72;
      const objX = w * 0.44;
      const objY = 66 + st.frac * (groundY - 102);

      // Layer 1: 楼房墙面与地面
      if (p.qDir === 'down') {
        ctx.fillStyle = '#e2eee9';
        ctx.fillRect(16, 18, wallX - 16, groundY - 18);
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(wallX, 18);
        ctx.lineTo(wallX, groundY);
        ctx.lineTo(w - 16, groundY);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#0f3d35';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(40, 24);
        ctx.lineTo(w - 40, 24);
        ctx.stroke();
      }

      // 竖直参考虚线
      ctx.save();
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.25)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(objX, 24);
      ctx.lineTo(objX, groundY);
      ctx.stroke();
      ctx.restore();

      // Layer 2: 两根绳子 P、Q 与重物
      const pLen = 110;
      const pEndX = objX - Math.sin(st.aRad) * pLen;
      const pEndY = objY - Math.cos(st.aRad) * pLen;
      const qLen = 110;
      const qEndX = objX + Math.sin(st.bRad) * qLen;
      const qEndY = p.qDir === 'down' ? objY + Math.cos(st.bRad) * qLen : objY - Math.cos(st.bRad) * qLen;

      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(objX, objY);
      ctx.lineTo(pEndX, pEndY);
      ctx.stroke();

      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(objX, objY);
      ctx.lineTo(qEndX, qEndY);
      ctx.stroke();

      drawAngleArc(ctx, objX, objY, 26, -Math.PI / 2 - st.aRad, -Math.PI / 2, `α=${p.alpha}°`, '#2563eb', placer);
      if (p.qDir === 'down') {
        drawAngleArc(ctx, objX, objY, 26, Math.PI / 2 - st.bRad, Math.PI / 2, `β=${p.beta}°`, '#059669', placer);
      } else {
        drawAngleArc(ctx, objX, objY, 26, -Math.PI / 2, -Math.PI / 2 + st.bRad, `β=${p.beta}°`, '#059669', placer);
      }

      // Layer 3: 矢量箭头
      if (showForces) {
        drawArrow(ctx, objX, objY, objX - Math.sin(st.aRad) * 62, objY - Math.cos(st.aRad) * 62, '#2563eb', 2.8);
        drawArrow(ctx, objX, objY, objX + Math.sin(st.bRad) * 56, objY + (p.qDir === 'down' ? 1 : -1) * Math.cos(st.bRad) * 56, '#059669', 2.8);
        drawArrow(ctx, objX, objY, objX, objY + 56, '#dc2626', 2.8);
      }

      // 重物方块
      ctx.fillStyle = '#0f6252';
      ctx.beginPath();
      ctx.roundRect(objX - 24, objY - 16, 48, 32, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${p.m}kg`, objX, objY);

      // Layer 4: 防重叠标签
      placer.add(`绳P (TP=${st.TP.toFixed(0)}N)`, pEndX - 4, pEndY, '#2563eb', 'right', true, 11);
      placer.add(`绳Q (TQ=${st.TQ.toFixed(0)}N)`, qEndX + 6, qEndY, '#059669', 'left', true, 11);
      if (showForces) {
        placer.add(`G=${st.G.toFixed(0)}N`, objX - 10, objY + 58, '#dc2626', 'right', true, 11);
      }
      placer.add(`高处楼房 · h=${p.h}m`, w - 16, 18, '#0f6252', 'right', true, 11);
      placer.flush();
    },
    drawFbd(canvas, p, st, showDecompose) {
      const { ctx, w, h } = setupHiDPICanvas(canvas);
      const placer = new LabelPlacer(ctx, w, h, 6);
      const cx = w * 0.5, cy = h * 0.5;
      const sc = 78 / Math.max(st.TP, st.TQ, st.G, 1);

      // 坐标轴虚线
      ctx.save();
      ctx.strokeStyle = 'rgba(15, 61, 53, 0.16)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx - 95, cy);
      ctx.lineTo(cx + 95, cy);
      ctx.moveTo(cx, cy - 95);
      ctx.lineTo(cx, cy + 95);
      ctx.stroke();
      ctx.restore();

      const px = -Math.sin(st.aRad) * st.TP * sc;
      const py = -Math.cos(st.aRad) * st.TP * sc;
      const qx = Math.sin(st.bRad) * st.TQ * sc;
      const qy = (p.qDir === 'down' ? 1 : -1) * Math.cos(st.bRad) * st.TQ * sc;
      const gy = st.G * sc;

      if (showDecompose) {
        drawArrow(ctx, cx, cy, cx + px, cy, 'rgba(37,99,235,0.45)', 1.5, true);
        drawArrow(ctx, cx, cy, cx, cy + py, 'rgba(37,99,235,0.45)', 1.5, true);
        drawArrow(ctx, cx, cy, cx + qx, cy, 'rgba(5,150,105,0.45)', 1.5, true);
        drawArrow(ctx, cx, cy, cx, cy + qy, 'rgba(5,150,105,0.45)', 1.5, true);
      }

      drawArrow(ctx, cx, cy, cx + px, cy + py, '#2563eb', 2.8);
      placer.add(`TP=${st.TP.toFixed(0)}N`, cx + px - 6, cy + py - 6, '#2563eb', 'right', true, 10.5);

      drawArrow(ctx, cx, cy, cx + qx, cy + qy, '#059669', 2.8);
      placer.add(`TQ=${st.TQ.toFixed(0)}N`, cx + qx + 6, cy + qy, '#059669', 'left', true, 10.5);

      drawArrow(ctx, cx, cy, cx, cy + gy, '#dc2626', 2.8);
      placer.add(`G=${st.G.toFixed(0)}N`, cx - 8, cy + gy + 10, '#dc2626', 'right', true, 10.5);

      ctx.fillStyle = '#132520';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      placer.flush();
    },
  };

  // 为原有 pulley（阿特伍德机）补充子模式切换按钮，实现一键与 pulley_table 互切
  if (Lab.MODELS.pulley) {
    Lab.MODELS.pulley.title = '竖直悬挂滑轮（阿特伍德机）';
    Lab.MODELS.pulley.getSubControls = function () {
      return {
        label: '滑轮结构切换',
        switches: [
          { label: '竖直悬挂式（阿特伍德机）', active: true, action: 'switch_model', target: 'pulley' },
          { label: '水平桌面/地面 + 悬挂式', active: false, action: 'switch_model', target: 'pulley_table' },
        ],
        presets: [],
      };
    };
  }
})(window);
