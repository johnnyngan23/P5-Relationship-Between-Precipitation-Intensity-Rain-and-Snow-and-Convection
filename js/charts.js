// ============================================================
// 觀測圖表渲染器（雨點圖表 / 雪花圖表，分兩頁，支援 PNG 匯出）
// 橫軸：對流強度（1–10 級）
// 縱軸：碰撞合併頻率（次/分鐘）
// 棒上：按比例展示雨點／雪花的大小與直徑（mm）
// ============================================================

(function () {
  function drawTeardrop(ctx, cx, cy, r) {
    // 水滴形狀（尖端朝上，底部渾圓，總高度約 2.35 * r）
    ctx.save();
    ctx.translate(cx, cy);
    const grad = ctx.createRadialGradient(-r * 0.28, r * 0.15, r * 0.12, 0, r * 0.15, r * 1.25);
    grad.addColorStop(0, '#bae6fd');
    grad.addColorStop(0.55, '#3b82f6');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#1e40af';
    ctx.lineWidth = Math.max(1.2, r * 0.1);

    ctx.beginPath();
    ctx.moveTo(0, -r * 1.3);
    ctx.bezierCurveTo(r * 0.95, -r * 0.25, r * 1.05, r * 0.85, 0, r * 1.0);
    ctx.bezierCurveTo(-r * 1.05, r * 0.85, -r * 0.95, -r * 0.25, 0, -r * 1.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 水珠高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.3, r * 0.2, r * 0.2, r * 0.34, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSnowflake(ctx, cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);

    // 淡藍雪花底暈（讓白底圖表上的雪花非常清晰！）
    ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.06, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = Math.max(1.4, r * 0.14);
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      ctx.moveTo(0, -r * 0.48);
      ctx.lineTo(-r * 0.28, -r * 0.72);
      ctx.moveTo(0, -r * 0.48);
      ctx.lineTo(r * 0.28, -r * 0.72);
      if (r >= 10) {
        ctx.moveTo(0, -r * 0.76);
        ctx.lineTo(-r * 0.18, -r * 0.92);
        ctx.moveTo(0, -r * 0.76);
        ctx.lineTo(r * 0.18, -r * 0.92);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#0369a1';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.5, r * 0.16), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function roundTopRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  const ChartRenderer = {
    /**
     * 在指定 Canvas 上繪製觀測圖表
     * @param {HTMLCanvasElement} canvas
     * @param {'rain'|'snow'} mode
     * @param {Object} recordsMap  keyed by level (1..10)
     * @param {{className:string, studentNo:number}} student
     */
    render(canvas, mode, recordsMap, student) {
      const ctx = canvas.getContext('2d');
      const W = canvas.width;
      const H = canvas.height;
      const isRain = mode === 'rain';
      const meta = window.SCIENCE_MODEL.MODES[mode];

      // 1. 純白潔淨背景
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);

      // 外框裝飾邊
      ctx.strokeStyle = isRain ? '#bfdbfe' : '#a5f3fc';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, W - 4, H - 4);

      // 2. 頂部標題列
      const headerGrad = ctx.createLinearGradient(0, 0, W, 0);
      if (isRain) {
        headerGrad.addColorStop(0, '#1d4ed8');
        headerGrad.addColorStop(1, '#3b82f6');
      } else {
        headerGrad.addColorStop(0, '#0e7490');
        headerGrad.addColorStop(1, '#06b6d4');
      }
      ctx.fillStyle = headerGrad;
      ctx.fillRect(0, 0, W, 74);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        isRain ? '🌧️ 雨點觀測圖表（16°C 降雨）— 對流與碰併關係' : '❄️ 雪花觀測圖表（-6°C 降雪）— 對流與碰併關係',
        24,
        36
      );

      // 學生資訊與日期
      const nowStr = new Date().toLocaleString('zh-HK', {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
      });
      const stuLabel = student ? `班別：${student.className}　學號：${student.studentNo}號　｜　紀錄時間：${nowStr}` : '';
      ctx.font = 'bold 13.5px "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillText(stuLabel, 24, 60);

      // 右上角圖例卡
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(W - 266, 12, 246, 50);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText('📊 棒高 ＝ 碰撞合併頻率 (次/分)', W - 255, 32);
      ctx.fillText(
        isRain ? '💧 棒上圖案 ＝ 雨點直徑 (mm)' : '❄️ 棒上圖案 ＝ 雪花直徑 (mm)',
        W - 255,
        52
      );

      // 3. 座標區幾何（留足上方空間放置棒頂最大雪花／雨點及直徑標註）
      const padLeft = 92;
      const padRight = 40;
      const padTop = 160;    // 預留充裕空間給 10 級棒頂的大圖示與 mm 數值！
      const padBottom = 80;
      const plotW = W - padLeft - padRight;
      const plotH = H - padTop - padBottom;
      const yMax = meta.maxFreq; // 120 次/分

      // 繪圖背景微淡底色
      ctx.fillStyle = isRain ? '#f8fbff' : '#f6feff';
      ctx.fillRect(padLeft, padTop, plotW, plotH);

      // 水平網格線與 Y 軸刻度 (0, 20, 40, 60, 80, 100, 120)
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'right';
      for (let val = 0; val <= yMax; val += 20) {
        const y = padTop + plotH - (val / yMax) * plotH;
        ctx.strokeStyle = val === 0 ? '#334155' : '#cbd5e1';
        ctx.lineWidth = val === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.fillText(`${val}`, padLeft - 12, y + 5);
      }

      // Y 軸主線
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padLeft, padTop - 10);
      ctx.lineTo(padLeft, padTop + plotH);
      ctx.stroke();

      // Y 軸標題（垂直置中）
      ctx.save();
      ctx.translate(28, padTop + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 16px "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText('空中碰撞合併頻率（次／分鐘）', 0, 0);
      ctx.restore();

      // X 軸標題
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 16px "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText('對流強度（1 – 10 級）', padLeft + plotW / 2, H - 22);

      // 4. 繪製 1–10 級長條與棒上雨點／雪花大小
      const colW = plotW / 10;
      const barW = Math.min(54, colW * 0.58);

      for (let lv = 1; lv <= 10; lv++) {
        const cx = padLeft + (lv - 0.5) * colW;
        const baseY = padTop + plotH;

        // X 軸級別標籤
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${lv} 級`, cx, baseY + 26);

        const rec = recordsMap ? recordsMap[lv] : null;
        if (!rec) {
          // 未記錄：繪製淡虛線佔位提示
          ctx.save();
          ctx.strokeStyle = '#cbd5e1';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.2;
          ctx.strokeRect(cx - barW / 2, baseY - 14, barW, 14);
          ctx.restore();
          continue;
        }

        const barH = Math.max(8, (rec.freq / yMax) * plotH);
        const barX = cx - barW / 2;
        const barY = baseY - barH;

        // 棒體漸層
        const barGrad = ctx.createLinearGradient(0, barY, 0, baseY);
        if (isRain) {
          barGrad.addColorStop(0, '#2563eb');
          barGrad.addColorStop(1, '#93c5fd');
        } else {
          barGrad.addColorStop(0, '#0891b2');
          barGrad.addColorStop(1, '#a5f3fc');
        }
        ctx.fillStyle = barGrad;
        roundTopRect(ctx, barX, barY, barW, barH, 8);
        ctx.fill();

        // 棒內／棒頂碰撞合併頻率數字
        ctx.save();
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        if (barH >= 28) {
          ctx.fillStyle = '#ffffff';
          ctx.fillText(`${rec.freq}`, cx, barY + 18);
        } else {
          ctx.fillStyle = isRain ? '#1e40af' : '#0e7490';
          ctx.fillText(`${rec.freq}`, cx, barY - 3);
        }
        ctx.restore();

        // 棒上展示按比例縮放的雨點／雪花圖案！
        // 讓直徑大小對比鮮明：最小約 r=6px，最大約 r=24px
        const maxRefDia = isRain ? 5.2 : 9.8;
        const minRefDia = isRain ? 0.6 : 1.2;
        const normDia = Math.max(0, Math.min(1, (rec.diameter - minRefDia) / (maxRefDia - minRefDia)));
        const iconR = 6 + normDia * 18; // 6px .. 24px

        const iconCenterY = barY - (barH < 28 ? 16 : 6) - iconR * (isRain ? 1.05 : 1.12);
        if (isRain) {
          drawTeardrop(ctx, cx, iconCenterY, iconR);
        } else {
          drawSnowflake(ctx, cx, iconCenterY, iconR);
        }

        // 圖案上方標註直徑 (mm)
        ctx.save();
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = isRain ? '#1e3a8a' : '#155e75';
        const diaLabelY = iconCenterY - iconR * (isRain ? 1.45 : 1.22) - 5;
        ctx.fillText(`${Number(rec.diameter).toFixed(1)}mm`, cx, Math.max(92, diaLabelY));
        ctx.restore();
      }
    },

    /**
     * 產生 PNG Data URL（用於下載或上載至 Google Sheets）
     */
    generatePNG(mode, recordsMap, student, width = 1000, height = 600) {
      const offscreen = document.createElement('canvas');
      offscreen.width = width;
      offscreen.height = height;
      this.render(offscreen, mode, recordsMap, student);
      return offscreen.toDataURL('image/png');
    }
  };

  window.ChartRenderer = ChartRenderer;
})();
