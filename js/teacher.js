// ============================================================
// 教師後台系統（密碼：kcobaps1）
// 檢視所有同學 PNG 圖表、依班別篩選、全螢幕放大及畫筆解說
// ============================================================

(function () {
  class TeacherDashboard {
    constructor() {
      this.unlocked = false;
      this.submissions = [];
      this.filteredSubmissions = [];
      this.filterClass = 'ALL';
      this.filterChart = 'ALL';

      // Lightbox 狀態
      this.lbIndex = 0;
      this.lbChartType = 'rain'; // 'rain' | 'snow'
      this.lbZoom = 1.0;
      this.penEnabled = false;
      this.isDrawing = false;

      this.cacheDOM();
      this.bindEvents();
    }

    cacheDOM() {
      this.modal = document.getElementById('teacher-modal');
      this.authView = document.getElementById('teacher-auth-view');
      this.dashView = document.getElementById('teacher-dashboard-view');
      this.passInput = document.getElementById('teacher-password-input');
      this.btnUnlock = document.getElementById('btn-teacher-unlock');
      this.authError = document.getElementById('teacher-auth-error');

      this.gallery = document.getElementById('teacher-gallery');
      this.countInfo = document.getElementById('teacher-count-info');
      this.sourceBadge = document.getElementById('teacher-source-badge');
      this.btnRefresh = document.getElementById('btn-teacher-refresh');
      this.btnToggleGas = document.getElementById('btn-toggle-gas-config');
      this.gasDrawer = document.getElementById('gas-config-drawer');
      this.gasInput = document.getElementById('gas-url-input');
      this.btnSaveGas = document.getElementById('btn-save-gas-url');

      // Lightbox
      this.lbModal = document.getElementById('lightbox-modal');
      this.lbBadge = document.getElementById('lb-student-badge');
      this.lbTitle = document.getElementById('lb-chart-title');
      this.lbTime = document.getElementById('lb-timestamp');
      this.lbImg = document.getElementById('lb-image');
      this.lbContainer = document.getElementById('lb-canvas-container');
      this.lbDrawCanvas = document.getElementById('lb-draw-canvas');
      this.lbDrawCtx = this.lbDrawCanvas.getContext('2d');
      this.lbDataStrip = document.getElementById('lb-data-strip');

      this.lbSwitchRain = document.getElementById('lb-switch-rain');
      this.lbSwitchSnow = document.getElementById('lb-switch-snow');
      this.lbZoomLabel = document.getElementById('lb-zoom-label');
      this.lbPenToggle = document.getElementById('lb-pen-toggle');
    }

    bindEvents() {
      // 密碼驗證
      this.btnUnlock.addEventListener('click', () => this.tryUnlock());
      this.passInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.tryUnlock();
      });

      // 篩選按鈕
      document.querySelectorAll('[data-filter-class]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('[data-filter-class]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.filterClass = btn.dataset.filterClass;
          this.renderGallery();
        });
      });

      document.querySelectorAll('[data-filter-chart]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('[data-filter-chart]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.filterChart = btn.dataset.filterChart;
          this.renderGallery();
        });
      });

      // 重新整理與 GAS 設定
      this.btnRefresh.addEventListener('click', () => this.loadData());
      this.btnToggleGas.addEventListener('click', () => {
        this.gasInput.value = window.StorageService.getGasUrl();
        this.gasDrawer.classList.toggle('hidden');
      });
      this.btnSaveGas.addEventListener('click', () => {
        window.StorageService.setGasUrl(this.gasInput.value);
        this.gasDrawer.classList.add('hidden');
        this.loadData();
      });

      // Lightbox 控制項
      document.getElementById('lb-close').addEventListener('click', () => this.closeLightbox());
      document.getElementById('lb-prev').addEventListener('click', () => this.stepLightbox(-1));
      document.getElementById('lb-next').addEventListener('click', () => this.stepLightbox(1));

      this.lbSwitchRain.addEventListener('click', () => {
        this.lbChartType = 'rain';
        this.renderLightboxItem();
      });
      this.lbSwitchSnow.addEventListener('click', () => {
        this.lbChartType = 'snow';
        this.renderLightboxItem();
      });

      document.getElementById('lb-zoom-in').addEventListener('click', () => this.setZoom(this.lbZoom + 0.25));
      document.getElementById('lb-zoom-out').addEventListener('click', () => this.setZoom(this.lbZoom - 0.25));
      document.getElementById('lb-zoom-reset').addEventListener('click', () => this.setZoom(1.0));

      this.lbPenToggle.addEventListener('click', () => {
        this.penEnabled = !this.penEnabled;
        this.lbPenToggle.classList.toggle('pen-active', this.penEnabled);
        this.lbDrawCanvas.classList.toggle('drawing', this.penEnabled);
      });

      document.getElementById('lb-pen-clear').addEventListener('click', () => this.clearAnnotations());

      document.getElementById('lb-download').addEventListener('click', () => {
        const sub = this.filteredSubmissions[this.lbIndex];
        if (!sub) return;
        const src = this.lbChartType === 'rain' ? sub.rainChartPng : sub.snowChartPng;
        if (!src) return;
        const a = document.createElement('a');
        a.href = src;
        a.download = `${sub.className}_${sub.studentNo}號_${this.lbChartType === 'rain' ? '雨點圖表' : '雪花圖表'}.png`;
        a.click();
      });

      // 鍵盤左右切換與 ESC 關閉燈箱
      window.addEventListener('keydown', (e) => {
        if (this.lbModal.classList.contains('hidden')) return;
        if (e.key === 'Escape') this.closeLightbox();
        if (e.key === 'ArrowLeft') this.stepLightbox(-1);
        if (e.key === 'ArrowRight') this.stepLightbox(1);
      });

      // 標註畫筆（支援滑鼠、手指、Apple Pencil）
      this.bindAnnotationCanvas();
    }

    bindAnnotationCanvas() {
      const cvs = this.lbDrawCanvas;
      const ctx = this.lbDrawCtx;

      const getPos = (e) => {
        const rect = cvs.getBoundingClientRect();
        return {
          x: ((e.clientX - rect.left) / rect.width) * cvs.width,
          y: ((e.clientY - rect.top) / rect.height) * cvs.height
        };
      };

      cvs.addEventListener('pointerdown', (e) => {
        if (!this.penEnabled) return;
        cvs.setPointerCapture(e.pointerId);
        this.isDrawing = true;
        const p = getPos(e);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
      });

      cvs.addEventListener('pointermove', (e) => {
        if (!this.isDrawing || !this.penEnabled) return;
        const p = getPos(e);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      });

      const stopDraw = () => { this.isDrawing = false; };
      cvs.addEventListener('pointerup', stopDraw);
      cvs.addEventListener('pointercancel', stopDraw);
    }

    clearAnnotations() {
      this.lbDrawCtx.clearRect(0, 0, this.lbDrawCanvas.width, this.lbDrawCanvas.height);
    }

    open() {
      this.modal.classList.remove('hidden');
      if (this.unlocked) {
        this.authView.classList.add('hidden');
        this.dashView.classList.remove('hidden');
        this.loadData();
      } else {
        this.authView.classList.remove('hidden');
        this.dashView.classList.add('hidden');
        this.authError.classList.add('hidden');
        this.passInput.value = '';
        setTimeout(() => this.passInput.focus(), 60);
      }
    }

    tryUnlock() {
      const val = (this.passInput.value || '').trim();
      if (val === window.APP_CONFIG.TEACHER_PASSWORD) {
        this.unlocked = true;
        this.authError.classList.add('hidden');
        this.authView.classList.add('hidden');
        this.dashView.classList.remove('hidden');
        this.loadData();
      } else {
        this.authError.classList.remove('hidden');
        this.passInput.select();
      }
    }

    async loadData() {
      this.countInfo.textContent = '正在載入同學作品...';
      this.gallery.innerHTML = '<div class="gallery-empty">⏳ 正在讀取上載的 PNG 圖表...</div>';

      const res = await window.StorageService.fetchAllSubmissionsForTeacher(window.APP_CONFIG.TEACHER_PASSWORD);
      // 依班別 (5K 先、5C 後) 及學號由小到大排序
      this.submissions = (res.items || []).sort((a, b) => {
        if (a.className !== b.className) return a.className === '5K' ? -1 : 1;
        return Number(a.studentNo) - Number(b.studentNo);
      });

      this.sourceBadge.textContent = res.source === 'cloud' ? '☁️ Google Sheets 雲端同步' : '💾 本機儲存模式';
      this.sourceBadge.classList.toggle('cloud', res.source === 'cloud');
      this.countInfo.textContent = `${res.message}（共 ${this.submissions.length} 位同學）`;

      this.renderGallery();
    }

    renderGallery() {
      this.filteredSubmissions = this.submissions.filter((item) => {
        if (this.filterClass !== 'ALL' && item.className !== this.filterClass) return false;
        return true;
      });

      if (this.filteredSubmissions.length === 0) {
        this.gallery.innerHTML = `
          <div class="gallery-empty">
            📭 目前尚未有符合篩選條件的同學上載圖表。<br/>
            <span style="font-size:13px;font-weight:500;color:#64748b;">
              學生記錄實驗數據後，點擊「觀測圖表與紀錄 → 上載兩頁圖表到 Google Sheets」，作品便會立即出現在這裡！
            </span>
          </div>`;
        return;
      }

      this.gallery.innerHTML = '';
      this.filteredSubmissions.forEach((sub, idx) => {
        const card = document.createElement('div');
        card.className = 'student-submission-card';

        const clsClass = sub.className === '5C' ? 'cls-5c' : '';
        const showRain = this.filterChart === 'ALL' || this.filterChart === 'rain';
        const showSnow = this.filterChart === 'ALL' || this.filterChart === 'snow';
        const singleCol = !(showRain && showSnow);

        card.innerHTML = `
          <div class="sub-card-header">
            <div class="sub-student-tag">
              <span class="sub-class-pill ${clsClass}">${sub.className}</span>
              <span>${sub.studentNo} 號</span>
            </div>
            <span class="sub-time">${sub.timestamp || ''}</span>
          </div>
          <div class="sub-thumbs ${singleCol ? 'single-col' : ''}"></div>
        `;

        const thumbsWrap = card.querySelector('.sub-thumbs');

        if (showRain) {
          thumbsWrap.appendChild(this.createThumbButton(sub, idx, 'rain'));
        }
        if (showSnow) {
          thumbsWrap.appendChild(this.createThumbButton(sub, idx, 'snow'));
        }

        this.gallery.appendChild(card);
      });
    }

    createThumbButton(sub, idx, type) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'thumb-btn';
      const png = type === 'rain' ? sub.rainChartPng : sub.snowChartPng;
      const count = type === 'rain' ? (sub.rainCount ?? Object.keys(sub.rainRecords || {}).length) : (sub.snowCount ?? Object.keys(sub.snowRecords || {}).length);
      const label = type === 'rain' ? `🌧️ 雨點 (${count}筆)` : `❄️ 雪花 (${count}筆)`;

      if (png) {
        btn.innerHTML = `
          <img src="${png}" alt="${sub.className} ${sub.studentNo}號 ${label}" loading="lazy" />
          <div class="thumb-label">
            <span>${label}</span>
            <span>🔍 放大</span>
          </div>
        `;
        btn.addEventListener('click', () => this.openLightbox(idx, type));
      } else {
        btn.innerHTML = `
          <div class="thumb-missing">未有圖片</div>
          <div class="thumb-label"><span>${label}</span></div>
        `;
        btn.disabled = true;
      }
      return btn;
    }

    openLightbox(index, chartType) {
      this.lbIndex = index;
      this.lbChartType = chartType;
      this.lbZoom = 1.0;
      this.penEnabled = false;
      this.lbPenToggle.classList.remove('pen-active');
      this.lbDrawCanvas.classList.remove('drawing');
      this.lbModal.classList.remove('hidden');
      this.renderLightboxItem();
    }

    closeLightbox() {
      this.lbModal.classList.add('hidden');
    }

    stepLightbox(delta) {
      if (this.filteredSubmissions.length === 0) return;
      this.lbIndex = (this.lbIndex + delta + this.filteredSubmissions.length) % this.filteredSubmissions.length;
      this.renderLightboxItem();
    }

    setZoom(val) {
      this.lbZoom = Math.max(0.6, Math.min(2.4, Number(val.toFixed(2))));
      this.lbZoomLabel.textContent = `${Math.round(this.lbZoom * 100)}%`;
      this.lbContainer.style.transform = `scale(${this.lbZoom})`;
    }

    renderLightboxItem() {
      const sub = this.filteredSubmissions[this.lbIndex];
      if (!sub) return;

      this.lbBadge.textContent = `${sub.className} · ${sub.studentNo}號`;
      this.lbTitle.textContent = this.lbChartType === 'rain'
        ? '🌧️ 雨點觀測圖表（16°C 降雨）'
        : '❄️ 雪花觀測圖表（-6°C 降雪）';
      this.lbTime.textContent = sub.timestamp || '';

      this.lbSwitchRain.classList.toggle('active', this.lbChartType === 'rain');
      this.lbSwitchSnow.classList.toggle('active', this.lbChartType === 'snow');

      const png = this.lbChartType === 'rain' ? sub.rainChartPng : sub.snowChartPng;
      this.lbImg.src = png || '';
      this.lbDrawCanvas.width = 1000;
      this.lbDrawCanvas.height = 600;
      this.clearAnnotations();
      this.setZoom(1.0);

      // 底部數據摘要條
      const recs = (this.lbChartType === 'rain' ? sub.rainRecords : sub.snowRecords) || {};
      const keys = Object.keys(recs).map(Number).sort((a, b) => a - b);
      if (keys.length === 0) {
        this.lbDataStrip.innerHTML = '<span class="strip-chip">本模式尚未有數值紀錄</span>';
      } else {
        this.lbDataStrip.innerHTML = `<strong>原始數據：</strong>` + keys.map((lv) => {
          const r = recs[lv];
          return `<span class="strip-chip">${lv}級：${r.freq}次/分 · ${Number(r.diameter).toFixed(1)}mm</span>`;
        }).join('');
      }
    }
  }

  window.TeacherDashboard = TeacherDashboard;
})();
