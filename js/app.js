// ============================================================
// 主應用程式控制器（5A8 雨勢及雪勢與對流關係）
// ============================================================

(function () {
  const state = {
    student: null,          // { className: '5K', studentNo: 1 }
    selectedClass: '5K',
    mode: 'rain',           // 'rain' | 'snow'
    level: 5,               // 1..10
    showUpdraft: true,
    records: { rain: {}, snow: {} },
    chartPage: 'rain',      // 'rain' | 'snow'
    microExpanded: false,
    microViewMode: 'cycle'  // 'cycle' | 'ruler'
  };

  let scene3D = null;
  let microscope = null;
  let teacherDash = null;
  let toastTimer = null;

  function showToast(msg, duration = 2200) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
  }

  // ==================== 登入畫面 ====================
  function initLoginScreen() {
    const classBtns = document.querySelectorAll('.class-btn');
    const noInput = document.getElementById('student-no-input');
    const quickGrid = document.getElementById('quick-no-grid');
    const errorEl = document.getElementById('login-error');

    // 建立 1-35 快速學號按鈕（iPad 點選極快！）
    quickGrid.innerHTML = '';
    for (let n = window.APP_CONFIG.MIN_STUDENT_NO; n <= window.APP_CONFIG.MAX_STUDENT_NO; n++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-no-btn';
      btn.textContent = n;
      btn.dataset.no = n;
      btn.addEventListener('click', () => {
        noInput.value = n;
        highlightQuickNo(n);
        errorEl.classList.add('hidden');
      });
      quickGrid.appendChild(btn);
    }

    function highlightQuickNo(num) {
      quickGrid.querySelectorAll('.quick-no-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.no) === Number(num));
      });
    }

    noInput.addEventListener('input', () => {
      highlightQuickNo(noInput.value);
      errorEl.classList.add('hidden');
    });

    classBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        classBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.selectedClass = btn.dataset.class;
      });
    });

    // 若有上次登入紀錄則預填
    const prev = window.StorageService.getSession();
    if (prev && prev.className && prev.studentNo) {
      state.selectedClass = prev.className;
      classBtns.forEach((b) => b.classList.toggle('active', b.dataset.class === prev.className));
      noInput.value = prev.studentNo;
      highlightQuickNo(prev.studentNo);
    }

    document.getElementById('btn-start-lab').addEventListener('click', () => {
      const no = parseInt(noInput.value, 10);
      if (!no || no < window.APP_CONFIG.MIN_STUDENT_NO || no > window.APP_CONFIG.MAX_STUDENT_NO) {
        errorEl.textContent = `請選擇或輸入有效的學號（${window.APP_CONFIG.MIN_STUDENT_NO}–${window.APP_CONFIG.MAX_STUDENT_NO}）。`;
        errorEl.classList.remove('hidden');
        return;
      }
      enterLab(state.selectedClass, no);
    });

    // 從登入畫面直接進入教師後台
    document.getElementById('btn-login-teacher').addEventListener('click', () => {
      teacherDash.open();
    });
  }

  function enterLab(className, studentNo) {
    state.student = window.StorageService.saveSession(className, studentNo);
    state.records = window.StorageService.loadStudentRecords(state.student);

    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    document.getElementById('student-badge-text').textContent = `${className} · ${studentNo}號`;

    // 初始化 3D 場景與微觀粒子放大鏡（首次進入時）
    if (!scene3D) {
      scene3D = new window.MacroScene3D(document.getElementById('scene-canvas'));
    } else {
      scene3D.handleResize();
    }
    if (!microscope) {
      microscope = new window.MicroscopeView(document.getElementById('micro-canvas'));
    }

    updateAllSimulationViews();
    updateRecordedIndicators();
    showToast(`歡迎 ${className} ${studentNo}號！開始探究對流與雨雪的關係吧！`);
  }

  // ==================== 模擬核心同步 ====================
  function updateAllSimulationViews() {
    const data = window.SCIENCE_MODEL.getData(state.mode, state.level);

    // Body 主題切換
    document.body.classList.toggle('mode-rain', state.mode === 'rain');
    document.body.classList.toggle('mode-snow', state.mode === 'snow');

    // Top icon & 溫度模式按鈕
    document.getElementById('logo-weather-icon').textContent = state.mode === 'rain' ? '🌧️' : '❄️';
    document.getElementById('btn-mode-rain').classList.toggle('active', state.mode === 'rain');
    document.getElementById('btn-mode-snow').classList.toggle('active', state.mode === 'snow');

    // 對流強度顯示
    document.getElementById('convection-slider').value = state.level;
    document.getElementById('convection-level-val').textContent = state.level;
    document.getElementById('convection-desc').textContent = data.convectionDesc;

    // 即時數據顯示
    document.getElementById('intensity-pill').textContent = data.intensityLabel;
    document.getElementById('metric-freq').textContent = data.freq;
    document.getElementById('metric-diameter').textContent = data.diameter.toFixed(1);
    document.getElementById('metric-size-label').textContent = state.mode === 'rain' ? '雨點直徑' : '雪花直徑';
    document.getElementById('dots-mode-label').textContent = state.mode === 'rain' ? '降雨已記：' : '降雪已記：';

    // 同步至 3D 宏觀場景與微觀放大鏡
    if (scene3D) scene3D.setState(state.mode, state.level);
    if (microscope) microscope.setState(state.mode, state.level);

    updateMicroCaption();
    updateRecordedIndicators();
  }

  function updateRecordedIndicators() {
    const rainCount = Object.keys(state.records.rain).length;
    const snowCount = Object.keys(state.records.snow).length;
    document.getElementById('record-count-badge').textContent = rainCount + snowCount;

    const dotsContainer = document.getElementById('recorded-dots');
    const modeRecs = state.records[state.mode];
    dotsContainer.innerHTML = '';
    for (let lv = 1; lv <= 10; lv++) {
      const dot = document.createElement('div');
      dot.className = 'rec-dot';
      if (modeRecs[lv]) dot.classList.add('recorded');
      if (lv === state.level) dot.classList.add('current');
      dot.textContent = lv;
      dot.title = `跳至對流 ${lv} 級${modeRecs[lv] ? '（已記錄）' : ''}`;
      dot.addEventListener('click', () => {
        state.level = lv;
        updateAllSimulationViews();
      });
      dotsContainer.appendChild(dot);
    }

    // 按鈕文案反映是否已記過目前級別
    const recordBtn = document.getElementById('btn-record-data');
    if (modeRecs[state.level]) {
      recordBtn.textContent = `✅ 已記錄 ${state.level} 級（點擊更新）`;
    } else {
      recordBtn.textContent = `📝 記錄對流 ${state.level} 級數據`;
    }
  }

  function recordCurrentData() {
    const data = window.SCIENCE_MODEL.getData(state.mode, state.level);
    const alreadyHad = Boolean(state.records[state.mode][state.level]);
    state.records[state.mode][state.level] = {
      level: state.level,
      freq: data.freq,
      diameter: data.diameter,
      intensityLabel: data.intensityLabel
    };
    window.StorageService.saveStudentRecords(state.student, state.records);
    updateRecordedIndicators();

    const modeName = state.mode === 'rain' ? '降雨 (16°C)' : '降雪 (-6°C)';
    showToast(
      alreadyHad
        ? `已更新 ${modeName} 對流 ${state.level} 級：${data.freq} 次/分，直徑 ${data.diameter.toFixed(1)} mm`
        : `✅ 已記錄 ${modeName} 對流 ${state.level} 級：${data.freq} 次/分，直徑 ${data.diameter.toFixed(1)} mm`
    );
  }

  // ==================== 微觀粒子放大鏡 ====================
  function updateMicroCaption() {
    const captionEl = document.getElementById('micro-caption');
    const actionBtn = document.getElementById('btn-micro-action');
    const data = window.SCIENCE_MODEL.getData(state.mode, state.level);

    if (state.microViewMode === 'cycle') {
      actionBtn.classList.add('hidden');
      captionEl.textContent = state.mode === 'rain'
        ? `對流 ${state.level} 級（${data.convectionDesc}）：上升氣流託舉水滴反覆碰併（${data.freq} 次/分），變重至 ${data.diameter} mm 降落。`
        : `對流 ${state.level} 級（${data.convectionDesc}）：冰晶在 -6°C 雲中反覆碰撞聚結（${data.freq} 次/分），長大至 ${data.diameter} mm 飄落。`;
    } else {
      actionBtn.classList.remove('hidden');
      captionEl.textContent = state.mode === 'rain'
        ? `精密刻度尺量度：目前平均雨點直徑約 ${data.diameter.toFixed(1)} mm（對比橘色 1 級參考圓）。`
        : `精密刻度尺量度：目前平均雪花直徑約 ${data.diameter.toFixed(1)} mm（對比橘色 1 級參考圓）。`;
    }
  }

  function initMicroscopeControls() {
    const widget = document.getElementById('microscope-widget');
    const btnExpand = document.getElementById('btn-expand-microscope');
    const btnCollapse = document.getElementById('btn-collapse-microscope');

    // 預設收合於右上角
    widget.classList.add('collapsed');

    btnExpand.addEventListener('click', () => {
      state.microExpanded = true;
      widget.classList.remove('collapsed');
      btnExpand.setAttribute('aria-expanded', 'true');
      if (microscope) microscope.setExpanded(true);
    });

    btnCollapse.addEventListener('click', () => {
      state.microExpanded = false;
      widget.classList.add('collapsed');
      btnExpand.setAttribute('aria-expanded', 'false');
      if (microscope) microscope.setExpanded(false);
    });

    document.querySelectorAll('.micro-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.micro-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        state.microViewMode = tab.dataset.micro;
        if (microscope) microscope.setViewMode(state.microViewMode);
        updateMicroCaption();
      });
    });

    document.getElementById('btn-micro-action').addEventListener('click', () => {
      if (microscope) microscope.resampleSpecimen();
    });
  }

  // ==================== 觀測圖表與數據紀錄彈窗 ====================
  function openChartsModal() {
    // 預設開啟與目前實驗相同的分頁
    state.chartPage = state.mode;
    document.getElementById('charts-student-info').textContent =
      `學生：${state.student.className} ${state.student.studentNo}號　｜　橫軸：對流強度（1–10級）　縱軸：碰撞合併頻率`;
    document.getElementById('upload-status-text').textContent = '';
    document.getElementById('upload-status-text').className = 'upload-status';
    document.getElementById('charts-modal').classList.remove('hidden');
    renderChartsModalPage();
  }

  function renderChartsModalPage() {
    const page = state.chartPage;
    const isRain = page === 'rain';
    const recs = state.records[page] || {};
    const keys = Object.keys(recs).map(Number).sort((a, b) => a - b);

    // 更新分頁按鈕與計數
    document.getElementById('btn-page-rain').classList.toggle('active', isRain);
    document.getElementById('btn-page-snow').classList.toggle('active', !isRain);
    document.getElementById('tab-rain-count').textContent = Object.keys(state.records.rain).length;
    document.getElementById('tab-snow-count').textContent = Object.keys(state.records.snow).length;
    document.getElementById('page-indicator').textContent = isRain ? '1 / 2' : '2 / 2';

    // 繪製 Canvas 圖表
    const canvas = document.getElementById('observation-chart-canvas');
    window.ChartRenderer.render(canvas, page, recs, state.student);

    // 空白提示
    document.getElementById('chart-empty-hint').classList.toggle('hidden', keys.length > 0);

    // 右側數據表格
    document.getElementById('sidebar-table-title').textContent = isRain ? '🌧️ 降雨實驗數據 (16°C)' : '❄️ 降雪實驗數據 (-6°C)';
    document.getElementById('th-diameter').textContent = isRain ? '雨點直徑' : '雪花直徑';
    const tbody = document.getElementById('records-tbody');
    tbody.innerHTML = '';

    if (keys.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:16px 0;">尚無紀錄</td></tr>';
    } else {
      keys.forEach((lv) => {
        const r = recs[lv];
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${lv} 級</td>
          <td>${r.freq} 次/分</td>
          <td>${Number(r.diameter).toFixed(1)} mm</td>
          <td><button type="button" class="btn-del-row" title="刪除此筆">✕</button></td>
        `;
        tr.querySelector('.btn-del-row').addEventListener('click', () => {
          delete state.records[page][lv];
          window.StorageService.saveStudentRecords(state.student, state.records);
          updateRecordedIndicators();
          renderChartsModalPage();
        });
        tbody.appendChild(tr);
      });
    }
  }

  function initChartsModalControls() {
    document.getElementById('btn-open-charts').addEventListener('click', openChartsModal);

    document.getElementById('btn-page-rain').addEventListener('click', () => {
      state.chartPage = 'rain';
      renderChartsModalPage();
    });
    document.getElementById('btn-page-snow').addEventListener('click', () => {
      state.chartPage = 'snow';
      renderChartsModalPage();
    });

    document.getElementById('btn-prev-chart-page').addEventListener('click', () => {
      state.chartPage = state.chartPage === 'rain' ? 'snow' : 'rain';
      renderChartsModalPage();
    });
    document.getElementById('btn-next-chart-page').addEventListener('click', () => {
      state.chartPage = state.chartPage === 'rain' ? 'snow' : 'rain';
      renderChartsModalPage();
    });

    document.getElementById('btn-clear-mode-records').addEventListener('click', () => {
      const page = state.chartPage;
      if (Object.keys(state.records[page]).length === 0) return;
      state.records[page] = {};
      window.StorageService.saveStudentRecords(state.student, state.records);
      updateRecordedIndicators();
      renderChartsModalPage();
      showToast('已清除本頁實驗數據');
    });

    // 下載本頁 .png
    document.getElementById('btn-download-png').addEventListener('click', () => {
      const page = state.chartPage;
      const dataUrl = window.ChartRenderer.generatePNG(page, state.records[page], state.student, 1000, 600);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${state.student.className}_${state.student.studentNo}號_${page === 'rain' ? '雨點觀測圖表' : '雪花觀測圖表'}.png`;
      a.click();
      showToast('💾 已下載 PNG 圖表！');
    });

    // 上載兩頁圖表及數據到 Google Sheets
    document.getElementById('btn-upload-sheets').addEventListener('click', async () => {
      const total = Object.keys(state.records.rain).length + Object.keys(state.records.snow).length;
      const statusEl = document.getElementById('upload-status-text');
      if (total === 0) {
        statusEl.textContent = '⚠️ 請先記錄至少 1 筆實驗數據再上載。';
        statusEl.className = 'upload-status error';
        return;
      }

      const btn = document.getElementById('btn-upload-sheets');
      btn.disabled = true;
      btn.textContent = '⏳ 正在產生圖表並上載...';
      statusEl.textContent = '正在將雨點與雪花圖表 PNG 上載至 Google Sheets...';
      statusEl.className = 'upload-status';

      // 產生清晰標準 1000x600 PNG（扁平向量圖壓縮率高，且 Google Sheets 支援 3 格切片共 135,000 字元）
      const rainPng = window.ChartRenderer.generatePNG('rain', state.records.rain, state.student, 1000, 600);
      const snowPng = window.ChartRenderer.generatePNG('snow', state.records.snow, state.student, 1000, 600);

      const result = await window.StorageService.uploadToGoogleSheets(
        state.student,
        state.records,
        rainPng,
        snowPng
      );

      btn.disabled = false;
      btn.textContent = '☁️ 上載兩頁圖表到 Google Sheets';
      statusEl.textContent = result.message;
      statusEl.className = `upload-status ${result.ok ? 'success' : 'error'}`;
      showToast(result.cloudSynced ? '☁️ 已成功上載至 Google Sheets！' : '💾 已儲存圖表紀錄！', 3000);
    });
  }

  // ==================== 主控制面板與視角控制 ====================
  function initMainControls() {
    document.getElementById('btn-mode-rain').addEventListener('click', () => {
      state.mode = 'rain';
      updateAllSimulationViews();
    });
    document.getElementById('btn-mode-snow').addEventListener('click', () => {
      state.mode = 'snow';
      updateAllSimulationViews();
    });

    const slider = document.getElementById('convection-slider');
    slider.addEventListener('input', () => {
      state.level = parseInt(slider.value, 10);
      updateAllSimulationViews();
    });

    document.getElementById('btn-level-minus').addEventListener('click', () => {
      if (state.level > 1) {
        state.level -= 1;
        updateAllSimulationViews();
      }
    });

    document.getElementById('btn-level-plus').addEventListener('click', () => {
      if (state.level < 10) {
        state.level += 1;
        updateAllSimulationViews();
      }
    });

    document.getElementById('btn-record-data').addEventListener('click', recordCurrentData);

    // 切換學生（返回登入畫面）
    document.getElementById('btn-student-badge').addEventListener('click', () => {
      document.getElementById('login-screen').classList.remove('hidden');
    });

    // 教師後台按鈕
    document.getElementById('btn-open-teacher').addEventListener('click', () => {
      teacherDash.open();
    });

    // 3D 快捷視角按鈕
    document.querySelectorAll('.cam-btn[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.cam-btn[data-cam]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        if (scene3D) scene3D.setCameraPreset(btn.dataset.cam);
      });
    });

    // 上升氣流顯示開關
    const updraftBtn = document.getElementById('btn-toggle-updraft');
    updraftBtn.addEventListener('click', () => {
      state.showUpdraft = !state.showUpdraft;
      updraftBtn.classList.toggle('active', state.showUpdraft);
      if (scene3D) scene3D.setShowUpdraft(state.showUpdraft);
    });

    // 通用彈窗關閉按鈕
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.close);
        if (target) target.classList.add('hidden');
      });
    });

    // 點擊遮罩外部關閉彈窗
    ['charts-modal', 'teacher-modal'].forEach((id) => {
      const overlay = document.getElementById(id);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.add('hidden');
      });
    });
  }

  // ==================== 啟動入口 ====================
  document.addEventListener('DOMContentLoaded', () => {
    teacherDash = new window.TeacherDashboard();
    initLoginScreen();
    initMainControls();
    initMicroscopeControls();
    initChartsModalControls();
  });
})();
