// ============================================================
// 3D 宏觀環境與視角控制（Three.js）
// 陸地降水區（山丘、樹木、氣象觀測站、水窪）、雲層自左向右移動、上升氣流與降水
// ============================================================

(function () {
  const CAMERA_PRESETS = {
    overview: { theta: 0.42, phi: 1.14, radius: 26, target: [0, 3.8, 0] },
    cloud:    { theta: 0.18, phi: 1.36, radius: 21, target: [0, 8.8, 0] },
    station:  { theta: -0.45, phi: 1.18, radius: 11.5, target: [-4.6, 2.3, 2.4] },
    puddle:   { theta: 0.72, phi: 1.05, radius: 10.5, target: [4.0, 0.8, 2.8] }
  };

  class MacroScene3D {
    constructor(canvas) {
      this.canvas = canvas;
      this.mode = 'rain';
      this.level = 5;
      this.showUpdraft = true;
      this.snowAccum = 0; // 0 = grass, 1 = snow-covered
      this.time = 0;

      // Camera spherical state
      this.cam = {
        theta: CAMERA_PRESETS.overview.theta,
        phi: CAMERA_PRESETS.overview.phi,
        radius: CAMERA_PRESETS.overview.radius,
        target: [...CAMERA_PRESETS.overview.target],
        desiredTheta: CAMERA_PRESETS.overview.theta,
        desiredPhi: CAMERA_PRESETS.overview.phi,
        desiredRadius: CAMERA_PRESETS.overview.radius,
        desiredTarget: [...CAMERA_PRESETS.overview.target]
      };

      this.pointerState = {
        activePointers: new Map(),
        isDragging: false,
        lastX: 0,
        lastY: 0,
        lastPinchDist: 0
      };

      if (typeof window.THREE === 'undefined') {
        this.useFallback = true;
        this.initFallback2D();
      } else {
        this.useFallback = false;
        this.initThree();
      }

      this.bindControls();
      this.handleResize();
      window.addEventListener('resize', () => this.handleResize());
      this.animate();
    }

    // 地形高度函數（讓山丘、樹木、氣象站與水窪完美貼合）
    getTerrainHeight(x, z) {
      // 水窪區 (4.0, 2.8) 微微下凹
      const dxP = x - 4.0;
      const dzP = z - 2.8;
      const puddleDip = -0.68 * Math.exp(-(dxP * dxP + dzP * dzP) / 11.5);

      // 氣象站平台 (-4.6, 2.4) 保持平坦微隆
      const dxS = x + 4.6;
      const dzS = z - 2.4;
      const stationFlat = Math.exp(-(dxS * dxS + dzS * dzS) / 12.0);

      // 背景起伏山丘
      const hillBackLeft  = 4.6 * Math.exp(-((x + 11.5) ** 2 + (z + 9.5) ** 2) / 52);
      const hillBackMid   = 3.4 * Math.exp(-((x - 1.5) ** 2 + (z + 12.5) ** 2) / 48);
      const hillBackRight = 5.2 * Math.exp(-((x - 12.0) ** 2 + (z + 8.5) ** 2) / 56);
      const hillSideLeft  = 2.1 * Math.exp(-((x + 13.0) ** 2 + (z - 3.0) ** 2) / 36);
      const gentleWave = 0.25 * Math.sin(x * 0.24) * Math.cos(z * 0.24);

      const raw = hillBackLeft + hillBackMid + hillBackRight + hillSideLeft + gentleWave + puddleDip;
      return raw * (1 - 0.72 * stationFlat) + 0.55 * stationFlat;
    }

    initThree() {
      const THREE = window.THREE;
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x93c5fd);
      this.scene.fog = new THREE.FogExp2(0xc7e2fb, 0.013);

      this.camera = new THREE.PerspectiveCamera(44, 1, 0.5, 160);

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      // 光源
      this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.85);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.05);
      this.sunLight.position.set(16, 26, 14);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 1024;
      this.sunLight.shadow.mapSize.height = 1024;
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 70;
      const d = 22;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.scene.add(this.sunLight);

      this.buildTerrain();
      this.buildTrees();
      this.buildWeatherStation();
      this.buildPuddle();
      this.buildClouds();
      this.buildUpdraftArrows();
      this.buildPrecipitation();
      this.updateEnvironmentLook(1);
    }

    buildTerrain() {
      const THREE = window.THREE;
      const geo = new THREE.PlaneGeometry(46, 38, 68, 56);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position;
      const colors = [];
      this.terrainBaseColors = [];

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y = this.getTerrainHeight(x, z);
        pos.setY(i, y);

        // 依高度調配青翠草地與山坡色調
        const c = new THREE.Color();
        if (y < -0.15) {
          c.setRGB(0.36, 0.48, 0.28); // 水窪周邊濕土
        } else if (y < 1.8) {
          c.setRGB(0.34, 0.67, 0.30); // 平原草地
        } else {
          const t = Math.min(1, (y - 1.8) / 3.5);
          c.setRGB(0.26 + 0.08 * t, 0.56 - 0.08 * t, 0.25 + 0.05 * t); // 山丘綠意
        }
        this.terrainBaseColors.push(c.r, c.g, c.b);
        colors.push(c.r, c.g, c.b);
      }

      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      this.terrainMesh = new THREE.Mesh(geo, mat);
      this.terrainMesh.receiveShadow = true;
      this.scene.add(this.terrainMesh);

      // 陸地剖面底座（更有立體模型感）
      const baseGeo = new THREE.BoxGeometry(46.2, 2.2, 38.2);
      const baseMat = new THREE.MeshLambertMaterial({ color: 0x785a40 });
      const baseMesh = new THREE.Mesh(baseGeo, baseMat);
      baseMesh.position.y = -1.75;
      this.scene.add(baseMesh);
    }

    buildTrees() {
      const THREE = window.THREE;
      this.trees = [];
      this.treeFoliageMats = [];

      const treePositions = [
        [-11.0, -7.2, 1.2, 'pine'], [-8.2, -9.2, 1.05, 'pine'], [-13.2, -3.5, 1.15, 'pine'],
        [-9.8, -1.8, 0.95, 'round'], [-7.8, 5.2, 1.0, 'round'], [-11.4, 2.8, 1.1, 'pine'],
        [-2.0, -9.5, 1.15, 'pine'], [1.5, -10.8, 1.3, 'pine'], [4.6, -9.4, 1.0, 'round'],
        [8.8, -7.5, 1.25, 'pine'], [11.6, -5.8, 1.35, 'pine'], [13.2, -1.5, 1.05, 'pine'],
        [10.2, 1.5, 0.95, 'round'], [9.5, 6.0, 1.05, 'round'], [1.2, -4.8, 0.9, 'round'],
        [-1.8, -4.5, 0.95, 'pine'], [6.8, -3.2, 0.95, 'pine']
      ];

      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4423 });

      treePositions.forEach(([x, z, scale, type], idx) => {
        const group = new THREE.Group();
        const y = this.getTerrainHeight(x, z);
        group.position.set(x, y, z);

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, 1.1 * scale, 7), trunkMat);
        trunk.position.y = 0.55 * scale;
        trunk.castShadow = true;
        group.add(trunk);

        const baseColor = type === 'pine' ? new THREE.Color(0x1f6f43) : new THREE.Color(0x3a8d40);
        const foliageMat = new THREE.MeshLambertMaterial({ color: baseColor.clone() });
        this.treeFoliageMats.push({ mat: foliageMat, base: baseColor });

        if (type === 'pine') {
          const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.95 * scale, 1.6 * scale, 7), foliageMat);
          cone1.position.y = 1.65 * scale;
          cone1.castShadow = true;
          group.add(cone1);

          const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.72 * scale, 1.35 * scale, 7), foliageMat);
          cone2.position.y = 2.45 * scale;
          cone2.castShadow = true;
          group.add(cone2);
        } else {
          const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88 * scale, 1), foliageMat);
          crown1.position.y = 1.75 * scale;
          crown1.castShadow = true;
          group.add(crown1);
        }

        this.scene.add(group);
        this.trees.push({ group, phase: idx * 0.7 });
      });
    }

    buildWeatherStation() {
      const THREE = window.THREE;
      const sx = -4.6;
      const sz = 2.4;
      const sy = this.getTerrainHeight(sx, sz);

      const station = new THREE.Group();
      station.position.set(sx, sy, sz);

      // 木質觀測平台
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.2, 3.2),
        new THREE.MeshLambertMaterial({ color: 0xd6bfa3 })
      );
      deck.position.y = 0.1;
      deck.receiveShadow = true;
      station.add(deck);

      // 白色圍欄柱
      const postMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
      [[-1.95, -1.45], [1.95, -1.45], [-1.95, 1.45], [1.95, 1.45]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.12), postMat);
        post.position.set(px, 0.52, pz);
        station.add(post);
      });

      // 百葉箱 (Stevenson Screen)
      const screenGroup = new THREE.Group();
      screenGroup.position.set(-0.95, 0.2, -0.35);
      const legMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      [[-0.36, -0.32], [0.36, -0.32], [-0.36, 0.32], [0.36, 0.32]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), legMat);
        leg.position.set(lx, 0.45, lz);
        screenGroup.add(leg);
      });
      const boxBody = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, 0.88, 0.92),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      boxBody.position.y = 1.32;
      boxBody.castShadow = true;
      screenGroup.add(boxBody);

      // 百葉窗紋路
      const louverMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
      for (let i = 0; i < 4; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.05, 0.94), louverMat);
        bar.position.y = 1.05 + i * 0.17;
        screenGroup.add(bar);
      }

      // 百葉箱屋頂
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.92, 0.42, 4),
        new THREE.MeshLambertMaterial({ color: 0x3b82f6 })
      );
      roof.position.y = 1.97;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      this.stationRoofMat = roof.material;
      screenGroup.add(roof);
      station.add(screenGroup);

      // 測風塔與旋轉風杯 (Anemometer)
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 2.9, 8),
        new THREE.MeshLambertMaterial({ color: 0x64748b })
      );
      mast.position.set(0.95, 1.65, -0.55);
      mast.castShadow = true;
      station.add(mast);

      this.anemometerSpinner = new THREE.Group();
      this.anemometerSpinner.position.set(0.95, 3.12, -0.55);
      const cupMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
      for (let i = 0; i < 3; i++) {
        const angle = (i * Math.PI * 2) / 3;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 0.04), legMat);
        arm.position.set(Math.cos(angle) * 0.28, 0, Math.sin(angle) * 0.28);
        arm.rotation.y = -angle;
        this.anemometerSpinner.add(arm);

        const cup = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), cupMat);
        cup.position.set(Math.cos(angle) * 0.56, 0, Math.sin(angle) * 0.56);
        this.anemometerSpinner.add(cup);
      }
      station.add(this.anemometerSpinner);

      // 小風旗（飄向右側，呼應雲層自左向右移動）
      const flagPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6),
        legMat
      );
      flagPole.position.set(1.35, 1.0, 0.78);
      station.add(flagPole);

      this.windFlag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.75, 0.32, 6, 1),
        new THREE.MeshLambertMaterial({ color: 0xf97316, side: THREE.DoubleSide })
      );
      this.windFlag.position.set(1.73, 1.6, 0.78);
      station.add(this.windFlag);

      // 透明雨量筒 (Rain Gauge)
      const gaugeGroup = new THREE.Group();
      gaugeGroup.position.set(0.28, 0.2, 0.85);
      const gaugeBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.36, 0.16, 14),
        new THREE.MeshLambertMaterial({ color: 0x475569 })
      );
      gaugeBase.position.y = 0.08;
      gaugeGroup.add(gaugeBase);

      const gaugeGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.26, 1.15, 16, 1, true),
        new THREE.MeshPhongMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide
        })
      );
      gaugeGlass.position.y = 0.72;
      gaugeGroup.add(gaugeGlass);

      this.gaugeFillMat = new THREE.MeshLambertMaterial({ color: 0x2563eb });
      this.gaugeFill = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 1.0, 14),
        this.gaugeFillMat
      );
      this.gaugeFill.position.y = 0.22;
      gaugeGroup.add(this.gaugeFill);
      station.add(gaugeGroup);

      this.scene.add(station);
    }

    buildPuddle() {
      const THREE = window.THREE;
      this.puddleGroup = new THREE.Group();
      this.puddleGroup.position.set(4.0, -0.18, 2.8);

      const puddleGeo = new THREE.CircleGeometry(2.6, 32);
      puddleGeo.rotateX(-Math.PI / 2);
      this.puddleMat = new THREE.MeshPhongMaterial({
        color: 0x38bdf8,
        shininess: 95,
        transparent: true,
        opacity: 0.82
      });
      this.puddleMesh = new THREE.Mesh(puddleGeo, this.puddleMat);
      this.puddleGroup.add(this.puddleMesh);

      // 水窪漣漪環
      this.ripples = [];
      for (let i = 0; i < 6; i++) {
        const ringGeo = new THREE.RingGeometry(0.12, 0.17, 20);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set((Math.random() - 0.5) * 3.0, 0.03, (Math.random() - 0.5) * 2.6);
        this.puddleGroup.add(ring);
        this.ripples.push({ mesh: ring, age: Math.random() });
      }

      this.scene.add(this.puddleGroup);
    }

    buildClouds() {
      const THREE = window.THREE;
      this.clouds = [];
      this.cloudMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });

      const cloudConfigs = [
        { x: -16, y: 11.2, z: -2.0, scale: 1.25, speed: 1.15 },
        { x: -6,  y: 11.6, z: 1.5,  scale: 1.4,  speed: 1.0  },
        { x: 4,   y: 11.3, z: -1.2, scale: 1.3,  speed: 1.08 },
        { x: 14,  y: 11.8, z: 2.2,  scale: 1.2,  speed: 0.96 },
        { x: -11, y: 12.1, z: -6.5, scale: 1.15, speed: 0.88 },
        { x: 9,   y: 12.0, z: -6.0, scale: 1.22, speed: 0.92 }
      ];

      const puffOffsets = [
        [0, 0, 0, 1.55],
        [-1.35, -0.15, 0.15, 1.2],
        [1.4, -0.12, -0.1, 1.25],
        [-0.55, 0.72, 0.1, 1.2],
        [0.65, 0.85, -0.15, 1.25],
        [0.05, 1.45, 0.05, 1.05], // 頂部對流塔球體（隨對流強度增高！）
        [-0.3, -0.2, 0.95, 1.0],
        [0.45, -0.18, -0.95, 1.0]
      ];

      cloudConfigs.forEach((cfg) => {
        const group = new THREE.Group();
        group.position.set(cfg.x, cfg.y, cfg.z);

        const puffs = [];
        puffOffsets.forEach(([ox, oy, oz, r], idx) => {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), this.cloudMaterial);
          puff.position.set(ox, oy, oz);
          puff.userData = { baseY: oy, isUpper: idx >= 3 };
          group.add(puff);
          puffs.push(puff);
        });

        group.scale.setScalar(cfg.scale);
        this.scene.add(group);
        this.clouds.push({ group, puffs, baseScale: cfg.scale, speed: cfg.speed, baseY: cfg.y });
      });
    }

    buildUpdraftArrows() {
      const THREE = window.THREE;
      this.updraftGroup = new THREE.Group();
      this.updraftParticles = [];

      const arrowMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.62
      });
      this.updraftMat = arrowMat;

      for (let i = 0; i < 18; i++) {
        const g = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.15, 6), arrowMat);
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 8), arrowMat);
        head.position.y = 0.72;
        g.add(shaft);
        g.add(head);

        const x = (Math.random() - 0.5) * 20;
        const z = (Math.random() - 0.5) * 12;
        const y = 1.2 + Math.random() * 9.5;
        g.position.set(x, y, z);

        this.updraftGroup.add(g);
        this.updraftParticles.push({ group: g, baseX: x, baseZ: z, phase: Math.random() * Math.PI * 2 });
      }

      this.scene.add(this.updraftGroup);
    }

    buildPrecipitation() {
      const THREE = window.THREE;

      // 1) 降雨雨絲系統 (LineSegments)
      this.maxRainDrops = 900;
      const rainPositions = new Float32Array(this.maxRainDrops * 6);
      this.rainData = [];
      for (let i = 0; i < this.maxRainDrops; i++) {
        const x = (Math.random() - 0.5) * 28;
        const y = Math.random() * 11.5;
        const z = (Math.random() - 0.5) * 18;
        this.rainData.push({ x, y, z, speedFactor: 0.85 + Math.random() * 0.35 });
      }
      const rainGeo = new THREE.BufferGeometry();
      rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
      this.rainMat = new THREE.LineBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.75
      });
      this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
      this.scene.add(this.rainLines);

      // 2) 降雪雪花粒子系統 (Points with snowflake sprite texture)
      this.maxSnowFlakes = 850;
      const snowPositions = new Float32Array(this.maxSnowFlakes * 3);
      this.snowData = [];
      for (let i = 0; i < this.maxSnowFlakes; i++) {
        const x = (Math.random() - 0.5) * 28;
        const y = Math.random() * 11.5;
        const z = (Math.random() - 0.5) * 18;
        this.snowData.push({ x, y, z, drift: Math.random() * Math.PI * 2, speedFactor: 0.8 + Math.random() * 0.4 });
      }
      const snowGeo = new THREE.BufferGeometry();
      snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));

      const flakeCanvas = document.createElement('canvas');
      flakeCanvas.width = 64;
      flakeCanvas.height = 64;
      const fctx = flakeCanvas.getContext('2d');
      fctx.translate(32, 32);
      fctx.strokeStyle = '#ffffff';
      fctx.lineWidth = 4;
      fctx.lineCap = 'round';
      for (let k = 0; k < 6; k++) {
        fctx.save();
        fctx.rotate((k * Math.PI) / 3);
        fctx.beginPath();
        fctx.moveTo(0, 0);
        fctx.lineTo(0, -24);
        fctx.moveTo(0, -13);
        fctx.lineTo(-6, -19);
        fctx.moveTo(0, -13);
        fctx.lineTo(6, -19);
        fctx.stroke();
        fctx.restore();
      }
      const flakeTex = new THREE.CanvasTexture(flakeCanvas);

      this.snowMat = new THREE.PointsMaterial({
        map: flakeTex,
        color: 0xffffff,
        size: 0.55,
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      });
      this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
      this.snowPoints.visible = false;
      this.scene.add(this.snowPoints);
    }

    setState(mode, level) {
      this.mode = mode;
      this.level = level;
    }

    setShowUpdraft(visible) {
      this.showUpdraft = visible;
      if (this.updraftGroup) {
        this.updraftGroup.visible = visible;
      }
    }

    setCameraPreset(name) {
      const preset = CAMERA_PRESETS[name];
      if (!preset) return;
      this.cam.desiredTheta = preset.theta;
      this.cam.desiredPhi = preset.phi;
      this.cam.desiredRadius = preset.radius;
      this.cam.desiredTarget = [...preset.target];
    }

    updateEnvironmentLook(dt) {
      if (this.useFallback) return;
      const THREE = window.THREE;
      const data = window.SCIENCE_MODEL.getData(this.mode, this.level);
      const tNorm = (this.level - 1) / 9; // 0..1

      // 積雪進度平滑過渡
      const targetSnow = this.mode === 'snow' ? (0.45 + 0.55 * tNorm) : 0;
      this.snowAccum += (targetSnow - this.snowAccum) * Math.min(1, dt * 2.5);

      // 天空與霧氣色彩隨對流強度與溫度變化
      const skyColor = new THREE.Color();
      if (this.mode === 'rain') {
        skyColor.setRGB(
          0.55 - 0.25 * tNorm,
          0.77 - 0.30 * tNorm,
          0.97 - 0.32 * tNorm
        );
      } else {
        skyColor.setRGB(
          0.72 - 0.16 * tNorm,
          0.86 - 0.16 * tNorm,
          0.96 - 0.14 * tNorm
        );
      }
      this.scene.background.lerp(skyColor, Math.min(1, dt * 4));
      this.scene.fog.color.copy(this.scene.background);

      // 地形草地 / 積雪顏色過渡
      const colorAttr = this.terrainMesh.geometry.attributes.color;
      for (let i = 0; i < colorAttr.count; i++) {
        const br = this.terrainBaseColors[i * 3];
        const bg = this.terrainBaseColors[i * 3 + 1];
        const bb = this.terrainBaseColors[i * 3 + 2];
        colorAttr.setXYZ(
          i,
          br + (0.93 - br) * this.snowAccum,
          bg + (0.96 - bg) * this.snowAccum,
          bb + (0.99 - bb) * this.snowAccum
        );
      }
      colorAttr.needsUpdate = true;

      // 樹冠積雪與搖曳
      this.treeFoliageMats.forEach(({ mat, base }) => {
        mat.color.setRGB(
          base.r + (0.86 - base.r) * this.snowAccum * 0.82,
          base.g + (0.93 - base.g) * this.snowAccum * 0.82,
          base.b + (0.98 - base.b) * this.snowAccum * 0.82
        );
      });

      // 百葉箱屋頂
      this.stationRoofMat.color.setHex(this.mode === 'snow' ? 0xe0f2fe : 0x3b82f6);

      // 水窪大小與結冰質感
      const puddleScale = this.mode === 'rain' ? (0.72 + 0.42 * tNorm) : 0.85;
      this.puddleMesh.scale.set(puddleScale, 1, puddleScale);
      if (this.mode === 'snow') {
        this.puddleMat.color.setHex(0xbbe8ff);
        this.puddleMat.opacity = 0.9;
      } else {
        this.puddleMat.color.setHex(0x2563eb);
        this.puddleMat.opacity = 0.78;
      }

      // 雨量筒高度與顏色
      const fillRatio = 0.14 + 0.82 * tNorm;
      this.gaugeFill.scale.y = fillRatio;
      this.gaugeFill.position.y = 0.16 + 0.5 * fillRatio;
      this.gaugeFillMat.color.setHex(this.mode === 'snow' ? 0xe0f2fe : 0x2563eb);

      // 雲層顏色與垂直塔狀發展（對流愈強，積雨雲愈高愈厚愈暗）
      const darkness = data.cloudDarkness;
      const cloudShade = this.mode === 'rain' ? (0.97 - 0.50 * darkness) : (0.98 - 0.28 * darkness);
      this.cloudMaterial.color.setRGB(cloudShade * 0.96, cloudShade * 0.98, Math.min(1, cloudShade * 1.05));

      const verticalStretch = 0.85 + 0.95 * tNorm;
      this.clouds.forEach((c) => {
        c.group.scale.set(
          c.baseScale * (0.92 + 0.25 * tNorm),
          c.baseScale * verticalStretch,
          c.baseScale * (0.95 + 0.2 * tNorm)
        );
      });

      // 上升氣流顏色
      this.updraftMat.color.setHex(this.mode === 'rain' ? 0xf59e0b : 0x38bdf8);
      this.updraftMat.opacity = 0.28 + 0.55 * tNorm;
    }

    animate() {
      requestAnimationFrame(() => this.animate());
      const dt = 0.016;
      this.time += dt;

      if (this.useFallback) {
        this.renderFallback2D();
        return;
      }

      this.updateEnvironmentLook(dt);

      const tNorm = (this.level - 1) / 9;

      // 平滑更新相機位置
      this.cam.theta += (this.cam.desiredTheta - this.cam.theta) * 0.1;
      this.cam.phi += (this.cam.desiredPhi - this.cam.phi) * 0.1;
      this.cam.radius += (this.cam.desiredRadius - this.cam.radius) * 0.1;
      for (let i = 0; i < 3; i++) {
        this.cam.target[i] += (this.cam.desiredTarget[i] - this.cam.target[i]) * 0.1;
      }

      const sinPhi = Math.sin(this.cam.phi);
      this.camera.position.set(
        this.cam.target[0] + this.cam.radius * sinPhi * Math.sin(this.cam.theta),
        this.cam.target[1] + this.cam.radius * Math.cos(this.cam.phi),
        this.cam.target[2] + this.cam.radius * sinPhi * Math.cos(this.cam.theta)
      );
      this.camera.lookAt(this.cam.target[0], this.cam.target[1], this.cam.target[2]);

      // 雲層自左向右平穩移動（-22 → +22 循環）
      const cloudWindSpeed = 1.0 + 2.4 * tNorm;
      this.clouds.forEach((c) => {
        c.group.position.x += cloudWindSpeed * c.speed * dt;
        if (c.group.position.x > 23) {
          c.group.position.x = -23;
        }
        c.group.position.y = c.baseY + Math.sin(this.time * 0.9 + c.speed * 4) * 0.14;
      });

      // 氣象站風杯旋轉與旗幟擺動
      if (this.anemometerSpinner) {
        this.anemometerSpinner.rotation.y += (1.8 + 11.5 * tNorm) * dt;
      }
      if (this.windFlag) {
        this.windFlag.rotation.y = Math.sin(this.time * (5 + 10 * tNorm)) * (0.14 + 0.18 * tNorm);
      }

      // 樹木隨對流輕微搖曳
      const swayAmp = 0.015 + 0.055 * tNorm;
      this.trees.forEach((tr) => {
        tr.group.rotation.z = Math.sin(this.time * (1.8 + 2.4 * tNorm) + tr.phase) * swayAmp;
      });

      // 水窪漣漪動畫（降雨模式顯示）
      this.ripples.forEach((rp) => {
        if (this.mode === 'rain') {
          rp.mesh.visible = true;
          rp.age += dt * (0.55 + 1.3 * tNorm);
          if (rp.age > 1) {
            rp.age = 0;
            rp.mesh.position.x = (Math.random() - 0.5) * 3.0;
            rp.mesh.position.z = (Math.random() - 0.5) * 2.5;
          }
          const sc = 0.4 + rp.age * (2.6 + 1.5 * tNorm);
          rp.mesh.scale.set(sc, sc, sc);
          rp.mesh.material.opacity = (1 - rp.age) * (0.45 + 0.4 * tNorm);
        } else {
          rp.mesh.visible = false;
        }
      });

      // 上升對流氣流箭頭動畫
      if (this.showUpdraft) {
        const activeArrows = Math.round(4 + 14 * tNorm);
        const riseSpeed = 1.4 + 5.8 * tNorm;
        this.updraftParticles.forEach((p, idx) => {
          p.group.visible = idx < activeArrows;
          if (!p.group.visible) return;
          p.group.position.y += riseSpeed * dt;
          p.group.position.x = p.baseX + Math.sin(this.time * 2 + p.phase) * 0.45;
          if (p.group.position.y > 10.6) {
            p.group.position.y = 1.0;
          }
          const scale = 0.75 + 0.45 * tNorm;
          p.group.scale.setScalar(scale);
        });
      }

      // 降水粒子更新
      if (this.mode === 'rain') {
        this.rainLines.visible = true;
        this.snowPoints.visible = false;

        const activeDrops = Math.round(90 + (this.maxRainDrops - 90) * Math.pow(tNorm, 0.85));
        const fallSpeed = 10 + 18 * tNorm;
        const streakLen = 0.42 + 0.85 * tNorm;
        const windTilt = 0.08 + 0.16 * tNorm; // 向右微斜，與雲移動方向一致
        const pos = this.rainLines.geometry.attributes.position.array;

        for (let i = 0; i < this.maxRainDrops; i++) {
          const d = this.rainData[i];
          const baseIdx = i * 6;
          if (i >= activeDrops) {
            pos[baseIdx + 1] = -50;
            pos[baseIdx + 4] = -50;
            continue;
          }
          d.y -= fallSpeed * d.speedFactor * dt;
          d.x += windTilt * fallSpeed * dt;
          if (d.y < -0.2) {
            d.y = 10.5 + Math.random() * 1.5;
            d.x = (Math.random() - 0.5) * 28;
            d.z = (Math.random() - 0.5) * 18;
          }
          pos[baseIdx]     = d.x;
          pos[baseIdx + 1] = d.y;
          pos[baseIdx + 2] = d.z;
          pos[baseIdx + 3] = d.x + windTilt * streakLen;
          pos[baseIdx + 4] = d.y - streakLen;
          pos[baseIdx + 5] = d.z;
        }
        this.rainLines.geometry.attributes.position.needsUpdate = true;
        this.rainMat.opacity = 0.48 + 0.42 * tNorm;
      } else {
        this.rainLines.visible = false;
        this.snowPoints.visible = true;

        const activeFlakes = Math.round(80 + (this.maxSnowFlakes - 80) * Math.pow(tNorm, 0.85));
        const fallSpeed = 1.6 + 3.8 * tNorm;
        const windDrift = 0.7 + 1.8 * tNorm;
        this.snowMat.size = 0.34 + 0.66 * tNorm;
        const pos = this.snowPoints.geometry.attributes.position.array;

        for (let i = 0; i < this.maxSnowFlakes; i++) {
          const d = this.snowData[i];
          const baseIdx = i * 3;
          if (i >= activeFlakes) {
            pos[baseIdx + 1] = -50;
            continue;
          }
          d.y -= fallSpeed * d.speedFactor * dt;
          d.x += (windDrift + Math.sin(this.time * 2.2 + d.drift) * 0.65) * dt;
          if (d.y < -0.2 || d.x > 16) {
            d.y = 10.5 + Math.random() * 1.5;
            d.x = (Math.random() - 0.5) * 28 - 2;
            d.z = (Math.random() - 0.5) * 18;
          }
          pos[baseIdx]     = d.x;
          pos[baseIdx + 1] = d.y;
          pos[baseIdx + 2] = d.z;
        }
        this.snowPoints.geometry.attributes.position.needsUpdate = true;
      }

      this.renderer.render(this.scene, this.camera);
    }

    // 觸控與滑鼠 3D 軌道控制（iPad 單指旋轉 + 雙指縮放）
    bindControls() {
      const el = this.canvas;

      el.addEventListener('pointerdown', (e) => {
        el.setPointerCapture(e.pointerId);
        this.pointerState.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointerState.activePointers.size === 1) {
          this.pointerState.isDragging = true;
          this.pointerState.lastX = e.clientX;
          this.pointerState.lastY = e.clientY;
        } else if (this.pointerState.activePointers.size === 2) {
          this.pointerState.isDragging = false;
          const pts = Array.from(this.pointerState.activePointers.values());
          this.pointerState.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        }
      });

      el.addEventListener('pointermove', (e) => {
        if (!this.pointerState.activePointers.has(e.pointerId)) return;
        this.pointerState.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointerState.activePointers.size === 1 && this.pointerState.isDragging) {
          const dx = e.clientX - this.pointerState.lastX;
          const dy = e.clientY - this.pointerState.lastY;
          this.pointerState.lastX = e.clientX;
          this.pointerState.lastY = e.clientY;

          this.cam.desiredTheta -= dx * 0.0065;
          this.cam.desiredPhi = Math.max(0.45, Math.min(1.44, this.cam.desiredPhi - dy * 0.0055));
        } else if (this.pointerState.activePointers.size === 2) {
          const pts = Array.from(this.pointerState.activePointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          const delta = dist - this.pointerState.lastPinchDist;
          this.pointerState.lastPinchDist = dist;
          this.cam.desiredRadius = Math.max(9, Math.min(40, this.cam.desiredRadius - delta * 0.05));
        }
      });

      const endPointer = (e) => {
        this.pointerState.activePointers.delete(e.pointerId);
        if (this.pointerState.activePointers.size < 2) {
          this.pointerState.lastPinchDist = 0;
        }
        if (this.pointerState.activePointers.size === 1) {
          const remaining = Array.from(this.pointerState.activePointers.values())[0];
          this.pointerState.isDragging = true;
          this.pointerState.lastX = remaining.x;
          this.pointerState.lastY = remaining.y;
        } else {
          this.pointerState.isDragging = false;
        }
      };

      el.addEventListener('pointerup', endPointer);
      el.addEventListener('pointercancel', endPointer);

      el.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.cam.desiredRadius = Math.max(9, Math.min(40, this.cam.desiredRadius + e.deltaY * 0.02));
      }, { passive: false });
    }

    handleResize() {
      const parent = this.canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      if (this.useFallback) {
        this.canvas.width = w;
        this.canvas.height = h;
      } else if (this.renderer && this.camera) {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h, false);
      }
    }

    // 離線無法載入 Three.js 時的 2.5D 備援繪製
    initFallback2D() {
      this.ctx2d = this.canvas.getContext('2d');
      this.fallbackClouds = [
        { x: 100, y: 120, s: 1.0 },
        { x: 420, y: 105, s: 1.2 },
        { x: 760, y: 125, s: 1.1 }
      ];
    }

    renderFallback2D() {
      const ctx = this.ctx2d;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const tNorm = (this.level - 1) / 9;

      ctx.fillStyle = this.mode === 'rain' ? '#93c5fd' : '#cfe8f7';
      ctx.fillRect(0, 0, w, h);

      // Hills
      ctx.fillStyle = this.mode === 'snow' ? '#e2e8f0' : '#4ade80';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.quadraticCurveTo(w * 0.3, h * 0.58, w * 0.6, h * 0.72);
      ctx.quadraticCurveTo(w * 0.85, h * 0.56, w, h * 0.76);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Puddle
      ctx.fillStyle = this.mode === 'snow' ? '#bae6fd' : '#2563eb';
      ctx.beginPath();
      ctx.ellipse(w * 0.68, h * 0.82, 85, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Moving clouds left to right
      ctx.fillStyle = this.mode === 'rain' ? `rgb(${245 - 90 * tNorm},${248 - 85 * tNorm},${252 - 75 * tNorm})` : '#f8fafc';
      this.fallbackClouds.forEach((c) => {
        c.x += 0.8 + 1.8 * tNorm;
        if (c.x > w + 120) c.x = -120;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 44 * c.s, 0, Math.PI * 2);
        ctx.arc(c.x + 38 * c.s, c.y - 12, 38 * c.s, 0, Math.PI * 2);
        ctx.arc(c.x - 36 * c.s, c.y + 4, 34 * c.s, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  window.MacroScene3D = MacroScene3D;
})();
