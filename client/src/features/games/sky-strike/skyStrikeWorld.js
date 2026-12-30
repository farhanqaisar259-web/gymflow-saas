import * as THREE from "three";

// Deterministic 2D value noise + FBM for organic mountain ridges & islands
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x, y, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    val += amp * noise2D(x * freq, y * freq);
    freq *= 2.05;
    amp *= 0.5;
  }
  return val;
}

// Organic heightmap island with beaches, rocky cliffs, and snow-capped alpine peaks
export function createRealisticMountainIsland({ seed = 1, snowy = true, scale = 1 } = {}) {
  const size = 46 * scale;
  const segs = 38;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.hypot(x, z) / (size * 0.48);
    const falloff = Math.max(0, 1 - dist * dist);

    const n1 = fbm2D(x * 0.085 + seed * 17, z * 0.085 + seed * 31, 4);
    const ridge = 1 - Math.abs(fbm2D(x * 0.14 - seed * 9, z * 0.14 + seed * 13, 3) * 2 - 1);
    const rawH = (n1 * 0.65 + ridge * 0.55) * falloff;
    const h = Math.max(-1.2, rawH * 15 * scale - 1.1);
    pos.setY(i, h);

    if (h < 0.08) {
      col.set("#0ea5e9"); // shallow turquoise reef
    } else if (h < 0.65) {
      col.set("#fde68a"); // sandy shoreline
    } else if (h < 3.2 * scale) {
      col.set(snowy ? "#475569" : "#15803d"); // lush jungle or alpine rock
    } else if (h < 5.6 * scale) {
      col.set("#64748b"); // steep mountain rock
    } else {
      col.set(snowy ? "#f8fafc" : "#4d7c0f"); // snow-capped summit
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.06,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.userData = { hitRadius: size * 0.24, peakHeight: 8.5 * scale };
  return mesh;
}

// Custom GLSL Ocean Shader with animated ripples, sun specular glint & Fresnel sky reflection
export function createOceanShaderMesh() {
  const geo = new THREE.PlaneGeometry(520, 520, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uSpeedOffset: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.35, 0.42, -0.84).normalize() },
    uDeepColor: { value: new THREE.Color("#0369a1") },
    uShallowColor: { value: new THREE.Color("#06b6d4") },
    uSkyColor: { value: new THREE.Color("#bae6fd") },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSpeedOffset;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      varying vec3 vWorldPos;

      float wave(vec2 p) {
        float w = sin(p.x * 0.42 + uTime * 1.9) * cos(p.y * 0.36 + uTime * 1.5);
        w += 0.5 * sin(p.x * 0.95 - uTime * 2.3 + p.y * 0.65);
        w += 0.25 * cos(p.x * 2.1 + p.y * 1.8 - uTime * 3.1);
        return w;
      }

      void main() {
        vec2 uv = vec2(vWorldPos.x, vWorldPos.z - uSpeedOffset);
        float e = 0.22;
        float h0 = wave(uv);
        float hx = wave(uv + vec2(e, 0.0));
        float hz = wave(uv + vec2(0.0, e));
        vec3 n = normalize(vec3((h0 - hx) * 0.45, 1.0, (h0 - hz) * 0.45));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);

        vec3 waterCol = mix(uDeepColor, uShallowColor, clamp(h0 * 0.25 + 0.45, 0.0, 1.0));
        waterCol = mix(waterCol, uSkyColor, clamp(fresnel * 0.72, 0.0, 0.75));

        // Sun specular sparkles
        vec3 halfDir = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, halfDir), 0.0), 110.0);
        waterCol += vec3(1.0, 0.96, 0.82) * spec * 1.35;

        // Distance horizon fog blend
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = smoothstep(75.0, 235.0, dist);
        waterCol = mix(waterCol, vec3(0.76, 0.90, 0.98), fogFactor);

        gl_FragColor = vec4(waterCol, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, uniforms };
}

