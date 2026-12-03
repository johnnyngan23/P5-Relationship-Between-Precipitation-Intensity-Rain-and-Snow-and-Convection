// ============================================================
// 微觀粒子放大鏡（2D Canvas：雨雪循環碰併 & 測量尺）
// ============================================================

(function () {
  function drawSnowflakeIcon(ctx, x, y, radius, color, lineWidth) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -radius);
      // 側枝 1
      ctx.moveTo(0, -radius * 0.48);
      ctx.lineTo(-radius * 0.24, -radius * 0.72);
      ctx.moveTo(0, -radius * 0.48);
      ctx.lineTo(radius * 0.24, -radius * 0.72);
      // 側枝 2
      if (radius >= 8) {
        ctx.moveTo(0, -radius * 0.74);
        ctx.lineTo(-radius * 0.16, -radius * 0.90);
        ctx.moveTo(0, -radius * 0.74);
        ctx.lineTo(radius * 0.16, -radius * 0.90);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.2, radius * 0.14), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawRaindropIcon(ctx, x, y, radius) {
    ctx.save();
    ctx.translate(x, y);
    const grad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.3, radius * 0.1, 0, 0, radius);
    grad.addColorStop(0, '#bae6fd');
    grad.addColorStop(0.55, '#3b82f6');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    // 高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.ellipse(-radius * 0.32, -radius * 0.32, radius * 0.24, radius * 0.15, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  class MicroscopeView {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.mode = 'rain';     // 'rain' | 'snow'
      this.level = 5;         // 1..10
      this.viewMode = 'cycle'; // 'cycle' | 'ruler'
      this.isExpanded = false;
      this.time = 0;

      // Retina scaling
      this.logicalW = 336;
      this.logicalH = 224;
      this.setupHiDPI();

      // Cycle simulation state
      this.particles = [];
      this.flashes = [];
      this.updraftStreams = [];
      this.sampleJitter = 0;
      this.sampleAngle = 0;

      this.initUpdraftStreams();
      this.resetParticles();
      this.loop();
    }

    setupHiDPI() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = this.logicalW * dpr;
      this.canvas.height = this.logicalH * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    setExpanded(expanded) {
      this.isExpanded = expanded;
    }

    setState(mode, level) {
      const modeChanged = this.mode !== mode;
      this.mode = mode;
      this.level = level;
      this.sampleJitter = 0;
      if (modeChanged) {
        this.resetParticles();
      }
    }

    setViewMode(viewMode) {
      this.viewMode = viewMode;
      this.sampleJitter = 0;
    }

    resampleSpecimen() {
      // 在測量尺模式下重新抽樣，呈現自然微細起伏 (±0.1 mm)
      const offsets = [-0.1, -0.05, 0, 0.05, 0.1];
      this.sampleJitter = offsets[Math.floor(Math.random() * offsets.length)];
      this.sampleAngle = Math.random() * Math.PI * 2;
    }

    initUpdraftStreams() {
      this.updraftStreams = [];
      for (let i = 0; i < 10; i++) {
        this.updraftStreams.push({
          x: 24 + i * 32 + (Math.random() - 0.5) * 10,
          y: Math.random() * this.logicalH,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    resetParticles() {
      this.particles = [];
      this.flashes = [];
      const initialCount = 7;
      for (let i = 0; i < initialCount; i++) {
        this.particles.push(this.spawnParticle(true, i, initialCount));
      }
    }

    spawnParticle(randomY, idx = 0, total = 1) {
      const w = this.logicalW;
      // 均勻分散水平位置，避免生成時就堆疊在一起
      const x = randomY
        ? 34 + ((idx + 0.5) / total) * (w - 68) + (Math.random() - 0.5) * 18
        : 32 + Math.random() * (w - 64);
      return {
        x,
        y: randomY ? (46 + Math.random() * 112) : (168 + Math.random() * 20),
        vx: (Math.random() - 0.5) * 0.45,
        vy: -(0.22 + Math.random() * 0.28),
        mass: 1,
        radius: 4.5,
        falling: false,
        spin: Math.random() * Math.PI * 2,
        merges: 0,
        mergeCooldown: 20,
        glowTimer: 0
      };
    }

    loop() {
      requestAnimationFrame(() => this.loop());
      if (!this.isExpanded) return;

      this.time += 0.016;
      if (this.viewMode === 'cycle') {
        this.updateAndDrawCycle();
      } else {
        this.drawRulerView();
      }
    }

    // ==================== 模式 1：雨雪循環碰併（慢動作清晰觀察版） ====================
    updateAndDrawCycle() {
      const ctx = this.ctx;
      const w = this.logicalW;
      const h = this.logicalH;
      const tNorm = (this.level - 1) / 9;
      const data = window.SCIENCE_MODEL.getData(this.mode, this.level);

      // 背景：雲層內部深淺漸層
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      if (this.mode === 'rain') {
        bgGrad.addColorStop(0, '#1e3a5f');
        bgGrad.addColorStop(0.75, '#2b4c73');
        bgGrad.addColorStop(1, '#3b6ea5');
      } else {
        bgGrad.addColorStop(0, '#0f2942');
        bgGrad.addColorStop(0.75, '#1e4266');
        bgGrad.addColorStop(1, '#33658a');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // 雲底虛線界線（超過即降落至地面）
      const cloudBaseY = h - 38;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, cloudBaseY);
      ctx.lineTo(w, cloudBaseY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('雲底界線（重力 > 上升氣流時降落）', 8, cloudBaseY + 13);
      ctx.restore();

      // 繪製平緩清晰的上升對流氣流線與箭頭
      const streamSpeed = 0.28 + 0.78 * tNorm;
      const activeStreamCount = Math.round(3 + 5 * tNorm);
      ctx.save();
      for (let i = 0; i < activeStreamCount; i++) {
        const s = this.updraftStreams[i];
        s.y -= streamSpeed;
        if (s.y < -20) s.y = h + 15;

        const alpha = 0.14 + 0.30 * tNorm;
        ctx.strokeStyle = this.mode === 'rain'
          ? `rgba(251, 191, 36, ${alpha})`
          : `rgba(125, 211, 252, ${alpha})`;
        ctx.lineWidth = 1.4 + 0.9 * tNorm;
        const sx = s.x + Math.sin(this.time * 1.4 + s.phase) * 4;

        ctx.beginPath();
        ctx.moveTo(sx, s.y + 18);
        ctx.lineTo(sx, s.y - 10);
        ctx.stroke();

        // 向上箭頭
        ctx.beginPath();
        ctx.moveTo(sx - 4, s.y - 5);
        ctx.lineTo(sx, s.y - 11);
        ctx.lineTo(sx + 4, s.y - 5);
        ctx.stroke();
      }
      ctx.restore();

      // 減少粒子數量（5–10 粒），方便學生逐一追蹤碰撞與合併過程
      const targetCount = Math.round(5 + 5 * tNorm);
      while (this.particles.length < targetCount) {
        this.particles.push(this.spawnParticle(false));
      }
      if (this.particles.length > targetCount + 2) {
        this.particles.length = targetCount;
      }

      // 能夠託舉的最大質量（對流愈強，託舉愈久，合併次數愈多、直徑愈大）
      const maxLiftMass = 1.9 + 5.6 * tNorm;
      const maxVisualR = this.mode === 'rain' ? (6.0 + 7.5 * tNorm) : (7.0 + 9.2 * tNorm);

      // 更新粒子位置（減慢速度以便清晰觀察）
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (p.mergeCooldown > 0) p.mergeCooldown -= 1;
        if (p.glowTimer > 0) p.glowTimer = Math.max(0, p.glowTimer - 0.025);

        const updraftForce = 0.015 + 0.042 * tNorm;
        const gravityForce = 0.0085 * Math.pow(p.mass, 0.82);

        if (p.mass >= maxLiftMass) {
          p.falling = true;
        }

        if (p.falling) {
          p.vy = Math.min(1.65, p.vy + 0.032);
          p.vx *= 0.96;
        } else {
          // 緩慢雲中對流循環
          p.vy += gravityForce - updraftForce;
          p.vx += Math.sin(this.time * 1.4 + i * 1.7) * (0.012 + 0.022 * tNorm);

          // 鄰近粒子微幅互相靠攏，讓少量粒子依然能清晰示範「一粒與另一粒結合」
          for (let j = 0; j < this.particles.length; j++) {
            if (i === j) continue;
            const other = this.particles[j];
            if (other.falling) continue;
            const dx = other.x - p.x;
            const dy = other.y - p.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 36 && distSq < 2600) {
              const dist = Math.sqrt(distSq);
              const pull = (0.004 + 0.009 * tNorm);
              p.vx += (dx / dist) * pull;
              p.vy += (dy / dist) * pull;
            }
          }

          // 雲頂回流與雲底託舉
          if (p.y < 40) {
            p.vy += 0.045;
          }
          if (p.y > cloudBaseY - 14 && !p.falling) {
            p.vy -= 0.045 + 0.035 * tNorm;
          }

          // 嚴格限制速度，保持慢動作清晰可視
          const maxSpd = 0.45 + 0.65 * tNorm;
          p.vx = Math.max(-maxSpd, Math.min(maxSpd, p.vx));
          p.vy = Math.max(-maxSpd, Math.min(maxSpd, p.vy));
        }

        p.x += p.vx;
        p.y += p.vy;
        p.spin += 0.012 + 0.016 * tNorm;

        // 左右邊界柔和反彈
        if (p.x < 18) { p.x = 18; p.vx = Math.abs(p.vx) * 0.8; }
        if (p.x > w - 18) { p.x = w - 18; p.vx = -Math.abs(p.vx) * 0.8; }

        // 落出底部後補充一粒新小粒子
        if (p.y > h + 20) {
          this.particles[i] = this.spawnParticle(false);
        }
      }

      // 碰撞合併檢測（含短暫冷卻，讓每次結合都清楚可辨）
      for (let i = 0; i < this.particles.length; i++) {
        const a = this.particles[i];
        if (a.falling || a.mergeCooldown > 0) continue;
        for (let j = i + 1; j < this.particles.length; j++) {
          const b = this.particles[j];
          if (b.falling || b.mergeCooldown > 0) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const minDist = a.radius + b.radius + 1.5;
          if (dx * dx + dy * dy < minDist * minDist) {
            // 合併進較大粒子
            const big = a.mass >= b.mass ? a : b;
            const smallIdx = a.mass >= b.mass ? j : i;
            big.mass = Math.min(maxLiftMass + 1.0, big.mass + 0.9 + 0.3 * tNorm);
            big.merges += 1;
            big.mergeCooldown = 26;
            big.glowTimer = 1.0;
            big.radius = Math.min(maxVisualR, 4.5 + Math.sqrt(big.mass) * (this.mode === 'rain' ? 2.8 : 3.4));
            // 結合後稍微放慢，方便肉眼看清楚變大的一瞬間
            big.vx *= 0.5;
            big.vy *= 0.5;

            this.flashes.push({
              x: (a.x + b.x) / 2,
              y: (a.y + b.y) / 2,
              r: big.radius + 2,
              alpha: 1.0,
              label: `合併 ×${big.merges + 1}`
            });

            // 被合併的小粒子於下方雲底重新緩慢升起
            this.particles[smallIdx] = this.spawnParticle(false);
            break;
          }
        }
      }

      // 繪製所有粒子（合併過或剛合併的粒子加亮外圈與次數標記）
      for (const p of this.particles) {
        if (p.glowTimer > 0 || p.merges > 0) {
          ctx.save();
          const haloAlpha = p.glowTimer > 0 ? (0.35 + 0.55 * p.glowTimer) : 0.32;
          ctx.strokeStyle = p.falling
            ? `rgba(248, 113, 113, ${haloAlpha + 0.25})`
            : `rgba(253, 224, 71, ${haloAlpha})`;
          ctx.lineWidth = p.glowTimer > 0 ? 2.4 : 1.3;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius + 3.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (this.mode === 'rain') {
          drawRaindropIcon(ctx, p.x, p.y, p.radius);
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.spin);
          drawSnowflakeIcon(ctx, 0, 0, p.radius, '#e0f2fe', Math.max(1.3, p.radius * 0.16));
          ctx.restore();
        }

        // 顯示已結合倍數標記（如 ×2、×3），方便學生追蹤單一顆粒成長
        if (p.merges > 0) {
          ctx.save();
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillStyle = p.falling ? '#fca5a5' : '#fef08a';
          ctx.fillText(`×${p.merges + 1}`, p.x + p.radius + 4, p.y + 3);
          ctx.restore();
        }
      }

      // 繪製慢速清晰的碰撞合併光環與「合併」浮動提示
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const f = this.flashes[i];
        f.r += 0.45;
        f.y -= 0.35;
        f.alpha -= 0.022;
        if (f.alpha <= 0) {
          this.flashes.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.strokeStyle = this.mode === 'rain'
          ? `rgba(253, 224, 71, ${f.alpha})`
          : `rgba(165, 243, 252, ${f.alpha})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = 'bold 10.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(254, 240, 138, ${f.alpha})`;
        ctx.fillText(f.label, f.x, f.y - f.r - 3);
        ctx.restore();
      }

      // 頂部狀態標籤
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
      ctx.fillRect(0, 0, w, 26);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11.5px sans-serif';
      const titleText = this.mode === 'rain'
        ? `☁️ 16°C 水滴對流碰併（對流 ${this.level} 級）`
        : `☁️ -6°C 冰晶對流聚結（對流 ${this.level} 級）`;
      ctx.fillText(titleText, 9, 17);

      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'right';
      ctx.fillText(`${data.freq} 次/分`, w - 9, 17);
      ctx.restore();
    }

    // ==================== 模式 2：精密測量尺 ====================
    drawRulerView() {
      const ctx = this.ctx;
      const w = this.logicalW;
      const h = this.logicalH;
      const data = window.SCIENCE_MODEL.getData(this.mode, this.level);
      const baseLv1 = window.SCIENCE_MODEL.getData(this.mode, 1);

      const measuredDiameter = Math.max(0.4, +(data.diameter + this.sampleJitter).toFixed(1));
      // 使用寬裕的毫米刻度尺（降雨 0-10mm、降雪 0-12mm），確保最大顆粒完整呈現不碰頂
      const maxScaleMm = this.mode === 'rain' ? 10 : 12;

      // 顯微鏡淡色量測背景
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#f8fafc');
      bg.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 微細背景方格
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 16) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 16) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // 頂部量測標題列
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        this.mode === 'rain' ? `📏 雨點直徑測量尺（16°C · ${this.level}級）` : `📏 雪花直徑測量尺（-6°C · ${this.level}級）`,
        10,
        17
      );

      // 計算比例尺：marginLeft 到 marginRight 對應 0 mm .. maxScaleMm
      const marginLeft = 24;
      const marginRight = 40;
      const usableW = w - marginLeft - marginRight;
      const pxPerMm = usableW / maxScaleMm;
      const rulerTopY = h - 42;

      // 繪製下方金屬質感刻度尺
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(marginLeft - 10, rulerTopY, usableW + 38, 34);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(marginLeft - 10, rulerTopY, usableW + 38, 34);

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#334155';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';

      const totalHalfSteps = maxScaleMm * 2;
      for (let s = 0; s <= totalHalfSteps; s++) {
        const mm = s * 0.5;
        const x = marginLeft + mm * pxPerMm;
        const isMajor = s % 2 === 0;
        const tickH = isMajor ? 13 : 7;

        ctx.lineWidth = isMajor ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(x, rulerTopY);
        ctx.lineTo(x, rulerTopY + tickH);
        ctx.stroke();

        if (isMajor) {
          ctx.fillText(`${mm}`, x, rulerTopY + 26);
        }
      }
      ctx.textAlign = 'right';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#475569';
      ctx.fillText('mm', w - 10, rulerTopY + 26);

      // 繪製樣本（左緣對齊 0 mm，右緣對應 measuredDiameter mm）
      const specimenPxDiameter = measuredDiameter * pxPerMm;
      const specimenR = specimenPxDiameter / 2;
      const centerX = marginLeft + specimenR;
      // 垂直置中於直徑標註氣泡下方與刻度尺上方之間
      const centerY = (56 + rulerTopY) / 2;

      // 1 級微弱對流參考虛線圓（讓學生感受變大了多少！）
      if (this.level > 1) {
        const refR = (baseLv1.diameter * pxPerMm) / 2;
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(marginLeft + refR, centerY, refR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 實際雨點或雪花樣本
      if (this.mode === 'rain') {
        drawRaindropIcon(ctx, centerX, centerY, Math.max(4, specimenR));
      } else {
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(this.sampleAngle + this.time * 0.25);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
        ctx.beginPath();
        ctx.arc(0, 0, specimenR, 0, Math.PI * 2);
        ctx.fill();
        drawSnowflakeIcon(ctx, 0, 0, Math.max(5, specimenR), '#0284c7', Math.max(1.4, specimenR * 0.085));
        ctx.restore();
      }

      // 卡尺垂直輔助線（左緣 0 mm 與右緣 measuredDiameter mm）
      const rightEdgeX = marginLeft + specimenPxDiameter;
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(marginLeft, 34);
      ctx.lineTo(marginLeft, rulerTopY);
      ctx.moveTo(rightEdgeX, 34);
      ctx.lineTo(rightEdgeX, rulerTopY);
      ctx.stroke();
      ctx.setLineDash([]);

      // 雙向直徑標註線
      const arrowY = 42;
      ctx.beginPath();
      ctx.moveTo(marginLeft, arrowY);
      ctx.lineTo(rightEdgeX, arrowY);
      ctx.stroke();

      // 直徑數值氣泡
      const labelText = `直徑 ${measuredDiameter.toFixed(1)} mm`;
      ctx.font = 'bold 11.5px sans-serif';
      const tw = ctx.measureText(labelText).width + 14;
      const boxX = Math.min(w - tw - 8, Math.max(8, centerX - tw / 2));
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(boxX, 31, tw, 20, 6) : ctx.fillRect(boxX, 31, tw, 20);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(labelText, boxX + tw / 2, 45);
      ctx.restore();

      // 右側空白區顯示 1 級虛線參考（置於標頭右側不遮擋粒子）
      if (this.level > 1) {
        ctx.save();
        ctx.textAlign = 'right';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillStyle = '#fde68a';
        ctx.fillText(`橘圈:1級(${baseLv1.diameter}mm)`, w - 8, 17);
        ctx.restore();
      }
    }
  }

  window.MicroscopeView = MicroscopeView;
})();
