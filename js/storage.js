// ============================================================
// 資料儲存與 Google Sheets 雲端上載／讀取模組
// ============================================================

(function () {
  const CFG = window.APP_CONFIG;

  const StorageService = {
    getGasUrl() {
      const saved = localStorage.getItem(CFG.STORAGE_KEYS.GAS_URL);
      return (saved && saved.trim()) || (CFG.DEFAULT_GAS_WEB_APP_URL || '').trim();
    },

    setGasUrl(url) {
      const clean = (url || '').trim();
      if (clean) {
        localStorage.setItem(CFG.STORAGE_KEYS.GAS_URL, clean);
      } else {
        localStorage.removeItem(CFG.STORAGE_KEYS.GAS_URL);
      }
    },

    // ---------- 學生登入狀態 ----------
    getSession() {
      try {
        const raw = localStorage.getItem(CFG.STORAGE_KEYS.SESSION);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },

    saveSession(className, studentNo) {
      const session = { className, studentNo: Number(studentNo) };
      localStorage.setItem(CFG.STORAGE_KEYS.SESSION, JSON.stringify(session));
      return session;
    },

    // ---------- 學生實驗數據紀錄（按班別學號分開保存） ----------
    _studentKey(student) {
      return `${student.className}_${student.studentNo}`;
    },

    loadStudentRecords(student) {
      try {
        const all = JSON.parse(localStorage.getItem(CFG.STORAGE_KEYS.RECORDS) || '{}');
        const key = this._studentKey(student);
        const rec = all[key];
        if (rec && rec.rain && rec.snow) return rec;
      } catch { /* ignore */ }
      return { rain: {}, snow: {} };
    },

    saveStudentRecords(student, records) {
      try {
        const all = JSON.parse(localStorage.getItem(CFG.STORAGE_KEYS.RECORDS) || '{}');
        all[this._studentKey(student)] = records;
        localStorage.setItem(CFG.STORAGE_KEYS.RECORDS, JSON.stringify(all));
      } catch (e) {
        console.warn('無法寫入本機實驗紀錄', e);
      }
    },

    // ---------- 本機上載作品集（離線備份與即時預覽） ----------
    loadLocalSubmissions() {
      try {
        const arr = JSON.parse(localStorage.getItem(CFG.STORAGE_KEYS.SUBMISSIONS) || '[]');
        return Array.isArray(arr) ? arr : [];
      } catch {
        return [];
      }
    },

    saveLocalSubmission(submission) {
      const list = this.loadLocalSubmissions();
      // 若同一班別與學號已存在，更新其最新紀錄
      const idx = list.findIndex(
        (item) => item.className === submission.className && Number(item.studentNo) === Number(submission.studentNo)
      );
      if (idx >= 0) {
        list[idx] = submission;
      } else {
        list.unshift(submission);
      }

      // 嘗試寫入 localStorage；若空間不足則自動保留最新的若干筆
      while (list.length > 0) {
        try {
          localStorage.setItem(CFG.STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
          return;
        } catch {
          list.pop();
        }
      }
    },

    // ---------- 上載至 Google Sheets（含兩頁 PNG 圖表與原始數據） ----------
    async uploadToGoogleSheets(student, records, rainPng, snowPng) {
      const submission = {
        id: `${student.className}_${student.studentNo}_${Date.now()}`,
        className: student.className,
        studentNo: Number(student.studentNo),
        timestamp: new Date().toLocaleString('zh-HK'),
        rainCount: Object.keys(records.rain || {}).length,
        snowCount: Object.keys(records.snow || {}).length,
        rainRecords: records.rain || {},
        snowRecords: records.snow || {},
        rainChartPng: rainPng,
        snowChartPng: snowPng
      };

      // 先保存到本機（教師於同一裝置可即時查看）
      this.saveLocalSubmission(submission);

      const gasUrl = this.getGasUrl();
      if (!gasUrl) {
        return {
          ok: true,
          cloudSynced: false,
          message: '已儲存至本機！如需同步至 Google Sheets 雲端，請老師於「教師後台 → Google Sheets 連線設定」貼上 Apps Script 網址。'
        };
      }

      try {
        // 使用 text/plain 以符合 Google Apps Script 跨網域簡單請求（免 CORS preflight）
        const resp = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'upload',
            sheetId: CFG.GOOGLE_SHEET_ID,
            sheetName: CFG.TARGET_SHEET_NAME,
            ...submission
          })
        });

        const text = await resp.text();
        let json = {};
        try { json = JSON.parse(text); } catch { /* GAS redirect text */ }

        if (!resp.ok || json.ok === false) {
          throw new Error(json.error || `HTTP ${resp.status}`);
        }

        return {
          ok: true,
          cloudSynced: true,
          message: `✅ 已成功上載至 Google Sheets（工作表：${json.sheetName || CFG.TARGET_SHEET_NAME}）！`
        };
      } catch (err) {
        console.error('Google Sheets 上載錯誤:', err);
        return {
          ok: false,
          cloudSynced: false,
          message: `⚠️ 已先保存於本機，但上載 Google Sheets 失敗：${err.message}`
        };
      }
    },

    // ---------- 教師後台讀取所有同學 PNG ----------
    async fetchAllSubmissionsForTeacher(password) {
      const localList = this.loadLocalSubmissions();
      const gasUrl = this.getGasUrl();

      if (!gasUrl) {
        return {
          source: 'local',
          items: localList,
          message: '目前顯示本機裝置紀錄（尚未設定 Google Apps Script 雲端網址）'
        };
      }

      try {
        const url = `${gasUrl}?action=list&sheetName=${encodeURIComponent(CFG.TARGET_SHEET_NAME)}&password=${encodeURIComponent(password)}`;
        const resp = await fetch(url, { method: 'GET' });
        const json = await resp.json();

        if (!json.ok) {
          throw new Error(json.error || '讀取雲端資料失敗');
        }

        const cloudItems = Array.isArray(json.items) ? json.items : [];
        return {
          source: 'cloud',
          items: cloudItems,
          message: `已從 Google Sheets「${json.sheetName || CFG.TARGET_SHEET_NAME}」同步最新資料`
        };
      } catch (err) {
        console.error('讀取 Google Sheets 失敗:', err);
        return {
          source: 'local',
          items: localList,
          message: `雲端讀取失敗（${err.message}），暫時顯示本機紀錄`
        };
      }
    }
  };

  window.StorageService = StorageService;
})();
