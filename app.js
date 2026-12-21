/**
 * 知行 · 高中物理实验室 — 主交互控制器与 n8n 工作流客户端
 * 支持三大核心模式：
 * 1. problem  — 以题搭实验（录题/拍照 -> 自动建模搭图 + 思考过程与引导计算）
 * 2. diagnose — 解法图解诊断（题目 + 学生解法/手写图 -> 文字 + 图形化对错对比演示）
 * 3. free     — 自由搭实验（无题模式，8 大高中力学专题一键生成基础图，自由调参与导出 PNG）
 */
(function () {
  const { MODELS, drawChart, drawVisualDiagnosis, DrawUtils } = window.PhysicsLab;
  const parsePhysNum = DrawUtils ? DrawUtils.parsePhysNum : (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);
  const renderChartFn = DrawUtils && DrawUtils.drawMultiChart ? DrawUtils.drawMultiChart : drawChart;
  const STORAGE_KEY = 'zhixing_physics_lab_n8n_v3';

  const state = {
    workMode: 'problem', // 'problem' | 'diagnose' | 'free'
    viewLayer: 'full', // 'full' | 'scene_only'
    modelId: 'incline',
    sampleIndex: 0,
    params: {},
    t: 0,
    playing: false,
    speed: 1,
    showDecompose: true,
    chartMode: 'v',
    imageBase64: null,
    revealedSteps: new Set(),
    customThinkingSteps: null,
    rafId: null,
    lastFrameTs: 0,
    mcpSeq: 0,
    mcpOnline: false,
    mcpSyncTimer: null,
    mcpPollTimer: null,
    config: {
      webhookUrl: 'https://physics-api.czystec.com/physics-lab-ai',
      defaultClassCode: 'PHYS2026',
      demoMode: true,
      mcpEnabled: true,
    },
  };

  const el = {
    modeBtns: document.querySelectorAll('.mode-btn'),
    topicDrawer: document.getElementById('topicDrawer'),
    topicDrawerToggle: document.getElementById('topicDrawerToggle'),
    topicDrawerToggleText: document.getElementById('topicDrawerToggleText'),
    activeTopicPill: document.getElementById('activeTopicPill'),
    topicCards: document.querySelectorAll('.topic-card'),
    leftEyebrow: document.getElementById('leftEyebrow'),
    leftTitle: document.getElementById('leftTitle'),
    nextSampleBtn: document.getElementById('nextSampleBtn'),
    freeModeCard: document.getElementById('freeModeCard'),
    customTitleInput: document.getElementById('customTitleInput'),
    exportPngLeftBtn: document.getElementById('exportPngLeftBtn'),
    genProblemFromParamsBtn: document.getElementById('genProblemFromParamsBtn'),
    problemSection: document.getElementById('problemSection'),
    solutionSection: document.getElementById('solutionSection'),
    aiBox: document.getElementById('aiBox'),

    problemInput: document.getElementById('problemInput'),
    solutionInput: document.getElementById('solutionInput'),
    classCodeInput: document.getElementById('classCodeInput'),
    uploadZone: document.getElementById('uploadZone'),
    imageInput: document.getElementById('imageInput'),
    uploadPlaceholder: document.getElementById('uploadPlaceholder'),
    uploadPreview: document.getElementById('uploadPreview'),
    previewImg: document.getElementById('previewImg'),
    removeImgBtn: document.getElementById('removeImgBtn'),
    aiBuildBtn: document.getElementById('aiBuildBtn'),
    aiDiagnoseBtn: document.getElementById('aiDiagnoseBtn'),

    simEyebrow: document.getElementById('simEyebrow'),
    simTitle: document.getElementById('simTitle'),
    simDesc: document.getElementById('simDesc'),
    simStateBadge: document.getElementById('simStateBadge'),
    decomposeToggleWrap: document.getElementById('decomposeToggleWrap'),
    showDecompose: document.getElementById('showDecompose'),
    exportPngBtn: document.getElementById('exportPngBtn'),
    viewLayerBtns: document.querySelectorAll('.view-toggle-btn'),
    stageGrid: document.getElementById('stageGrid'),
    modelSubBar: document.getElementById('modelSubBar'),
    modelSubLabel: document.getElementById('modelSubLabel'),
    modelSubSwitches: document.getElementById('modelSubSwitches'),
    modelSubPresets: document.getElementById('modelSubPresets'),
    compositeBar: document.getElementById('compositeBar'),
    topoTabs: document.querySelectorAll('.topo-tab'),
    compositeBlocksRow: document.getElementById('compositeBlocksRow'),
    compositePresetsRow: document.getElementById('compositePresetsRow'),
    sceneMeta: document.getElementById('sceneMeta'),
    fbdMeta: document.getElementById('fbdMeta'),
    sceneCanvas: document.getElementById('sceneCanvas'),
    fbdCanvas: document.getElementById('fbdCanvas'),
    chartCanvas: document.getElementById('chartCanvas'),
    chartTitle: document.getElementById('chartTitle'),
    chartTabs: document.querySelectorAll('.chart-tab'),
    kpiGrid: document.getElementById('kpiGrid'),
    paramsGrid: document.getElementById('paramsGrid'),
    paramsTip: document.getElementById('paramsTip'),
    formulaMain: document.getElementById('formulaMain'),
    formulaSub: document.getElementById('formulaSub'),

    thinkingPanel: document.getElementById('thinkingPanel'),
    thinkingStepsList: document.getElementById('thinkingStepsList'),
    revealAllStepsBtn: document.getElementById('revealAllStepsBtn'),

    playPauseBtn: document.getElementById('playPauseBtn'),
    playBtnText: document.getElementById('playBtnText'),
    playIcon: document.getElementById('playIcon'),
    resetBtn: document.getElementById('resetBtn'),
    timeSlider: document.getElementById('timeSlider'),
    timeReadout: document.getElementById('timeReadout'),
    speedSelect: document.getElementById('speedSelect'),

    aiResultPanel: document.getElementById('aiResultPanel'),
    aiResultEyebrow: document.getElementById('aiResultEyebrow'),
    aiResultTitle: document.getElementById('aiResultTitle'),
    aiSourceBadge: document.getElementById('aiSourceBadge'),
    aiResultBody: document.getElementById('aiResultBody'),
    closeAiResultBtn: document.getElementById('closeAiResultBtn'),

    openSettingsBtn: document.getElementById('openSettingsBtn'),
    inlineConfigBtn: document.getElementById('inlineConfigBtn'),
    n8nStatusDot: document.getElementById('n8nStatusDot'),
    n8nStatusText: document.getElementById('n8nStatusText'),
    settingsModal: document.getElementById('settingsModal'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    testWebhookBtn: document.getElementById('testWebhookBtn'),
    webhookUrlInput: document.getElementById('webhookUrlInput'),
    defaultClassCodeInput: document.getElementById('defaultClassCodeInput'),
    demoModeCheckbox: document.getElementById('demoModeCheckbox'),
    mcpEnabledCheckbox: document.getElementById('mcpEnabledCheckbox'),
    mcpEndpointInput: document.getElementById('mcpEndpointInput'),
    copyMcpUrlBtn: document.getElementById('copyMcpUrlBtn'),
    copyMcpConfigBtn: document.getElementById('copyMcpConfigBtn'),
    mcpConfigSnippet: document.getElementById('mcpConfigSnippet'),
    mcpBridgeStatusBadge: document.getElementById('mcpBridgeStatusBadge'),
    testResultBox: document.getElementById('testResultBox'),
    toastContainer: document.getElementById('toastContainer'),
  };

  function getModel() {
    return MODELS[state.modelId];
  }

  function getDuration() {
    const model = getModel();
    if (!model) return 3.0;
    if (typeof model.getDuration === 'function' && state.params && Object.keys(state.params).length) {
      const d = Number(model.getDuration(state.params));
      if (Number.isFinite(d) && d > 0.2) return d;
    }
    return model.duration || 3.0;
  }

  function showToast(msg) {
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = msg;
    el.toastContainer.appendChild(node);
    setTimeout(() => node.remove(), 3200);
  }

  function loadConfig() {
    const legacyIntranetUrl = 'https://thirdparty-webhookn8n.12times.cn/webhook/physics-lab-ai';
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      const savedUrl = (saved.webhookUrl && saved.webhookUrl.trim()) || '';
      state.config = {
        ...state.config,
        ...saved,
        webhookUrl:
          savedUrl && savedUrl !== legacyIntranetUrl
            ? savedUrl
            : state.config.webhookUrl,
      };
    } catch (_) {}
    el.classCodeInput.value = state.config.defaultClassCode || '';
    updateConnectionBadge();
  }

  function saveConfig() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.config));
    updateConnectionBadge();
  }

  function updateConnectionBadge() {
    const n8nOn = Boolean(state.config.webhookUrl && state.config.webhookUrl.trim());
    const mcpOn = Boolean(state.mcpOnline && state.config.mcpEnabled);
    const anyOn = n8nOn || mcpOn;
    el.n8nStatusDot.classList.toggle('connected', anyOn);
    if (el.openSettingsBtn) el.openSettingsBtn.classList.toggle('is-online', anyOn);
    if (n8nOn && mcpOn) {
      el.n8nStatusText.textContent = 'MCP + n8n 已就绪';
    } else if (n8nOn) {
      el.n8nStatusText.textContent = '已连接 n8n 工作流';
    } else if (mcpOn) {
      el.n8nStatusText.textContent = 'MCP 已连接';
    } else {
      el.n8nStatusText.textContent = state.config.demoMode ? '本地演示模式' : '本地练习模式';
    }
  }

  function setTopicDrawerOpen(open) {
    if (!el.topicDrawer) return;
    el.topicDrawer.classList.toggle('open', Boolean(open));
    if (el.topicDrawerToggle) {
      el.topicDrawerToggle.setAttribute('aria-expanded', String(Boolean(open)));
    }
    if (el.topicDrawerToggleText) {
      el.topicDrawerToggleText.textContent = open ? '收起专题库' : '展开 15 专题';
    }
  }

  function setWorkMode(mode) {
    state.workMode = mode;
    el.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const isFree = mode === 'free';
    const isDiag = mode === 'diagnose';

    el.freeModeCard.classList.toggle('hidden', !isFree);
    el.problemSection.classList.toggle('hidden', isFree);
    el.solutionSection.classList.toggle('hidden', isFree);
    el.aiBox.classList.toggle('hidden', isFree);
    el.nextSampleBtn.classList.toggle('hidden', isFree);

    if (isFree) {
      setTopicDrawerOpen(true);
      el.leftEyebrow.textContent = '03 自由搭实验 · 高中力学全专题';
      el.leftTitle.textContent = '点选专题即刻生成实验图';
      el.simEyebrow.textContent = '自由搭建与课堂演示模式';
      el.simDesc.textContent = '无题自由调参模式：在右侧拖动参数滑块即可实时改变受力与运动状态。';
    } else if (isDiag) {
      setTopicDrawerOpen(false);
      el.leftEyebrow.textContent = '02 解法图解诊断';
      el.leftTitle.textContent = '输入题目与学生解法查错';
      el.simEyebrow.textContent = '交互式实验图与对错验证';
      el.simDesc.textContent = el.problemInput.value;
      el.solutionInput.focus();
    } else {
      setTopicDrawerOpen(false);
      el.leftEyebrow.textContent = '01 以题搭实验';
      el.leftTitle.textContent = '输入力学题自动搭图与引导';
      el.simEyebrow.textContent = '交互式实验图与受力分析';
      el.simDesc.textContent = el.problemInput.value;
    }
  }

  function selectModel(modelId, customParams = null, customProblem = null) {
    const model = MODELS[modelId];
    if (!model) return;
    stopSimulation(false);
    if (!customParams) {
      el.aiResultPanel.classList.add('hidden');
      state.customThinkingSteps = null;
      state.revealedSteps.clear();
    }

    if (modelId === 'composite' && customParams && customParams.topology && typeof model.setTopology === 'function') {
      model.setTopology(customParams.topology);
    }

    state.modelId = modelId;
    state.sampleIndex = 0;
    state.t = 0;

    el.topicCards.forEach((btn) => {
      const isAct = btn.dataset.model === modelId;
      btn.classList.toggle('active', isAct);
      if (isAct && el.activeTopicPill) {
        const strong = btn.querySelector('strong');
        el.activeTopicPill.textContent = strong ? strong.textContent : model.title;
      }
    });

    const sample = model.samples[0];
    state.params = model.normalizeParams(customParams || sample.params);
    el.problemInput.value = customProblem != null ? customProblem : sample.text;

    const customTitle = state.workMode === 'free' ? el.customTitleInput.value.trim() : '';
    el.simTitle.textContent = customTitle || model.title;
    el.simDesc.textContent =
      state.workMode === 'free'
        ? '无题自由调参模式：在下方拖动参数滑块即可实时改变受力与运动状态。'
        : el.problemInput.value;
    el.paramsTip.textContent = model.paramsTip;
    el.decomposeToggleWrap.classList.toggle('hidden', !model.hasDecompose);
    el.timeSlider.max = String(getDuration());
    el.timeSlider.value = '0';

    renderModelSubBar();
    renderCompositeBar();
    renderParamsUI();
    renderFrame();
    renderThinkingSteps();
  }

  function setViewLayer(layer) {
    state.viewLayer = layer === 'scene_only' ? 'scene_only' : 'full';
    el.viewLayerBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === state.viewLayer);
    });
    if (el.stageGrid) {
      el.stageGrid.classList.toggle('scene-only', state.viewLayer === 'scene_only');
    }
    renderFrame();
  }

  function renderModelSubBar() {
    if (!el.modelSubBar) return;
    const model = getModel();
    if (!model || typeof model.getSubControls !== 'function') {
      el.modelSubBar.classList.add('hidden');
      return;
    }
    const cfg = model.getSubControls(state.params);
    if (!cfg) {
      el.modelSubBar.classList.add('hidden');
      return;
    }
    el.modelSubBar.classList.remove('hidden');
    el.modelSubLabel.textContent = cfg.label || '模式切换';

    el.modelSubSwitches.innerHTML = '';
    (cfg.switches || []).forEach((sw) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'topo-tab' + (sw.active ? ' active' : '');
      btn.textContent = sw.label;
      btn.addEventListener('click', () => {
        if (sw.action === 'switch_model' && sw.target && MODELS[sw.target]) {
          selectModel(sw.target);
          return;
        }
        if (sw.params) {
          stopSimulation(false);
          state.t = 0;
          state.customThinkingSteps = null;
          state.params = model.normalizeParams({ ...state.params, ...sw.params });
          renderModelSubBar();
          renderParamsUI(Object.keys(sw.params));
          renderFrame();
          renderThinkingSteps();
        }
      });
      el.modelSubSwitches.appendChild(btn);
    });

    const presets = cfg.presets || [];
    el.modelSubPresets.classList.toggle('hidden', presets.length === 0);
    el.modelSubPresets.innerHTML = '';
    presets.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-btn';
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        stopSimulation(false);
        state.t = 0;
        state.customThinkingSteps = null;
        state.params = model.normalizeParams({ ...state.params, ...preset.params });
        renderModelSubBar();
        renderParamsUI(Object.keys(preset.params));
        renderFrame();
        renderThinkingSteps();
        showToast(`已切换工况：${preset.label}`);
      });
      el.modelSubPresets.appendChild(btn);
    });
  }

  function renderCompositeBar() {
    if (!el.compositeBar) return;
    const isComp = state.modelId === 'composite';
    el.compositeBar.classList.toggle('hidden', !isComp);
    if (!isComp) return;

    const model = getModel();
    const activeTopo = state.params.topology || model.currentTopology || 'table_pulley';
    el.topoTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.topo === activeTopo);
    });

    const blocks = typeof model.getBlocks === 'function' ? model.getBlocks(state.params) : [];
    el.compositeBlocksRow.innerHTML = blocks
      .map((b) => `<span class="block-chip">${escapeHtml(b)}</span>`)
      .join('');

    const presets = typeof model.getStagePresets === 'function' ? model.getStagePresets(state.params) : [];
    el.compositePresetsRow.innerHTML = '';
    presets.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-btn';
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        stopSimulation(false);
        state.t = 0;
        state.customThinkingSteps = null;
        state.params = model.normalizeParams({ ...state.params, ...preset.params, topology: activeTopo });
        renderCompositeBar();
        renderParamsUI(Object.keys(preset.params));
        renderFrame();
        renderThinkingSteps();
        showToast(`已切换工况：${preset.label}`);
      });
      el.compositePresetsRow.appendChild(btn);
    });
  }

  function renderParamsUI(highlightKeys = []) {
    const model = getModel();
    el.paramsGrid.innerHTML = '';
    model.paramDefs.forEach((def) => {
      const val = state.params[def.key];
      const dynMax = val > def.max ? Math.ceil((val * 1.4) / def.step) * def.step : def.max;
      const dynMin = val < def.min ? Math.floor((val * 1.4) / def.step) * def.step : def.min;
      const item = document.createElement('div');
      item.className = 'param-item' + (highlightKeys.includes(def.key) ? ' highlight' : '');
      item.innerHTML = `
        <div class="param-top">
          <span class="param-label">${def.label}</span>
          <input class="param-number" type="number" min="${dynMin}" max="${Math.max(dynMax, def.max * 5)}" step="${def.step}" value="${val}" data-key="${def.key}" />
        </div>
        <input class="param-range" type="range" min="${dynMin}" max="${dynMax}" step="${def.step}" value="${val}" data-key="${def.key}" />
      `;
      const numInput = item.querySelector('.param-number');
      const rangeInput = item.querySelector('.param-range');

      const onChange = (raw) => {
        const numVal = Number(raw);
        if (!Number.isFinite(numVal)) return;
        if (numVal > Number(rangeInput.max)) {
          rangeInput.max = String(Math.ceil((numVal * 1.4) / def.step) * def.step);
        }
        const next = { ...state.params, [def.key]: numVal };
        state.params = model.normalizeParams(next);
        state.customThinkingSteps = null;
        el.paramsGrid.querySelectorAll('[data-key]').forEach((input) => {
          const k = input.dataset.key;
          if (document.activeElement !== input) {
            input.value = state.params[k];
          }
        });
        if (state.modelId === 'composite') renderCompositeBar();
        else renderModelSubBar();
        renderFrame();
        renderThinkingSteps();
      };

      numInput.addEventListener('input', (e) => {
        rangeInput.value = e.target.value;
        onChange(e.target.value);
      });
      rangeInput.addEventListener('input', (e) => {
        numInput.value = e.target.value;
        onChange(e.target.value);
      });

      el.paramsGrid.appendChild(item);
    });
  }

  function renderThinkingSteps() {
    const model = getModel();
    const st = model.compute(state.params, state.t);
    const steps = state.customThinkingSteps || model.getThinkingSteps(state.params, st);

    el.thinkingStepsList.innerHTML = '';
    steps.forEach((step, idx) => {
      const revealed = state.revealedSteps.has(idx);
      const card = document.createElement('div');
      card.className = 'step-card';
      card.innerHTML = `
        <div class="step-card-title">${formatPhysicsHtml(step.title)}</div>
        <p class="step-card-hint">${formatPhysicsHtml(step.hint)}</p>
        ${
          revealed
            ? `<div class="step-result">${formatPhysicsHtml(step.result)}</div>`
            : `<button type="button" class="step-reveal-btn" data-idx="${idx}">点击查看本步计算结果</button>`
        }
      `;
      const btn = card.querySelector('.step-reveal-btn');
      if (btn) {
        btn.addEventListener('click', () => {
          state.revealedSteps.add(idx);
          renderThinkingSteps();
        });
      }
      el.thinkingStepsList.appendChild(card);
    });

    const allOpen = steps.length > 0 && state.revealedSteps.size >= steps.length;
    el.revealAllStepsBtn.textContent = allOpen ? '隐藏计算结果' : '展开全部计算结果';
  }

  function renderFrame() {
    if (!state.params || Object.keys(state.params).length === 0) return;
    const model = getModel();
    const duration = getDuration();
    if (state.t > duration) state.t = duration;
    el.timeSlider.max = String(duration);
    const st = model.compute(state.params, state.t);

    const viewOpts = { showForces: state.viewLayer !== 'scene_only' };
    model.drawScene(el.sceneCanvas, state.params, state.t, st, state.showDecompose, viewOpts);
    if (state.viewLayer !== 'scene_only') {
      model.drawFbd(el.fbdCanvas, state.params, st, state.showDecompose);
    }
    el.sceneMeta.textContent = model.getSceneMeta(st, state.params);
    el.fbdMeta.textContent = model.getFbdMeta(st, state.params);

    const kpis = model.getKpis(st, state.params);
    el.kpiGrid.innerHTML = kpis
      .map(
        (k) => `
      <div class="kpi-card">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value">${k.value}<span class="kpi-unit">${k.unit}</span></div>
      </div>`
      )
      .join('');

    const formula = model.getFormula(state.params, st);
    el.formulaMain.innerHTML = formatPhysicsHtml(formula.main);
    el.formulaSub.innerHTML = formatPhysicsHtml(formula.sub);

    const series = model.getChartSeries(state.params, state.chartMode);
    el.chartTitle.textContent = series.label;
    renderChartFn(el.chartCanvas, series, state.t, duration);

    el.timeSlider.value = state.t.toFixed(2);
    el.timeReadout.textContent = `${state.t.toFixed(2)} / ${duration.toFixed(2)} s`;

    if ((state.modelId === 'incline' && !st.willSlide) || (state.modelId === 'pull' && !st.willMove)) {
      setBadge('静摩擦平衡', 'static');
    } else if (state.playing) {
      setBadge('实验运行中', 'running');
    } else if (state.t >= duration - 0.01) {
      setBadge('实验完成', 'done');
    } else {
      setBadge('准备就绪', 'ready');
    }
    scheduleMcpStatePush(kpis);
  }

  function setBadge(text, cls) {
    el.simStateBadge.textContent = text;
    el.simStateBadge.className = `state-badge ${cls}`;
  }

  function startSimulation() {
    const dur0 = getDuration();
    if (state.t >= dur0 - 0.01) state.t = 0;
    state.playing = true;
    state.lastFrameTs = performance.now();
    updatePlayButton();
    const tick = (now) => {
      if (!state.playing) return;
      const duration = getDuration();
      const dt = Math.min(0.05, (now - state.lastFrameTs) / 1000) * state.speed;
      state.lastFrameTs = now;
      state.t = Math.min(duration, state.t + dt);
      renderFrame();
      if (state.t >= duration) {
        stopSimulation(true);
        return;
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function stopSimulation(shouldRender = true) {
    state.playing = false;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = null;
    updatePlayButton();
    if (shouldRender) renderFrame();
  }

  function updatePlayButton() {
    el.playBtnText.textContent = state.playing ? '暂停' : '运行';
    el.playIcon.innerHTML = state.playing
      ? '<rect x="5" y="4" width="3.5" height="12" rx="1"/><rect x="11.5" y="4" width="3.5" height="12" rx="1"/>'
      : '<path d="M6.5 4.5l10 5.5-10 5.5v-11z"/>';
  }

  // 一键导出高清实验合成图（PNG）
  function exportExperimentPng() {
    const model = getModel();
    const out = document.createElement('canvas');
    out.width = 1120;
    out.height = 560;
    const ctx = out.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);

    // 顶部栏（与 Physics Lab AI Studio 配色统一）
    ctx.fillStyle = '#1b222d';
    ctx.fillRect(0, 0, out.width, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`Physics Lab AI Studio — ${el.simTitle.textContent}`, 28, 40);

    // 拷贝双画布
    ctx.strokeStyle = '#dcd7cd';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(24, 84, 670, 340);
    ctx.strokeRect(714, 84, 382, 340);
    ctx.drawImage(el.sceneCanvas, 32, 92, 654, 324);
    ctx.drawImage(el.fbdCanvas, 722, 92, 366, 324);

    // 底部公式与参数条
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(24, 442, 1072, 94);
    ctx.fillStyle = '#1078c6';
    ctx.font = '700 16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(el.formulaMain.textContent, 40, 474);
    ctx.fillStyle = '#334155';
    ctx.font = '500 14px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(el.formulaSub.textContent, 40, 504);

    const link = document.createElement('a');
    link.download = `physics-lab-${model.id}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    showToast('已导出高清实验与受力分析图（PNG）');
  }

  // 图片上传与自动压缩（最大边 1280px，避免大图超限）
  function handleImageFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      showToast('请选择图片文件（PNG / JPG）');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('图片不能超过 15 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        c.getContext('2d').drawImage(img, 0, 0, width, height);
        state.imageBase64 = c.toDataURL('image/jpeg', 0.85);
        el.previewImg.src = state.imageBase64;
        el.uploadPlaceholder.classList.add('hidden');
        el.uploadPreview.classList.remove('hidden');

        // 如果题目框里当前是默认样题，自动清空避免和上传图片冲突
        const curText = el.problemInput.value.trim();
        const isBuiltInSample = Object.values(MODELS).some((m) =>
          m.samples.some((s) => s.text.trim() === curText)
        );
        if (isBuiltInSample) {
          el.problemInput.value = '';
          el.simDesc.textContent = '已选择题目图片，点击左侧「AI 搭实验」自动识图填题并搭建实验图。';
        }
        showToast('图片已就绪！请点击下方「AI 搭实验」自动识图填题');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function clearImage() {
    state.imageBase64 = null;
    el.imageInput.value = '';
    el.previewImg.src = '';
    el.uploadPreview.classList.add('hidden');
    el.uploadPlaceholder.classList.remove('hidden');
  }

  function isLocalLabHost() {
    return (
      window.location.protocol.startsWith('http') &&
      /^(127\.0\.0\.1|localhost|\[::1\])$/.test(window.location.hostname)
    );
  }

  // 通过本地同源代理转发 n8n（避免浏览器 CORS 跨域拦截）；GitHub Pages / 离线打开时改为直连
  async function postToN8n(targetUrl, payload) {
    if (isLocalLabHost()) {
      return fetch('/api/n8n-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUrl, payload }),
      });
    }
    return fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  // 调用 n8n 工作流（或本地确定性引擎自动兜底）
  async function invokeAI(action) {
    const problemText = el.problemInput.value.trim();
    const studentSolution = el.solutionInput.value.trim();
    const classCode = el.classCodeInput.value.trim();

    if (!problemText && !state.imageBase64) {
      showToast('请先输入题目描述，或上传一张题目照片');
      return;
    }
    if (action === 'diagnose' && !studentSolution && !state.imageBase64) {
      showToast('请先写下学生解法/受力分析，或上传手写受力图再诊断');
      return;
    }

    const btn = action === 'build_experiment' ? el.aiBuildBtn : el.aiDiagnoseBtn;
    setBtnLoading(btn, true);

    const payload = {
      action,
      classCode,
      model: state.modelId,
      problemText,
      studentSolution,
      currentParams: state.params,
      imageBase64: state.imageBase64,
    };

    try {
      let data;
      let sourceLabel = 'n8n 工作流';
      const url = (state.config.webhookUrl || '').trim();

      if (url) {
        try {
          const resp = await postToN8n(url, payload);
          const text = await resp.text();
          try {
            data = JSON.parse(text);
          } catch {
            throw new Error(`n8n 返回了非 JSON 响应（HTTP ${resp.status}）`);
          }
          if (!resp.ok || data.ok === false) {
            throw new Error(data.error || `请求失败（HTTP ${resp.status}）`);
          }
        } catch (remoteErr) {
          // 在 GitHub Pages 静态托管（CORS 限制）或现场断网时，自动平滑回退到本地确定性引擎
          if (state.config.demoMode && problemText) {
            data = runLocalDemoAI(payload);
            sourceLabel = '内置确定性物理引擎（离线/静态兜底）';
          } else {
            throw remoteErr;
          }
        }
      } else if (state.config.demoMode) {
        await new Promise((r) => setTimeout(r, 400));
        data = runLocalDemoAI(payload);
        sourceLabel = '内置确定性物理引擎';
      } else {
        openSettingsModal();
        showToast('请先配置 n8n Webhook URL');
        return;
      }

      if (action === 'build_experiment') {
        applyBuildResult(data, sourceLabel);
      } else {
        renderDiagnoseResult(data, sourceLabel);
      }
    } catch (err) {
      showToast(`调用失败：${err.message}`);
    } finally {
      setBtnLoading(btn, false);
    }
  }

  function setBtnLoading(btn, loading) {
    btn.disabled = loading;
    const spinner = btn.querySelector('.btn-spinner');
    if (spinner) spinner.classList.toggle('hidden', !loading);
  }

  // 清洗大模型返回的 params（支持 "40kg"、"53°"、"0.25" 等带单位字符串自动提取纯数值）
  function sanitizeParams(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const enumKeys = new Set(['topology', 'beltType', 'forceOn', 'supportType', 'viewPoint', 'orbitStage', 'phase']);
    const out = {};
    Object.keys(raw).forEach((k) => {
      const v = raw[k];
      if (v === undefined || v === null || v === '') return;
      if (enumKeys.has(k)) {
        out[k] = String(v).trim();
      } else {
        const n = parsePhysNum(v, NaN);
        if (Number.isFinite(n)) out[k] = n;
      }
    });
    return out;
  }

  // 严格模型类型解析（支持 modelType / model 与所有高频题型智能路由）
  function detectModelAndParamsFromText(text, aiRawParams = {}, aiModelRaw = '', aiPhase = '') {
    const cleanAi = sanitizeParams(aiRawParams);
    const aliasMap = {
      pulley_table: 'pulley_table',
      pulley_horizontal: 'pulley_table',
      horizontal_pulley: 'pulley_table',
      table_pulley: 'pulley_table',
      well_pulley: 'pulley_table',
      atwood: 'pulley',
      pulley_vertical: 'pulley',
      conveyor: 'conveyor',
      conveyor_belt: 'conveyor',
      belt: 'conveyor',
      plank: 'plank',
      block_plank: 'plank',
      stacked_blocks: 'plank',
      vertical_circle: 'vertical_circle',
      vertical_circular: 'vertical_circle',
      orbit: 'orbit',
      satellite: 'orbit',
      celestial: 'orbit',
      equilibrium: 'equilibrium',
      static_equilibrium: 'equilibrium',
      two_rope: 'equilibrium',
    };

    const extractNum = (regex, fallback) => {
      if (!text) return fallback;
      const m = text.match(regex);
      return m ? parseFloat(m[1]) : fallback;
    };

    let modelId = aliasMap[aiModelRaw] || (MODELS[aiModelRaw] ? aiModelRaw : '');

    // 根据题干物理特征识别高频模型（覆盖高考口语化/真实情境表述并纠正旧版 n8n 误判）
    const hasPulley = /滑轮/.test(text);
    const hasGroundOrTable = /地面|桌面|井|平台|水平面|水平台/.test(text);
    const hasIncline = /斜面|倾角/.test(text);
    const hasConveyor = /传送带|皮带/.test(text);
    const hasPlank = /(薄板|木板|长木板|叠放|叠在|上表面).*(滑块|物块|木块)|(滑块|物块|木块).*(薄板|木板|长木板|叠放)/.test(text);
    const hasVertCircle = /竖直面|最高点|最低点|轻杆|内轨|过山车|圆环/.test(text) && /圆周|半径|轻绳|轻杆|轨道/.test(text);
    const hasOrbit = /卫星|变轨|近地点|远地点|椭圆轨道|同步卫星|天体|行星|红矮星|恒星|日地距离|开普勒|万有引力/.test(text);
    const hasEquilibrium = /(绳子?\s*P|两根.{0,4}[绳缆]|双绳|两拖船|三力平衡|共点力平衡|缓慢.*下降|缓慢移动)/.test(text) && !hasPulley;
    const hasProjectile = /平抛|水平抛出|水平弹出|水平离开|水平飞出|落到海面|射程/.test(text);
    const hasSpring = /弹簧|劲度系数/.test(text);

    if (hasPulley && hasGroundOrTable && !hasIncline) {
      modelId = 'pulley_table';
    } else if (hasConveyor && (!modelId || modelId === 'incline' || modelId === 'pull' || modelId === 'vertical')) {
      modelId = 'conveyor';
    } else if (hasPlank && (!modelId || modelId === 'pull' || modelId === 'incline' || modelId === 'vertical')) {
      modelId = 'plank';
    } else if (hasEquilibrium && (!modelId || modelId === 'vertical' || modelId === 'pull' || modelId === 'pulley')) {
      modelId = 'equilibrium';
    } else if (hasOrbit && (!modelId || modelId === 'circular' || modelId === 'vertical')) {
      modelId = 'orbit';
    } else if (hasVertCircle && (!modelId || modelId === 'circular')) {
      modelId = 'vertical_circle';
    } else if (hasProjectile && !hasPlank && (!modelId || modelId === 'vertical' || modelId === 'incline')) {
      modelId = 'projectile';
    } else if (hasPulley && hasIncline && (!modelId || modelId === 'pulley' || modelId === 'incline')) {
      modelId = 'composite';
    } else if (hasSpring && hasIncline && (!modelId || modelId === 'spring' || modelId === 'incline')) {
      modelId = 'composite';
    } else if (hasIncline && !hasPulley && !hasConveyor && !hasSpring && modelId === 'pull') {
      modelId = 'incline';
    } else if (!modelId) {
      if (/滑轮|连接体|两端.*挂/.test(text)) modelId = 'pulley';
      else if (/圆锥摆|向心力/.test(text)) modelId = 'circular';
      else if (/碰撞|动量|粘在一起/.test(text)) modelId = 'collision';
      else if (/竖直上抛|自由落体|楼顶/.test(text)) modelId = 'vertical';
      else if (hasProjectile) modelId = 'projectile';
      else if (/弹簧|劲度系数|简谐|振子/.test(text)) modelId = 'spring';
      else if (/拉力|水平地面|斜向上/.test(text)) modelId = 'pull';
      else modelId = 'incline';
    }

    // 针对各模型合并 AI 参数与题干精确提取（区分大小写 m 与 M！）
    const merged = { ...cleanAi };

    if (modelId === 'pulley_table') {
      // 区分大小写提取 m（悬物 A）与 M（地面/桌面 B）
      const textM_small = extractNum(/(?<![A-Za-z])m\s*=\s*([0-9.]+)/, null) ??
        extractNum(/井中[^0-9]*?质量(?:为)?\s*(?:m\s*=\s*)?([0-9.]+)\s*kg/, null) ??
        extractNum(/悬挂[^0-9]*?([0-9.]+)\s*kg/, null);
      const textM_big = extractNum(/(?<![A-Za-z])M\s*=\s*([0-9.]+)/, null) ??
        extractNum(/(?:地面|桌面)上?[^0-9]*?质量(?:为)?\s*(?:M\s*=\s*)?([0-9.]+)\s*kg/, null);
      const textMu = extractNum(/(?:动摩擦(?:系数|因数)?|μ)\s*(?:为|=|＝)?\s*([0-9.]+)/, null);
      const textTheta = extractNum(/(?:成|夹角|θ\s*=)\s*θ?\s*=?\s*([0-9.]+)\s*[°度]/, null);
      const textH = extractNum(/(?:深为|井深|高为?)\s*h?\s*=?\s*([0-9.]+)\s*m/, null) ??
        extractNum(/(?<![A-Za-z])h\s*=\s*([0-9.]+)/, null);
      const textG = extractNum(/g\s*(?:取|=)\s*([0-9.]+)/, null);
      const textF = extractNum(/(?:拉力|外力|F)\s*(?:为|=)?\s*([0-9.]+)\s*N/, null);

      // 若旧版工作流返回了默认 m1=3, m2=2 但题干有明确 m/M，优先采用题干准确值
      const mVal = merged.m ?? merged.mA ?? textM_small ?? (textM_small == null ? merged.m1 : null) ?? 40;
      const MVal = merged.M ?? merged.mB ?? textM_big ?? (textM_big == null ? merged.m2 : null) ?? 80;
      const muVal = merged.mu ?? merged.muK ?? textMu ?? 0.25;
      const gVal = merged.g ?? textG ?? 10;
      const hVal = merged.h ?? merged.h0 ?? textH ?? 8;
      const phase = String(aiPhase || merged.phase || '').toLowerCase();
      const onlyHorizontal =
        phase === 'horizontal_accel' ||
        phase === 'min_time' ||
        (/水平拉力|水平拉/.test(text) && !/成.*°/.test(text));
      const thetaVal = onlyHorizontal
        ? 0
        : (merged.theta ?? merged.alpha ?? textTheta ?? (/水平拉/.test(text) && !/成.*°/.test(text) ? 0 : 53));

      let FVal = merged.F ?? textF ?? null;
      if (FVal == null) {
        if (/匀速/.test(text) || phase === 'uniform') {
          const rad = ((textTheta ?? thetaVal) * Math.PI) / 180;
          const denom = Math.cos(rad) + muVal * Math.sin(rad);
          FVal = denom > 1e-4 ? Math.round(((mVal * gVal + muVal * MVal * gVal) / denom) * 10) / 10 : 0;
        } else if (/拉力|拉重物|拉木块/.test(text)) {
          FVal = Math.round((mVal * gVal + muVal * MVal * gVal) * 1.2);
        } else {
          FVal = 0;
        }
      }

      let tCutVal = merged.tCut ?? 4.5;
      if (onlyHorizontal && FVal > 0) {
        const a1 = (FVal - muVal * MVal * gVal - mVal * gVal) / (mVal + MVal);
        const absA2 = (mVal * gVal + muVal * MVal * gVal) / (mVal + MVal);
        if (a1 > 1e-4 && absA2 > 1e-4) {
          tCutVal = Math.round(Math.sqrt((2 * hVal) / (a1 * (1 + a1 / absA2))) * 100) / 100;
        }
      }

      return {
        modelId: 'pulley_table',
        params: { m: mVal, M: MVal, F: FVal, theta: thetaVal, mu: muVal, h: hVal, tCut: tCutVal, g: gVal },
      };
    }

    if (modelId === 'conveyor') {
      const isHoriz = /水平传送带/.test(text) && !/倾斜|倾角/.test(text);
      const dir = /逆时针|向下/.test(text) ? -1 : 1;
      const gVal = merged.g ?? extractNum(/g\s*(?:取|=)\s*([0-9.]+)/, 10);
      const hSlide = extractNum(/高\s*h?\s*=?\s*([0-9.]+)\s*m/, null);
      const v0FromH = hSlide != null && /静止下滑|由静止.*下滑/.test(text) ? Math.round(Math.sqrt(2 * gVal * hSlide) * 100) / 100 : null;
      return {
        modelId: 'conveyor',
        params: {
          beltType: merged.beltType || (isHoriz ? 'horizontal' : 'inclined'),
          dir: merged.dir ?? dir,
          m: merged.m ?? extractNum(/质量(?:为)?\s*m?\s*=?\s*([0-9.]+)\s*kg/, 2),
          theta: merged.theta ?? (isHoriz ? 0 : extractNum(/([0-9.]+)\s*[°度]/, 30)),
          mu: merged.mu ?? extractNum(/(?:动摩擦(?:系数|因数)?|μ)\s*(?:为|=)?\s*([0-9.]+)/, 0.5),
          v0: merged.v0 ?? v0FromH ?? extractNum(/初速(?:度)?\s*v0?\s*=?\s*([0-9.]+)\s*m\/s(?![²2\^])/, 0),
          vBelt: merged.vBelt ?? extractNum(/(?:传送带|带速|v带|速度)(?:为|以|=)?\s*([0-9.]+)\s*m\/s(?![²2\^])/, 4),
          L: merged.L ?? merged.l ?? extractNum(/(?:长|长度)\s*[lL]?\s*=?\s*([0-9.]+)\s*m/, 12),
          g: gVal,
        },
      };
    }

    if (modelId === 'plank') {
      const forceOn = merged.forceOn || (/拉(?:上方)?(?:滑块|物块)\s*m?/.test(text) && !/拉木板/.test(text) ? 'm' : 'M');
      const equalMass = /质量相等/.test(text);
      const mVal = merged.m ?? extractNum(/(?<![A-Za-z])m\s*=\s*([0-9.]+)/, null) ?? extractNum(/(?:滑块|物块)[^0-9]*?([0-9.]+)\s*kg/, equalMass ? 1 : 2);
      const MVal = equalMass
        ? mVal
        : (merged.M ?? extractNum(/(?<![A-Za-z])M\s*=\s*([0-9.]+)/, null) ?? extractNum(/(?:木板|薄板|长木板)[^0-9]*?([0-9.]+)\s*kg/, 4));
      const hasExplicitForce = /(?:拉力|外力|推力|水平力|恒力|(?<![A-Za-z])F\s*(?:=|为)\s*[0-9.])/.test(text);
      const noForce = !hasExplicitForce && /滑上|冲上|无外力|光滑平台|光滑水平|水平飞出|初速/.test(text);
      return {
        modelId: 'plank',
        params: {
          forceOn,
          m: mVal,
          M: MVal,
          L: merged.L ?? merged.l ?? extractNum(/(?:板长|木板长|轨道长|长[度]?)\s*[lL]?\s*(?:为|=)?\s*([0-9.]+)\s*m/, 3.0),
          F: noForce ? 0 : (merged.F ?? extractNum(/(?:拉力|外力|推力|F)\s*(?:为|=)?\s*([0-9.]+)\s*N/, 32)),
          v0: (merged.v0 && merged.v0 > 0 ? merged.v0 : null) ?? extractNum(/(?:初速(?:度)?|以)\s*v0?\s*=?\s*([0-9.]+)\s*m\/s(?![²2\^])/, noForce ? 3.3 : 0),
          mu1: merged.mu1 ?? merged.mu ?? merged.muK ?? extractNum(/(?:μ1|动摩擦(?:系数|因数)?|μ)\s*(?:为|=)?\s*([0-9.]+)/, 0.3),
          mu2: merged.mu2 ?? (/光滑水平|光滑平台/.test(text) ? 0 : extractNum(/(?:μ2|地面[^0-9]*?摩擦(?:系数|因数)?)\s*(?:为|=)?\s*([0-9.]+)/, 0.1)),
          g: merged.g ?? extractNum(/g\s*(?:取|=)\s*([0-9.]+)/, 10),
        },
      };
    }

    if (modelId === 'equilibrium') {
      const qDir = merged.qDir || (/地面.*控制|另一人在地面|斜向下/.test(text) ? 'down' : 'up');
      const symAngle = extractNum(/夹角均为\s*([0-9.]+)\s*[°度]/, null);
      return {
        modelId: 'equilibrium',
        params: {
          qDir,
          m: merged.m ?? extractNum(/(?<![A-Za-z])m\s*=\s*([0-9.]+)/, null) ?? extractNum(/质量(?:为)?\s*([0-9.]+)\s*kg/, qDir === 'down' ? 42 : 10),
          alpha: merged.alpha ?? symAngle ?? extractNum(/α\s*=\s*([0-9.]+)\s*[°度]?/, null) ?? extractNum(/P[^0-9]*?([0-9.]+)\s*[°度]/, 37),
          beta: merged.beta ?? symAngle ?? extractNum(/β\s*=\s*([0-9.]+)\s*[°度]?/, null) ?? extractNum(/Q[^0-9]*?([0-9.]+)\s*[°度]/, 53),
          h: merged.h ?? extractNum(/(?:高度|h\s*=)\s*h?\s*=?\s*([0-9.]+)\s*m/, 10),
          g: merged.g ?? extractNum(/g\s*(?:取|=)\s*([0-9.]+)/, 10),
        },
      };
    }

    if (modelId === 'vertical_circle') {
      const isRod = /轻杆|细杆|管道|圆管/.test(text);
      const viewPoint = /最高点/.test(text) && !/最低点/.test(text) ? 'top' : /最低点/.test(text) && !/最高点/.test(text) ? 'bottom' : 'anim';
      const gVal = merged.g ?? extractNum(/g\s*(?:取|=)\s*([0-9.]+)/, 10);
      const rVal = merged.R ?? merged.L ?? merged.r ?? extractNum(/(?:半径|长)\s*[RL]?\s*=?\s*([0-9.]+)\s*m/, 1.0);
      const topForceK = extractNum(/弹力(?:大小)?(?:等于|为)\s*([0-9.]+)\s*mg/i, null);
      const vTopFromForce = topForceK != null && /最高点/.test(text) ? Math.round(Math.sqrt((topForceK + 1) * gVal * rVal) * 100) / 100 : null;
      const isCriticalTop = /恰好(?:能|能够)?(?:到达|通过)最高点/.test(text);
      const vTopCrit = isCriticalTop ? (isRod ? 0 : Math.round(Math.sqrt(gVal * rVal) * 100) / 100) : null;
      const resolvedView = merged.viewPoint || viewPoint;
      return {
        modelId: 'vertical_circle',
        params: {
          supportType: merged.supportType || (isRod ? 'rod' : 'rope'),
          viewPoint: resolvedView,
          m: merged.m ?? extractNum(/(?<![A-Za-z])m\s*=\s*([0-9.]+)/, null) ?? extractNum(/质量(?:为)?\s*([0-9.]+)\s*kg/, 1),
          R: rVal,
          vTop: merged.vTop ?? merged.v ?? merged.v0 ?? vTopFromForce ?? vTopCrit ?? extractNum(/([0-9.]+)\s*m\/s(?![²2\^])/, Math.round(Math.sqrt(gVal * rVal) * 100) / 100),
          theta: resolvedView === 'top' ? 0 : resolvedView === 'bottom' ? 180 : (merged.theta ?? extractNum(/([0-9.]+)\s*[°度]/, 0)),
          g: gVal,
        },
      };
    }

    if (modelId === 'orbit') {
      return {
        modelId: 'orbit',
        params: {
          orbitStage: merged.orbitStage || 'auto',
          r1: merged.r1 ?? extractNum(/r1\s*=\s*([0-9.]+)/i, 7),
          r2: merged.r2 ?? extractNum(/r2\s*=\s*([0-9.]+)/i, 21),
          GM: merged.GM ?? 400,
          m: merged.m ?? extractNum(/质量(?:为)?\s*([0-9.]+)\s*kg/, 1000),
        },
      };
    }

    if (modelId === 'composite') {
      if (hasSpring && hasIncline) {
        return {
          modelId: 'composite',
          params: {
            topology: 'incline_spring',
            m: merged.m ?? extractNum(/质量(?:为)?\s*([0-9.]+)\s*kg/, 2),
            theta: merged.theta ?? extractNum(/([0-9.]+)\s*[°度]/, 30),
            k: merged.k ?? extractNum(/(?:劲度系数|k)\s*(?:为|=)?\s*([0-9.]+)/, 50),
            x0: merged.x0 ?? extractNum(/(?:压缩|伸长)\s*([0-9.]+)\s*m/, 0.4),
            mu: merged.mu ?? (/光滑/.test(text) ? 0 : extractNum(/μ\s*(?:为|=)?\s*([0-9.]+)/, 0)),
            g: merged.g ?? extractNum(/g\s*(?:取|=)\s*([0-9.]+)/, 10),
          },
        };
      }
      return {
        modelId: 'composite',
        params: {
          topology: merged.topology || 'incline_pulley',
          mA: merged.mA ?? merged.m1 ?? extractNum(/悬挂[^0-9]*?([0-9.]+)\s*kg/, 4),
          mB: merged.mB ?? merged.m2 ?? extractNum(/斜面[^0-9]*?([0-9.]+)\s*kg/, 3),
          theta: merged.theta ?? extractNum(/([0-9.]+)\s*[°度]/, 30),
          mu: merged.mu ?? (/光滑/.test(text) ? 0 : extractNum(/μ\s*(?:为|=)?\s*([0-9.]+)/, 0.2)),
          g: merged.g ?? extractNum(/g\s*(?:取|=)\s*([0-9.]+)/, 10),
        },
      };
    }

    // 原有基础模型参数补齐
    let baseParams = { ...MODELS[modelId].samples[0].params, ...merged };
    if (modelId === 'incline') {
      const thetaVal = merged.theta ?? merged.alpha ?? extractNum(/([0-9.]+)\s*[°度]/, baseParams.theta);
      const isCriticalStand = /稳定(?:地)?站立|不能小于|动摩擦因数最小/.test(text);
      const critMu = Math.ceil(Math.tan((thetaVal * Math.PI) / 180) * 100) / 100;
      const textMu = /光滑/.test(text) ? 0 : extractNum(/(?:动摩擦(?:系数|因数)?|μ)\s*[为=:：]?\s*([0-9.]+)/, null);
      const muKVal = merged.muK ?? merged.mu ?? textMu ?? (isCriticalStand ? critMu : baseParams.muK);
      const muSVal = merged.muS ?? (/最大静摩擦力等于滑动摩擦力/.test(text) ? muKVal : (textMu ?? (isCriticalStand ? critMu : baseParams.muS)));
      baseParams = {
        m: merged.m ?? extractNum(/质量(?:为)?\s*m?\s*=?\s*([0-9.]+)/, baseParams.m),
        theta: thetaVal,
        muK: muKVal,
        muS: muSVal,
        g: merged.g ?? extractNum(/g\s*(?:取|=)?\s*([0-9.]+)/i, baseParams.g),
      };
    } else if (modelId === 'pull') {
      baseParams = {
        m: merged.m ?? extractNum(/质量\s*([0-9.]+)/, baseParams.m),
        F: merged.F ?? extractNum(/([0-9.]+)\s*N/, baseParams.F),
        alpha: merged.alpha ?? merged.theta ?? extractNum(/([0-9.]+)\s*[°度]/, baseParams.alpha),
        mu: merged.mu ?? extractNum(/摩擦(?:系数|因数)?\s*[为=:：]?\s*([0-9.]+)/, baseParams.mu),
        g: merged.g ?? extractNum(/g\s*(?:取|=)?\s*([0-9.]+)/i, baseParams.g),
      };
    } else if (modelId === 'projectile') {
      const parsedV0 = (merged.v0 && merged.v0 > 0 ? merged.v0 : null) ?? extractNum(/([0-9.]+)\s*m\/s(?![²2\^])/, null);
      const parsedH0 = (merged.h0 && merged.h0 > 0 ? merged.h0 : null) ?? (merged.h && merged.h > 0 ? merged.h : null) ?? extractNum(/(?:高|高度)\s*([0-9.]+)\s*m/, null);
      baseParams = {
        v0: parsedV0 ?? baseParams.v0,
        h0: parsedH0 ?? baseParams.h0,
        m: (merged.m && merged.m > 0 ? merged.m : null) ?? extractNum(/质量\s*([0-9.]+)/, baseParams.m),
        g: (merged.g && merged.g > 0 ? merged.g : null) ?? extractNum(/g\s*(?:取|=)?\s*([0-9.]+)/i, baseParams.g),
      };
    } else if (modelId === 'spring') {
      baseParams = {
        m: merged.m ?? extractNum(/质量\s*([0-9.]+)/, baseParams.m),
        k: merged.k ?? extractNum(/(?:劲度系数|k)\s*[为=:：]?\s*([0-9.]+)/i, baseParams.k),
        A: merged.A ?? extractNum(/(?:拉开|振幅)\s*([0-9.]+)\s*m/, baseParams.A),
        g: merged.g ?? extractNum(/g\s*(?:取|=)?\s*([0-9.]+)/i, baseParams.g),
      };
    }
    return { modelId, params: baseParams };
  }

  function runLocalDemoAI(payload) {
    const text = payload.problemText || '';
    if (payload.action === 'build_experiment') {
      const resolved = detectModelAndParamsFromText(text, {}, '', '');
      const targetModel = MODELS[resolved.modelId] ? resolved.modelId : 'incline';
      const norm = MODELS[targetModel].normalizeParams(resolved.params);
      const st = MODELS[targetModel].compute(norm, 0);
      return {
        ok: true,
        action: 'build_experiment',
        modelType: targetModel,
        model: targetModel,
        phase: /匀速/.test(text) ? 'uniform' : 'accelerate',
        params: norm,
        summary: `已按严格 Schema 识别为「${MODELS[targetModel].title}」，并将提取参数自动同步至右侧控制变量滑块与实时仿真引擎。`,
        formulaHint: '建议先点「仅看题目原图」核对原题装置，再切回「显示受力分析图」观察各力矢量与 v-t 曲线联动。',
        thinkingSteps: MODELS[targetModel].getThinkingSteps(norm, st),
      };
    }

    // 本地演示：解析学生解法并生成图形化对错对比数据
    const model = MODELS[payload.model];
    const computed = model.compute(payload.currentParams, 0);
    const sol = payload.studentSolution || '';

    if (payload.model === 'equilibrium') {
      const qIsDown = payload.currentParams.qDir === 'down';
      const wrongQUp = qIsDown && (/斜向上|两绳均|\+\s*T_?Q\s*\*?\s*cos|336|252/i.test(sol));
      const tp = computed.TP ?? 0;
      const tq = computed.TQ ?? 0;
      return {
        ok: true,
        action: 'diagnose',
        verdict: wrongQUp
          ? '发现关键方向错误：地面控制绳 Q 应为斜向下拉，而非斜向上！'
          : '共点力平衡列式方向基本正确！',
        level: wrongQUp ? 'fix' : 'good',
        visualDiff: {
          forces: [
            { label: 'G', angle: 90, status: 'ok' },
            { label: 'TP', angle: -90 - (payload.currentParams.alpha || 37), status: wrongQUp ? 'warn' : 'ok' },
            { label: 'TQ', angle: qIsDown ? 90 - (payload.currentParams.beta || 53) : -90 + (payload.currentParams.beta || 53), status: wrongQUp ? 'error' : 'ok' },
          ],
          correctAccel: 0,
          studentAccel: wrongQUp ? 2.8 : 0,
        },
        forceChecks: [
          { name: '重力 G', status: '✓ 正确', detail: `竖直向下，G = mg = ${(computed.G ?? 0).toFixed(0)} N。` },
          {
            name: '高处拉绳 TP',
            status: wrongQUp ? '✗ 数值偏小' : '✓ 正确',
            detail: wrongQUp
              ? `误将 TQ 竖直分量写成向上，导致 TP 算小（真实 TP ≈ ${tp.toFixed(0)} N）。`
              : `与竖直成 α=${payload.currentParams.alpha}° 斜向上，TP ≈ ${tp.toFixed(0)} N。`,
          },
          {
            name: '地面拉绳 TQ',
            status: wrongQUp ? '✗ 方向画反' : '✓ 正确',
            detail: wrongQUp
              ? `题干“另一人在地面控制绳子 Q”，故 TQ 竖直分量应向下：TP·cosα - TQ·cosβ = mg（真实 TQ ≈ ${tq.toFixed(0)} N）。`
              : `与竖直成 β=${payload.currentParams.beta}° ${qIsDown ? '斜向下' : '斜向上'}，TQ ≈ ${tq.toFixed(0)} N。`,
          },
        ],
        misconceptions: wrongQUp
          ? ['套用“两绳斜向上挂物”的惯性思维，忽略了人站在地面导致绳 Q 竖直分量向下，把减号写成了加号。']
          : ['平衡列式方向准确，注意缓慢下降过程中总功 W = -mgh。'],
        guidance: [
          '先看施力人位置：高处的人拉绳 P 斜向上，地面的人拉绳 Q 斜向下。',
          '列竖直平衡：TP·cosα = mg + TQ·cosβ；水平平衡：TP·sinα = TQ·sinβ。',
          '拖动上方 α、β 滑块，观察两绳夹角变小时张力如何急剧增大。',
        ],
        nextExperiment: '试着在实验台切换「高处双绳斜向上」与「地面斜向下拉」，一眼对比两组张力为何相差 3 倍以上！',
      };
    }

    const wrongNormal = /N\s*=\s*mg(?!\s*\*?\s*cos)/i.test(sol) && (payload.model === 'incline' || payload.model === 'pull');
    const missingFriction = payload.model === 'incline' && payload.currentParams.muK > 0 && !/f|摩擦|μ/i.test(sol);
    const studentAMatch = sol.match(/a\s*=\s*([0-9.]+)/i);
    const correctA = Number(computed.a ?? computed.absA ?? 0);
    let studentA = studentAMatch ? parseFloat(studentAMatch[1]) : correctA;
    if (!studentAMatch) {
      if (missingFriction && payload.model === 'incline') {
        studentA = payload.currentParams.g * Math.sin((payload.currentParams.theta * Math.PI) / 180);
      } else if (wrongNormal && payload.model === 'incline') {
        studentA = Math.max(0, payload.currentParams.g * (Math.sin((payload.currentParams.theta * Math.PI) / 180) - payload.currentParams.muK));
      }
    }

    const hasError = wrongNormal || missingFriction || Math.abs(studentA - correctA) > 0.15;
    const forces =
      payload.model === 'incline'
        ? [
            { label: 'G', angle: 90, status: 'ok' },
            { label: 'N', angle: -90 + payload.currentParams.theta, status: wrongNormal ? 'error' : 'ok' },
            { label: 'f', angle: -180 + payload.currentParams.theta, status: missingFriction ? 'missing' : wrongNormal ? 'warn' : 'ok' },
          ]
        : [
            { label: 'G', angle: 90, status: 'ok' },
            { label: 'N', angle: -90, status: wrongNormal ? 'error' : 'ok' },
            { label: 'f', angle: 180, status: missingFriction ? 'missing' : 'ok' },
          ];

    return {
      ok: true,
      action: 'diagnose',
      verdict: hasError ? '发现关键受力或计算偏差，请看下方图形化对比' : '受力分析与核心列式基本正确！',
      level: hasError ? 'fix' : 'good',
      visualDiff: {
        forces,
        correctAccel: correctA,
        studentAccel: studentA,
      },
      forceChecks: [
        { name: '重力 G', status: '✓ 正确', detail: `竖直向下，大小为 mg = ${(computed.G ?? 0).toFixed(1)} N。` },
        {
          name: '支持力 N',
          status: wrongNormal ? '✗ 易错偏差' : '✓ 正确',
          detail: wrongNormal
            ? '检测到写成了 N = mg！斜面或斜拉场景下支持力不等于重力，请重新按垂直方向平衡列式。'
            : `垂直于接触面，大小 ${(computed.N ?? 0).toFixed(1)} N。`,
        },
        {
          name: '摩擦力 f',
          status: missingFriction ? '✗ 疑似遗漏' : '✓ 已考虑',
          detail: missingFriction
            ? '题干给出了摩擦系数，但你的解法中未体现摩擦力，导致推演加速度偏大（见红虚线）。'
            : `沿接触面阻碍相对运动趋势，大小 ${(computed.f ?? 0).toFixed(1)} N。`,
        },
      ],
      misconceptions: hasError
        ? [
            wrongNormal ? '把支持力直接代入 N = mg，导致摩擦力计算偏大、加速度偏小。' : '列式或数值代入与真实物理规律存在偏差，可对比右侧红虚线与绿实线。',
          ]
        : ['保持良好习惯：画完受力图后再建立正交坐标系列式。'],
      guidance: [
        '对照左侧受力核对图：绿色实线为正确受力，红色虚线标出了遗漏或大小有误的力。',
        '对照右侧 v-t 推演图：观察你的算式预测曲线（红虚线）与真实物理曲线（绿实线）的差距。',
        '修改解法后可再次点击「AI 图解诊断」复查。',
      ],
      nextExperiment: '建议在上方参数区拖动倾角或摩擦系数，直观验证支持力与摩擦力的联动变化。',
    };
  }

  function applyBuildResult(data, sourceLabel) {
    const recognizedText =
      (typeof data.extractedProblem === 'string' && data.extractedProblem.trim()) ||
      el.problemInput.value;

    // 严格读取 JSON Schema：modelType（首选）或 model（兼容）、params、phase
    const aiModelRaw = String(data.modelType || data.model || '').trim();
    let incomingParams = { ...(data.params || {}) };
    if (data.topology && !incomingParams.topology) {
      incomingParams.topology = data.topology;
    }
    if (data.compositeSpec && typeof data.compositeSpec === 'object') {
      if (data.compositeSpec.topology) incomingParams.topology = data.compositeSpec.topology;
      if (data.compositeSpec.params) incomingParams = { ...incomingParams, ...data.compositeSpec.params };
    }

    const resolved = detectModelAndParamsFromText(
      recognizedText,
      incomingParams,
      aiModelRaw,
      data.phase || ''
    );
    const targetModel = MODELS[resolved.modelId] ? resolved.modelId : state.modelId;
    const autoCorrected = Boolean(aiModelRaw && aiModelRaw !== targetModel);

    // 若目标为组合模型，先切换拓扑再标准化参数，确保拓扑选项卡高亮与参数严格一致
    if (
      targetModel === 'composite' &&
      resolved.params &&
      resolved.params.topology &&
      typeof MODELS.composite.setTopology === 'function'
    ) {
      MODELS.composite.setTopology(resolved.params.topology);
    }

    // 用解析出的真实参数强制覆盖滑块与物理计算（禁止停留在默认 m1=3, m2=2）
    const normalized = MODELS[targetModel].normalizeParams(resolved.params);
    if (targetModel === 'composite' && resolved.params && resolved.params.topology) {
      normalized.topology = resolved.params.topology;
    }
    state.customThinkingSteps = Array.isArray(data.thinkingSteps) ? data.thinkingSteps : null;
    state.revealedSteps.clear();

    if (recognizedText) {
      el.problemInput.value = recognizedText;
    }

    selectModel(targetModel, normalized, recognizedText);
    // 强制重渲染并高亮所有已同步的控制变量滑块
    renderParamsUI(Object.keys(normalized));
    renderFrame();
    renderThinkingSteps();

    const syncedChips = MODELS[targetModel].paramDefs
      .filter((d) => normalized[d.key] !== undefined)
      .map((d) => `<span class="block-chip">${escapeHtml(d.key)} = ${normalized[d.key]}</span>`)
      .join('');

    el.aiResultPanel.classList.remove('hidden');
    el.aiResultEyebrow.textContent = 'AI 搭实验 · 参数已强制同步';
    el.aiResultTitle.textContent = `已自动搭建「${MODELS[targetModel].title}」实验图`;
    el.aiSourceBadge.textContent = autoCorrected ? `${sourceLabel} · 模型精准纠偏` : sourceLabel;
    el.aiResultBody.innerHTML = `
      <div class="verdict-banner">
        <div class="verdict-title">${formatPhysicsHtml(data.summary || '参数已同步至实验台与滑块')}</div>
        <span class="verdict-pill good">参数已同步</span>
      </div>
      ${syncedChips ? `<div class="ai-section"><h4>已同步至右侧滑块的参数</h4><div class="block-chips">${syncedChips}</div></div>` : ''}
      ${data.formulaHint ? `<div class="ai-section"><h4>思考与观察建议</h4><p style="margin:0;color:var(--text-secondary)">${formatPhysicsHtml(data.formulaHint)}</p></div>` : ''}
    `;
    showToast(
      autoCorrected
        ? `已精准匹配为「${MODELS[targetModel].title}」并同步参数至滑块！`
        : data.extractedProblem
        ? '已识别题目并自动同步参数与实验图！'
        : 'AI 已搭建实验图并同步右侧控制变量滑块'
    );
  }

  function renderDiagnoseResult(data, sourceLabel) {
    el.aiResultPanel.classList.remove('hidden');
    el.aiResultEyebrow.textContent = 'AI 解法图解诊断';
    el.aiResultTitle.textContent = '对错分析与图形化演示对比';
    el.aiSourceBadge.textContent = sourceLabel;

    const pillClass = data.level === 'good' ? 'good' : data.level === 'fix' ? 'fix' : 'warn';
    const checksHtml = (data.forceChecks || [])
      .map(
        (c) => `
        <div class="check-item">
          <strong>${formatPhysicsHtml(c.name)} · ${escapeHtml(c.status || '')}</strong>
          <p>${formatPhysicsHtml(c.detail || '')}</p>
        </div>`
      )
      .join('');

    const miscHtml = (data.misconceptions || []).map((m) => `<li>${formatPhysicsHtml(m)}</li>`).join('');
    const guideHtml = (data.guidance || []).map((g) => `<li>${formatPhysicsHtml(g)}</li>`).join('');

    el.aiResultBody.innerHTML = `
      <div class="verdict-banner">
        <div class="verdict-title">${formatPhysicsHtml(data.verdict || '诊断完成')}</div>
        <span class="verdict-pill ${pillClass}">${pillClass === 'good' ? '解答正确' : pillClass === 'fix' ? '存在偏差' : '可进一步完善'}</span>
      </div>
      <div class="diag-visual-card">
        <canvas id="diagCanvas" width="760" height="210"></canvas>
      </div>
      ${checksHtml ? `<div class="check-grid">${checksHtml}</div>` : ''}
      ${miscHtml ? `<div class="ai-section"><h4>错因定位</h4><ul>${miscHtml}</ul></div>` : ''}
      ${guideHtml ? `<div class="ai-section"><h4>分步订正引导</h4><ul>${guideHtml}</ul></div>` : ''}
      ${data.nextExperiment ? `<div class="ai-section"><h4>推荐实验台验证</h4><p style="margin:0;color:var(--text-secondary)">${formatPhysicsHtml(data.nextExperiment)}</p></div>` : ''}
    `;

    const diagCanvas = document.getElementById('diagCanvas');
    if (diagCanvas && data.visualDiff) {
      drawVisualDiagnosis(diagCanvas, data.visualDiff);
    }
    el.aiResultPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const SUBSCRIPT_ALIAS = {
    ground: '地',
    floor: '地',
    earth: '地',
    static: '静',
    kinetic: '动',
    slide: '滑',
    sliding: '滑',
    friction: '摩',
    fric: '摩',
    normal: 'N',
    net: '合',
    total: '总',
    centripetal: '向',
    spring: '弹',
    elastic: '弹',
    tension: 'T',
    gravity: '重',
    pull: '拉',
    push: '推',
    block: '块',
    wedge: '斜',
    incline: '斜',
    slope: '斜',
    up: '上',
    down: '下',
    left: '左',
    right: '右',
    before: '前',
    after: '后',
    init: '0',
    initial: '0',
    final: '末',
    land: '落',
    peak: '顶',
    top: '顶',
    bottom: '底',
  };

  function mapSubscript(raw) {
    const key = raw.trim().toLowerCase();
    return SUBSCRIPT_ALIAS[key] || raw.trim();
  }

  // 零依赖物理公式美化渲染器：将代码写法（f_ground、*、^）与残留 LaTeX 转为规范教材排版
  function formatPhysicsHtml(str) {
    if (str == null) return '';
    let s = String(str);
    // 1. 修复被 JSON.parse 误吞为控制字符的 LaTeX 命令（如 \frac -> \f+rac, \theta -> \t+heta）
    s = s
      .replace(/\x0crac(?=\{)/g, '\\frac')
      .replace(/\t(heta|an|ext|imes|au|frac|o\b)/g, '\\t$1')
      .replace(/\x08(eta|ig|igg|oldsymbol)/g, '\\b$1')
      .replace(/\r(ho|ight)/g, '\\r$1');

    // 2. 先做 HTML 转义，确保 XSS 安全
    s = escapeHtml(s);

    // 3. 清理多余双反斜杠、LaTeX 定界符与缩放命令
    s = s
      .replace(/\\\\(?=[A-Za-z()[\],;:!])/g, '\\')
      .replace(/\$\$/g, '')
      .replace(/\$/g, '')
      .replace(/\\\(|\\\)|\\\[|\\\]/g, '')
      .replace(/\\(?:left|right|big|Big|bigg|Bigg)(?=[()[\]|{}.,/])/g, '')
      .replace(/\\(?:,|;|:|!|quad|qquad)/g, ' ');

    // 4. 处理 \text / \mathrm / \mathbf / \vec
    s = s
      .replace(/\\(?:text|mathrm|mathbf|boldsymbol|operatorname)\{([^{}]+)\}/g, '$1')
      .replace(/\\(?:vec|overrightarrow)\{([^{}]+)\}/g, '<span class="math-vec">$1</span>');

    // 5. 常见 LaTeX 符号替换
    const latexMap = [
      [/\\(?:sin|cos|tan|cot|sec|csc|ln|lg|log)\b/g, (m) => m.slice(1)],
      [/\\theta\b/g, 'θ'],
      [/\\alpha\b/g, 'α'],
      [/\\beta\b/g, 'β'],
      [/\\gamma\b/g, 'γ'],
      [/\\varphi\b|\\phi\b/g, 'φ'],
      [/\\omega\b/g, 'ω'],
      [/\\Omega\b/g, 'Ω'],
      [/\\Delta\b/g, 'Δ'],
      [/\\delta\b/g, 'δ'],
      [/\\pi\b/g, 'π'],
      [/\\lambda\b/g, 'λ'],
      [/\\rho\b/g, 'ρ'],
      [/\\sigma\b/g, 'σ'],
      [/\\tau\b/g, 'τ'],
      [/\\eta\b/g, 'η'],
      [/\\mu\b/g, 'μ'],
      [/\\times\b/g, '×'],
      [/\\cdot\b/g, '·'],
      [/\\div\b/g, '÷'],
      [/\\pm\b/g, '±'],
      [/\\mp\b/g, '∓'],
      [/\\approx\b/g, '≈'],
      [/\\neq\b|\\ne\b/g, '≠'],
      [/\\leq\b|\\le\b/g, '≤'],
      [/\\geq\b|\\ge\b/g, '≥'],
      [/\\Rightarrow\b/g, '⇒'],
      [/\\rightarrow\b|\\to\b/g, '→'],
      [/\\leftarrow\b/g, '←'],
      [/\\iff\b/g, '⇔'],
      [/\\infty\b/g, '∞'],
      [/\\perp\b/g, '⊥'],
      [/\\parallel\b/g, '∥'],
      [/\\propto\b/g, '∝'],
      [/\^\\circ|\\circ\b/g, '°'],
    ];
    for (const [re, rep] of latexMap) {
      s = s.replace(re, rep);
    }

    // 6. 代码风格乘方 **、Markdown 粗体与星号乘号 * 规范化
    s = s
      .replace(/([A-Za-z0-9)θμωαβ])\*\*(\d+)/g, '$1^$2')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(\d)\s*\*\s*(?=\d)/g, '$1 × ')
      .replace(/([A-Za-z0-9)θμωαβ°])\s*\*\s*(?=[A-Za-z0-9(θμωαβ√])/g, '$1·');

    // 7. 分数 \frac{a}{b} 与根号 \sqrt{a}（类名不使用下划线，避免被下标正则误匹配）
    for (let i = 0; i < 3; i++) {
      const next = s
        .replace(
          /\\[dt]?frac\{([^{}]+)\}\{([^{}]+)\}/g,
          '<span class="math-frac"><span class="math-num">$1</span><span class="math-den">$2</span></span>'
        )
        .replace(
          /\\sqrt\{([^{}]+)\}/g,
          '<span class="math-sqrt"><span class="math-sqrt-sign">√</span><span class="math-sqrt-body">$1</span></span>'
        );
      if (next === s) break;
      s = next;
    }
    s = s.replace(/\\sqrt\b/g, '√');

    // 8. 下标（先花括号下标，再下划线下标）
    s = s
      .replace(/([A-Za-zμθαβωΔ])_\{([^{}]+)\}/g, (_, base, sub) => `${base}<sub>${mapSubscript(sub)}</sub>`)
      .replace(/([A-Za-zμθαβωΔ])_([A-Za-z0-9\u4e00-\u9fa5]+)/g, (_, base, sub) => `${base}<sub>${mapSubscript(sub)}</sub>`);

    // 9. 上标（先花括号上标，再单 token 上标）
    s = s
      .replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>')
      .replace(/([A-Za-z0-9)θμωαβ\u4e00-\u9fa5])\^(-?[0-9]+|[a-zA-Z])/g, '$1<sup>$2</sup>');

    // 10. 换行保留
    s = s.replace(/\n/g, '<br>');
    return s;
  }

  // ==================== MCP 实时桥接（与 n8n 并存） ====================
  function getMcpEndpointUrl() {
    if (window.location.protocol.startsWith('http')) {
      return `${window.location.origin}/mcp`;
    }
    return 'http://127.0.0.1:8765/mcp';
  }

  function getMcpSnippetText() {
    const endpoint = getMcpEndpointUrl();
    return JSON.stringify(
      {
        mcpServers: {
          'physics-lab-ai-studio': {
            url: endpoint,
          },
        },
      },
      null,
      2
    );
  }

  function refreshMcpModalUi() {
    if (el.mcpEndpointInput) el.mcpEndpointInput.value = getMcpEndpointUrl();
    if (el.mcpConfigSnippet) el.mcpConfigSnippet.textContent = getMcpSnippetText();
    if (el.mcpEnabledCheckbox) el.mcpEnabledCheckbox.checked = Boolean(state.config.mcpEnabled);
    if (el.mcpBridgeStatusBadge) {
      if (!window.location.protocol.startsWith('http')) {
        el.mcpBridgeStatusBadge.textContent = '请通过本地服务启动';
        el.mcpBridgeStatusBadge.className = 'mcp-pill';
      } else if (state.mcpOnline && state.config.mcpEnabled) {
        el.mcpBridgeStatusBadge.textContent = 'MCP 桥接在线';
        el.mcpBridgeStatusBadge.className = 'mcp-pill online';
      } else if (!state.config.mcpEnabled) {
        el.mcpBridgeStatusBadge.textContent = '已暂停 MCP 驱动';
        el.mcpBridgeStatusBadge.className = 'mcp-pill';
      } else {
        el.mcpBridgeStatusBadge.textContent = '未检测到本地 MCP 服务';
        el.mcpBridgeStatusBadge.className = 'mcp-pill';
      }
    }
  }

  async function copyTextSafe(text, label) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast(`已复制${label}`);
    } catch (_) {
      showToast(`复制失败，请手动选中复制${label}`);
    }
  }

  function buildLabSnapshot(kpis) {
    const model = getModel();
    return {
      workMode: state.workMode,
      viewLayer: state.viewLayer,
      modelId: state.modelId,
      modelTitle: model ? model.title : state.modelId,
      params: state.params,
      t: Number(state.t.toFixed(3)),
      duration: Number(getDuration().toFixed(3)),
      playing: state.playing,
      speed: state.speed,
      showDecompose: state.showDecompose,
      problemText: el.problemInput ? el.problemInput.value : '',
      studentSolution: el.solutionInput ? el.solutionInput.value : '',
      sceneMeta: el.sceneMeta ? el.sceneMeta.textContent : '',
      kpis: Array.isArray(kpis) ? kpis : [],
    };
  }

  function scheduleMcpStatePush(kpis) {
    if (!isLocalLabHost() || !state.config.mcpEnabled) return;
    if (state.mcpSyncTimer) return;
    const delay = state.playing ? 500 : 180;
    state.mcpSyncTimer = setTimeout(() => {
      state.mcpSyncTimer = null;
      pushMcpStateNow(kpis);
    }, delay);
  }

  async function pushMcpStateNow(kpis) {
    if (!isLocalLabHost() || !state.config.mcpEnabled) return;
    try {
      const resp = await fetch('/api/mcp-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildLabSnapshot(kpis)),
      });
      if (resp.ok && !state.mcpOnline) {
        state.mcpOnline = true;
        updateConnectionBadge();
        refreshMcpModalUi();
      }
    } catch (_) {}
  }

  function handleMcpEvent(ev) {
    if (!ev || !ev.command) return;
    const data = ev.data || {};
    if (ev.command === 'build_experiment') {
      applyBuildResult(data, 'MCP Agent 驱动');
      pushMcpStateNow();
      return;
    }
    if (ev.command === 'update_parameters') {
      const model = getModel();
      if (!model || !data.params || typeof data.params !== 'object') return;
      stopSimulation(false);
      state.params = model.normalizeParams({ ...state.params, ...data.params });
      state.customThinkingSteps = null;
      renderModelSubBar();
      renderCompositeBar();
      renderParamsUI(Object.keys(data.params));
      renderFrame();
      renderThinkingSteps();
      showToast('MCP Agent 已实时同步控制变量参数');
      pushMcpStateNow();
      return;
    }
    if (ev.command === 'control_simulation') {
      if (data.workMode && ['problem', 'diagnose', 'free'].includes(data.workMode)) {
        setWorkMode(data.workMode);
      }
      if (data.viewLayer && ['scene_only', 'full'].includes(data.viewLayer)) {
        setViewLayer(data.viewLayer);
      }
      if (typeof data.showDecompose === 'boolean') {
        state.showDecompose = data.showDecompose;
        if (el.showDecompose) el.showDecompose.checked = data.showDecompose;
      }
      if (typeof data.speed === 'number' && Number.isFinite(data.speed) && data.speed > 0) {
        state.speed = data.speed;
        if (el.speedSelect) el.speedSelect.value = String(data.speed);
      }
      if (typeof data.t === 'number' && Number.isFinite(data.t)) {
        stopSimulation(false);
        state.t = Math.max(0, Math.min(getDuration(), data.t));
      }
      if (data.playback === 'reset') {
        stopSimulation(false);
        state.t = 0;
        renderFrame();
      } else if (data.playback === 'pause') {
        stopSimulation(true);
      } else if (data.playback === 'play') {
        renderFrame();
        startSimulation();
      } else {
        renderFrame();
      }
      pushMcpStateNow();
      return;
    }
    if (ev.command === 'push_visual_diagnosis') {
      renderDiagnoseResult(data, 'MCP Agent 图解诊断');
      showToast('MCP Agent 已推送图形化错因诊断');
      pushMcpStateNow();
    }
  }

  async function startMcpBridge() {
    if (!isLocalLabHost()) return;
    try {
      const resp = await fetch('/api/mcp-status', { cache: 'no-store' });
      if (resp.ok) {
        const st = await resp.json();
        state.mcpOnline = Boolean(st && st.ok);
        state.mcpSeq = Number(st && st.eventSeq) || 0;
        updateConnectionBadge();
        refreshMcpModalUi();
        if (state.config.mcpEnabled) pushMcpStateNow();
      }
    } catch (_) {
      state.mcpOnline = false;
      updateConnectionBadge();
    }

    if (state.mcpPollTimer) clearInterval(state.mcpPollTimer);
    state.mcpPollTimer = setInterval(async () => {
      if (!state.config.mcpEnabled) return;
      try {
        const resp = await fetch(`/api/mcp-events?since=${state.mcpSeq}`, { cache: 'no-store' });
        if (!resp.ok) return;
        const data = await resp.json();
        if (!state.mcpOnline) {
          state.mcpOnline = true;
          updateConnectionBadge();
          refreshMcpModalUi();
        }
        if (data && Array.isArray(data.events) && data.events.length > 0) {
          for (const ev of data.events) {
            if (typeof ev.seq === 'number' && ev.seq > state.mcpSeq) {
              state.mcpSeq = ev.seq;
            }
            handleMcpEvent(ev);
          }
        } else if (data && typeof data.seq === 'number' && data.seq > state.mcpSeq) {
          state.mcpSeq = data.seq;
        }
      } catch (_) {}
    }, 800);
  }

  // 设置弹窗
  function openSettingsModal() {
    el.webhookUrlInput.value = state.config.webhookUrl || '';
    el.defaultClassCodeInput.value = state.config.defaultClassCode || '';
    el.demoModeCheckbox.checked = Boolean(state.config.demoMode);
    refreshMcpModalUi();
    el.testResultBox.classList.add('hidden');
    el.settingsModal.classList.remove('hidden');
  }

  function closeSettingsModal() {
    el.settingsModal.classList.add('hidden');
  }

  async function testWebhookConnection() {
    const url = el.webhookUrlInput.value.trim();
    if (!url) {
      el.testResultBox.textContent = '请先输入 n8n Webhook URL';
      el.testResultBox.className = 'test-result err';
      return;
    }
    el.testWebhookBtn.disabled = true;
    el.testResultBox.textContent = '正在向 n8n 发送测试请求…';
    el.testResultBox.className = 'test-result ok';
    try {
      const resp = await postToN8n(url, {
        action: 'ping',
        classCode: el.defaultClassCodeInput.value.trim(),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.ok !== false) {
        el.testResultBox.textContent = `连接成功！n8n 响应：${data.message || 'Webhook 正常工作'}`;
        el.testResultBox.className = 'test-result ok';
      } else {
        el.testResultBox.textContent = `连接返回异常（HTTP ${resp.status}）：${data.error || '请检查课堂码或工作流是否已启用'}`;
        el.testResultBox.className = 'test-result err';
      }
    } catch (e) {
      el.testResultBox.textContent = `无法连接：${e.message}（请检查 URL、HTTPS 及 n8n CORS 配置）`;
      el.testResultBox.className = 'test-result err';
    } finally {
      el.testWebhookBtn.disabled = false;
    }
  }

  function bindEvents() {
    el.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => setWorkMode(btn.dataset.mode));
    });

    if (el.topicDrawerToggle) {
      el.topicDrawerToggle.addEventListener('click', () => {
        const isOpen = el.topicDrawer.classList.contains('open');
        setTopicDrawerOpen(!isOpen);
      });
    }

    el.topicCards.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectModel(btn.dataset.model);
        if (state.workMode !== 'free') {
          setTopicDrawerOpen(false);
        }
      });
    });

    el.topoTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        if (!MODELS.composite) return;
        const topo = MODELS.composite.setTopology(tab.dataset.topo);
        selectModel('composite', { ...topo.samples[0].params, topology: topo.id }, topo.samples[0].text);
      });
    });

    el.customTitleInput.addEventListener('input', () => {
      const v = el.customTitleInput.value.trim();
      el.simTitle.textContent = v || getModel().title;
    });

    el.exportPngBtn.addEventListener('click', exportExperimentPng);
    el.exportPngLeftBtn.addEventListener('click', exportExperimentPng);

    el.genProblemFromParamsBtn.addEventListener('click', () => {
      const model = getModel();
      const paramSummary = model.paramDefs.map((d) => `${d.label}=${state.params[d.key]}`).join('，');
      el.problemInput.value = `【按当前实验参数生成】研究模型：${model.title}。已知条件：${paramSummary}。请画出受力分析图并计算关键物理量。`;
      setWorkMode('problem');
      el.simDesc.textContent = el.problemInput.value;
      showToast('已按当前自由搭建的参数生成例题');
    });

    el.nextSampleBtn.addEventListener('click', () => {
      const model = getModel();
      state.sampleIndex = (state.sampleIndex + 1) % model.samples.length;
      const sample = model.samples[state.sampleIndex];
      stopSimulation(false);
      state.t = 0;
      state.params = model.normalizeParams(sample.params);
      state.customThinkingSteps = null;
      state.revealedSteps.clear();
      el.problemInput.value = sample.text;
      el.simDesc.textContent = sample.text;
      renderParamsUI(Object.keys(state.params));
      renderFrame();
      renderThinkingSteps();
      showToast('已切换新样题并同步实验参数');
    });

    el.problemInput.addEventListener('input', () => {
      if (state.workMode !== 'free') el.simDesc.textContent = el.problemInput.value;
      scheduleMcpStatePush();
    });
    el.solutionInput.addEventListener('input', () => {
      scheduleMcpStatePush();
    });

    el.revealAllStepsBtn.addEventListener('click', () => {
      const model = getModel();
      const st = model.compute(state.params, state.t);
      const steps = state.customThinkingSteps || model.getThinkingSteps(state.params, st);
      if (state.revealedSteps.size >= steps.length) {
        state.revealedSteps.clear();
      } else {
        steps.forEach((_, idx) => state.revealedSteps.add(idx));
      }
      renderThinkingSteps();
    });

    document.querySelectorAll('.sym-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sym = btn.dataset.sym;
        const ta = el.solutionInput;
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? ta.value.length;
        ta.value = ta.value.slice(0, start) + sym + ta.value.slice(end);
        ta.focus();
        ta.setSelectionRange(start + sym.length, start + sym.length);
      });
    });

    el.uploadZone.addEventListener('click', (e) => {
      if (e.target === el.removeImgBtn) return;
      el.imageInput.click();
    });
    el.imageInput.addEventListener('change', (e) => handleImageFile(e.target.files[0]));
    el.removeImgBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearImage();
    });
    el.uploadZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.uploadZone.classList.add('dragover');
    });
    el.uploadZone.addEventListener('dragleave', () => el.uploadZone.classList.remove('dragover'));
    el.uploadZone.addEventListener('drop', (e) => {
      e.preventDefault();
      el.uploadZone.classList.remove('dragover');
      handleImageFile(e.dataTransfer.files[0]);
    });

    el.playPauseBtn.addEventListener('click', () => {
      if (state.playing) stopSimulation(true);
      else startSimulation();
    });
    el.resetBtn.addEventListener('click', () => {
      stopSimulation(false);
      state.t = 0;
      renderFrame();
    });
    el.timeSlider.addEventListener('input', (e) => {
      if (state.playing) stopSimulation(false);
      state.t = parseFloat(e.target.value);
      renderFrame();
    });
    el.speedSelect.addEventListener('change', (e) => {
      state.speed = parseFloat(e.target.value) || 1;
    });
    el.showDecompose.addEventListener('change', (e) => {
      state.showDecompose = e.target.checked;
      renderFrame();
    });
    el.viewLayerBtns.forEach((btn) => {
      btn.addEventListener('click', () => setViewLayer(btn.dataset.view));
    });
    el.chartTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.chartMode = tab.dataset.chart;
        el.chartTabs.forEach((t) => t.classList.toggle('active', t === tab));
        renderFrame();
      });
    });

    el.aiBuildBtn.addEventListener('click', () => invokeAI('build_experiment'));
    el.aiDiagnoseBtn.addEventListener('click', () => invokeAI('diagnose'));
    el.closeAiResultBtn.addEventListener('click', () => el.aiResultPanel.classList.add('hidden'));

    el.openSettingsBtn.addEventListener('click', openSettingsModal);
    el.inlineConfigBtn.addEventListener('click', openSettingsModal);
    el.closeSettingsBtn.addEventListener('click', closeSettingsModal);
    el.cancelSettingsBtn.addEventListener('click', closeSettingsModal);
    el.settingsModal.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) closeSettingsModal();
    });
    el.saveSettingsBtn.addEventListener('click', () => {
      state.config.webhookUrl = el.webhookUrlInput.value.trim();
      state.config.defaultClassCode = el.defaultClassCodeInput.value.trim();
      state.config.demoMode = el.demoModeCheckbox.checked;
      if (el.mcpEnabledCheckbox) {
        state.config.mcpEnabled = el.mcpEnabledCheckbox.checked;
      }
      el.classCodeInput.value = state.config.defaultClassCode;
      saveConfig();
      if (state.config.mcpEnabled) pushMcpStateNow();
      closeSettingsModal();
      showToast('n8n 与 MCP 配置已保存');
    });
    if (el.copyMcpUrlBtn) {
      el.copyMcpUrlBtn.addEventListener('click', () => copyTextSafe(getMcpEndpointUrl(), ' MCP 端点地址'));
    }
    if (el.copyMcpConfigBtn) {
      el.copyMcpConfigBtn.addEventListener('click', () => copyTextSafe(getMcpSnippetText(), ' mcpServers JSON 配置'));
    }
    el.testWebhookBtn.addEventListener('click', testWebhookConnection);

    window.addEventListener('resize', () => renderFrame());
  }

  loadConfig();
  bindEvents();
  selectModel('incline');
  setWorkMode('problem');
  startMcpBridge();
})();
