/**
 * 知行 · 高中物理实验室 — 公共分层绘图与防重叠标签引擎（DrawUtils）
 * 提供：
 * 1. HiDPI 画布初始化与统一箭头、虚线、角度弧绘制
 * 2. LabelPlacer：自动边界夹紧 + 标签碰撞检测与偏移微调（防文字/箭头重叠）
 * 3. parsePhysNum：健壮解析带单位的物理数值（如 "40kg"、"53°"、"0.25"）
 */
(function (global) {
  const DEG2RAD = Math.PI / 180;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function parsePhysNum(val, fallback) {
    if (val === undefined || val === null || val === '') return fallback;
    if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
    const m = String(val).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    if (!m) return fallback;
    const n = parseFloat(m[0]);
    return Number.isFinite(n) ? n : fallback;
  }

  function pickNum(obj, keys, fallback) {
    if (!obj || typeof obj !== 'object') return fallback;
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
        const parsed = parsePhysNum(obj[k], NaN);
        if (Number.isFinite(parsed)) return parsed;
      }
    }
    return fallback;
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
    const headLen = Math.min(11, Math.max(7, len * 0.24));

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

  function drawAngleArc(ctx, cx, cy, radius, startAngle, endAngle, label, color = '#0f6252', placer = null) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle, false);
    ctx.stroke();
    ctx.restore();
    if (label) {
      const mid = (startAngle + endAngle) / 2;
      const lx = cx + Math.cos(mid) * (radius + 16);
      const ly = cy + Math.sin(mid) * (radius + 14);
      if (placer) {
        placer.add(label, lx, ly, color, 'center', true);
      } else {
        ctx.save();
        ctx.fillStyle = color;
        ctx.font = '700 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, lx, ly);
        ctx.restore();
      }
    }
  }

  /**
   * 分层标签防重叠管理器：
   * 先收集所有待绘制标签，在 Layer 4（最顶层）统一绘制；
   * 自动执行画布边界夹紧 + 与已有标签的 AABB 碰撞避让 + 柔和浅底衬垫。
   */
  class LabelPlacer {
    constructor(ctx, w, h, pad = 8) {
      this.ctx = ctx;
      this.w = w;
      this.h = h;
      this.pad = pad;
      this.boxes = [];
      this.queue = [];
    }

    add(text, x, y, color = '#132520', align = 'left', pill = true, fontSize = 11.5) {
      this.queue.push({ text: String(text), x, y, color, align, pill, fontSize });
    }

    _intersects(a, b) {
      return !(a.x2 + 2 < b.x1 || a.x1 - 2 > b.x2 || a.y2 + 2 < b.y1 || a.y1 - 2 > b.y2);
    }

    flush() {
      const ctx = this.ctx;
      ctx.save();
      for (const item of this.queue) {
        ctx.font = `700 ${item.fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
        const metrics = ctx.measureText(item.text);
        const tw = metrics.width + (item.pill ? 8 : 2);
        const th = item.fontSize + (item.pill ? 6 : 2);

        const toBox = (px, py) => {
          let x1 = px;
          if (item.align === 'center') x1 = px - tw / 2;
          else if (item.align === 'right') x1 = px - tw;
          const y1 = py - th / 2;
          return { x1, y1, x2: x1 + tw, y2: y1 + th };
        };

        // 边界夹紧
        let bx = item.x;
        let by = item.y;
        const clampCenter = (cx, cy) => {
          const b = toBox(cx, cy);
          let nx = cx;
          let ny = cy;
          if (b.x1 < this.pad) nx += this.pad - b.x1;
          if (b.x2 > this.w - this.pad) nx -= b.x2 - (this.w - this.pad);
          if (b.y1 < this.pad) ny += this.pad - b.y1;
          if (b.y2 > this.h - this.pad) ny -= b.y2 - (this.h - this.pad);
          return [nx, ny];
        };

        [bx, by] = clampCenter(bx, by);
        let box = toBox(bx, by);

        // 碰撞检测与螺旋偏移微调
        const offsets = [
          [0, -16], [0, 16], [18, -12], [-18, -12], [18, 12], [-18, 12],
          [0, -30], [0, 30], [32, 0], [-32, 0], [28, -24], [-28, 24],
        ];
        if (this.boxes.some((other) => this._intersects(box, other))) {
          for (const [dx, dy] of offsets) {
            const [tx, ty] = clampCenter(bx + dx, by + dy);
            const tbox = toBox(tx, ty);
            if (!this.boxes.some((other) => this._intersects(tbox, other))) {
              bx = tx;
              by = ty;
              box = tbox;
              break;
            }
          }
        }
        this.boxes.push(box);

        if (item.pill) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
          ctx.beginPath();
          ctx.roundRect(box.x1, box.y1, tw, th, 4);
          ctx.fill();
        }
        ctx.fillStyle = item.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.text, (box.x1 + box.x2) / 2, (box.y1 + box.y2) / 2 + 0.5);
      }
      ctx.restore();
    }
  }

  /**
   * 增强曲线绘图器：支持单曲线及双曲线对比（如板块模型 v_m 与 v_M 同屏对比、传送带 v_belt 参考虚线）
   */
  function drawMultiChart(canvas, series, currentT, duration) {
    const { ctx, w, h } = setupHiDPICanvas(canvas);
    const padL = 42;
    const padR = 14;
    const padT = 14;
    const padB = 22;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const datasets = series.datasets || [{ pts: series.pts || [], color: '#0f6252', label: '' }];
    const allY = [0];
    datasets.forEach((ds) => ds.pts.forEach((pt) => allY.push(pt.y)));
    if (Number.isFinite(series.refLineY)) allY.push(series.refLineY);

    let minY = Math.min(...allY);
    let maxY = Math.max(0.5, ...allY);
    if (Math.abs(maxY - minY) < 1e-4) maxY = minY + 1;
    const marginY = (maxY - minY) * 0.08;
    maxY += marginY;
    if (minY < 0) minY -= marginY;

    const toX = (t) => padL + (clamp(t, 0, duration) / Math.max(duration, 0.01)) * innerW;
    const toY = (y) => padT + (1 - (y - minY) / (maxY - minY)) * innerH;

    // 坐标轴与零线
    ctx.strokeStyle = 'rgba(16, 44, 38, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    const zeroY = toY(0);
    ctx.strokeStyle = 'rgba(16, 44, 38, 0.22)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, zeroY);
    ctx.lineTo(w - padR, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 可选水平参考线（例如传送带速度 v_belt）
    if (Number.isFinite(series.refLineY)) {
      const ry = toY(series.refLineY);
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, ry);
      ctx.lineTo(w - padR, ry);
      ctx.stroke();
      ctx.fillStyle = '#b45309';
      ctx.font = '700 10px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(series.refLineLabel || `${series.refLineY.toFixed(1)}`, w - padR - 2, ry - 5);
      ctx.restore();
    }

    // 绘制各条曲线
    const curX = toX(currentT);
    datasets.forEach((ds) => {
      if (!ds.pts || !ds.pts.length) return;
      ctx.save();
      ctx.strokeStyle = ds.color || '#0f6252';
      ctx.lineWidth = 2.2;
      if (ds.dashed) ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ds.pts.forEach((pt, idx) => {
        const px = toX(pt.t);
        const py = toY(pt.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();

      const nearest = ds.pts.reduce((best, pt) =>
        Math.abs(pt.t - currentT) < Math.abs(best.t - currentT) ? pt : best
      );
      ctx.fillStyle = ds.color || '#d97706';
      ctx.beginPath();
      ctx.arc(curX, toY(nearest.y), 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // 当前时刻竖线
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, h - padB);
    ctx.stroke();

    // 多曲线图例
    if (datasets.length > 1) {
      let lx = padL + 6;
      ctx.font = '700 10px sans-serif';
      ctx.textAlign = 'left';
      datasets.forEach((ds) => {
        if (!ds.label) return;
        ctx.fillStyle = ds.color || '#0f6252';
        ctx.fillText(`● ${ds.label}`, lx, padT + 6);
        lx += ctx.measureText(`● ${ds.label}`).width + 12;
      });
    }

    ctx.fillStyle = '#758a84';
    ctx.font = '600 10.5px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(maxY.toFixed(1), padL - 6, padT + 6);
    ctx.fillText(minY.toFixed(1), padL - 6, h - padB);
    ctx.textAlign = 'center';
    ctx.fillText('0s', padL, h - 6);
    ctx.fillText(`${duration.toFixed(1)}s`, w - padR, h - 6);
  }

  global.PhysicsLab = global.PhysicsLab || {};
  global.PhysicsLab.DrawUtils = {
    DEG2RAD,
    clamp,
    parsePhysNum,
    pickNum,
    setupHiDPICanvas,
    drawArrow,
    drawAngleArc,
    LabelPlacer,
    drawMultiChart,
  };
})(window);