// Soft radial-gradient cloud puff texture so clouds look volumetric, never boxy polygons
export function makeSoftCloudTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  // Multi-lobe realistic cloud puff alpha mask
  const blobs = [
    { x: 128, y: 128, r: 96, a: 0.55 },
    { x: 86, y: 136, r: 72, a: 0.48 },
    { x: 170, y: 136, r: 74, a: 0.48 },
    { x: 128, y: 98, r: 68, a: 0.52 },
  ];
  blobs.forEach((b) => {
    const grad = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, b.r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${b.a})`);
    grad.addColorStop(0.5, `rgba(241, 245, 249, ${b.a * 0.5})`);
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  });
  return new THREE.CanvasTexture(c);
}

export function createCloudBank(tex) {
  const g = new THREE.Group();
  const puffs = 5 + Math.floor(Math.random() * 4);
  for (let i = 0; i < puffs; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: i % 2 === 0 ? "#ffffff" : "#e2e8f0",
      transparent: true,
      opacity: 0.42 + Math.random() * 0.22,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    const s = 14 + Math.random() * 12;
    sp.scale.set(s * 1.9, s * 0.65, 1);
    sp.position.set((i - puffs / 2) * 4.6, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 5.0);
    g.add(sp);
  }
  return g;
}

export function createSunHaloSprite() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(255, 255, 240, 1)");
  grad.addColorStop(0.25, "rgba(254, 240, 138, 0.85)");
  grad.addColorStop(0.6, "rgba(253, 224, 71, 0.22)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(42, 42, 1);
  return sp;
}

export function createSkyDome() {
  const skyGeo = new THREE.SphereGeometry(260, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color("#1d4ed8") },
      midColor: { value: new THREE.Color("#38bdf8") },
      bottomColor: { value: new THREE.Color("#e0f2fe") },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(bottomColor, midColor, smoothstep(-0.04, 0.25, h));
        col = mix(col, topColor, smoothstep(0.25, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}

// Detailed Friendly Alpha Airbase Island with runway, markings, radar tower & hangars
export function createHomeAirbaseIsland() {
  const g = new THREE.Group();

  const islandBase = createRealisticMountainIsland({ seed: 4, snowy: false, scale: 0.72 });
  islandBase.position.set(0, -0.35, -3);
  g.add(islandBase);

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.55, 20),
    new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.85 })
  );
  deck.position.set(0, 0.55, 0);
  g.add(deck);

  const runway = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.1, 19.4),
    new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.9 })
  );
  runway.position.set(0, 0.85, 0);
  g.add(runway);

  const stripeMat = new THREE.MeshBasicMaterial({ color: "#facc15" });
  for (let z = -8.2; z <= 8.2; z += 2.2) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 1.15), stripeMat);
    stripe.position.set(0, 0.91, z);
    g.add(stripe);
  }

  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 2.8, 1.2),
    new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.45 })
  );
  tower.position.set(-4.2, 2.0, -2.0);
  const cab = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.75, 0.7, 8),
    new THREE.MeshStandardMaterial({ color: "#0284c7", metalness: 0.5, roughness: 0.18 })
  );
  cab.position.set(-4.2, 3.55, -2.0);
  g.add(tower, cab);

  [-4.2, 4.2].forEach((hx, idx) => {
    const hangar = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 1.25, 3.2),
      new THREE.MeshStandardMaterial({ color: idx === 0 ? "#475569" : "#334155", metalness: 0.5, roughness: 0.4 })
    );
    hangar.position.set(hx, 1.35, 3.2);
    g.add(hangar);
  });

  return g;
}

export function createEnemyBaseCampMesh() {
  const g = new THREE.Group();
  const rock = createRealisticMountainIsland({ seed: 11, snowy: false, scale: 0.34 });
  rock.position.y = -0.25;
  g.add(rock);

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.4, 4.2),
    new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.8 })
  );
  pad.position.y = 0.7;
  g.add(pad);

  const bunker = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.05, 1.8),
    new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.55, roughness: 0.38 })
  );
  bunker.position.set(-0.7, 1.4, -0.4);
  g.add(bunker);

  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.16, 0.48, 14),
    new THREE.MeshStandardMaterial({ color: "#e2e8f0", metalness: 0.8 })
  );
  dish.position.set(-0.7, 2.15, -0.4);
  dish.rotation.x = 0.55;
  g.add(dish);

  const depot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.58, 1.25, 16),
    new THREE.MeshStandardMaterial({ color: "#dc2626", metalness: 0.35, roughness: 0.38 })
  );
  depot.position.set(1.05, 1.45, 0.65);
  g.add(depot);

  return g;
}
