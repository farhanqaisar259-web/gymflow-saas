import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";

const LEVELS = [
  {
    id: 1,
    name: "Level 1: Coastal Dawn",
    officerLine: "Pilot, enemy scouts crossed our sea border! Scramble from Alpha Island and clear the airspace.",
    bases: 1,
    subs: 1,
    jets: 3,
    bombers: 0,
    enemySpeed: 1.0,
    fireRate: 1.0,
    hpScale: 1.0,
  },
  {
    id: 2,
    name: "Level 2: Coral Strike",
    officerLine: "Good job on Wave 1! Enemy reinforcements deployed submarines and coastal SAM camps. Stay sharp!",
    bases: 2,
    subs: 2,
    jets: 4,
    bombers: 0,
    enemySpeed: 1.18,
    fireRate: 1.22,
    hpScale: 1.15,
  },
  {
    id: 3,
    name: "Level 3: Iron Trident",
    officerLine: "Alert! Satellite spotted a B-2 Stealth Bomber escorting 5 interceptors. Target the bomber with missiles!",
    bases: 2,
    subs: 2,
    jets: 5,
    bombers: 1,
    enemySpeed: 1.32,
    fireRate: 1.38,
    hpScale: 1.3,
  },
  {
    id: 4,
    name: "Level 4: Stormbreaker",
    officerLine: "They are throwing elite squadrons at us! Expect faster jets, 3 submarines, and heavy AA fire.",
    bases: 3,
    subs: 3,
    jets: 6,
    bombers: 1,
    enemySpeed: 1.48,
    fireRate: 1.55,
    hpScale: 1.45,
  },
  {
    id: 5,
    name: "Level 5: Final Horizon",
    officerLine: "Final Assault, Ace! Dual Stealth Bombers and 7 Ace Fighters guard their main fortress. End this war!",
    bases: 3,
    subs: 3,
    jets: 7,
    bombers: 2,
    enemySpeed: 1.68,
    fireRate: 1.75,
    hpScale: 1.65,
  },
];

function makeJetLiveryTexture(primary = "#dc2626", secondary = "#f8fafc", panel = "#1e293b") {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 96, 256, 44);
  ctx.fillStyle = panel;
  ctx.fillRect(0, 140, 256, 12);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.38)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeOceanTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, "#0284c7");
  grad.addColorStop(0.5, "#0ea5e9");
  grad.addColorStop(1, "#0369a1");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(224, 242, 254, 0.28)";
  ctx.lineWidth = 2;
  for (let y = 6; y < 256; y += 16) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 14) {
      const wy = y + Math.sin(x * 0.12 + y * 0.3) * 3.5;
      if (x === 0) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  return tex;
}

function playSfx(type, muted) {
  if (muted || typeof window === "undefined") return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    if (!playSfx.ctx) playSfx.ctx = new Ctx();
    const ctx = playSfx.ctx;
    if (ctx.state === "suspended") ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === "cannon") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.055);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.start(now); osc.stop(now + 0.06);
    } else if (type === "missile") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.32);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now); osc.stop(now + 0.33);
    } else if (type === "boom") {
      osc.type = "square";
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.38);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.start(now); osc.stop(now + 0.39);
    } else if (type === "roll") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.18);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now); osc.stop(now + 0.21);
    } else if (type === "takeoff") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.75);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
      osc.start(now); osc.stop(now + 0.82);
    }
  } catch {
    // ignore audio policy block
  }
}

function createFighterJetMesh({ primary = "#dc2626", secondary = "#f8fafc", accent = "#1e293b", burnerColor = "#38bdf8" } = {}) {
  const g = new THREE.Group();
  const tex = makeJetLiveryTexture(primary, secondary, accent);
  const hullMat = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.65, roughness: 0.26 });
  const trimMat = new THREE.MeshStandardMaterial({ color: secondary, metalness: 0.55, roughness: 0.28 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.85, roughness: 0.25 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: "#0284c7", metalness: 0.15, roughness: 0.05, clearcoat: 1, opacity: 0.88, transparent: true });
  const outerFlameMat = new THREE.MeshBasicMaterial({ color: "#f97316", transparent: true, opacity: 0.85 });
  const innerFlameMat = new THREE.MeshBasicMaterial({ color: burnerColor });

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.5, 16), hullMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -1.25;
  nose.castShadow = true;
  g.add(nose);

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.9, 16), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.z = 0.4;
  fuselage.castShadow = true;
  g.add(fuselage);

  [-0.2, 0.2].forEach((ex) => {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.4, 12), darkMat);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(ex, -0.02, 0.72);
    g.add(eng);
  });

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), glassMat);
  canopy.scale.set(0.85, 0.75, 2.4);
  canopy.position.set(0, 0.19, -0.52);
  g.add(canopy);

  const canardShape = new THREE.Shape();
  canardShape.moveTo(0, 0);
  canardShape.lineTo(0.65, 0.25);
  canardShape.lineTo(0.65, 0.42);
  canardShape.lineTo(0, 0.35);
  canardShape.closePath();
  const canardGeo = new THREE.ExtrudeGeometry(canardShape, { depth: 0.03, bevelEnabled: false });
  canardGeo.rotateX(Math.PI / 2);
  const canardR = new THREE.Mesh(canardGeo, trimMat);
  canardR.position.set(0.18, 0.03, -0.68);
  const canardL = canardR.clone();
  canardL.scale.x = -1;
  canardL.position.x = -0.18;
  g.add(canardR, canardL);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.35);
  wingShape.lineTo(1.75, 0.55);
  wingShape.lineTo(1.75, 0.95);
  wingShape.lineTo(0.24, 0.88);
  wingShape.lineTo(-0.24, 0.88);
  wingShape.lineTo(-1.75, 0.95);
  wingShape.lineTo(-1.75, 0.55);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.055, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, 0.01, 0.15);
  wings.castShadow = true;
  g.add(wings);

  [-1.05, 1.05].forEach((px) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.72, 8), trimMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(px, -0.07, 0.45);
    g.add(pod);
  });

  const finL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.56), trimMat);
  finL.position.set(-0.34, 0.34, 1.08);
  finL.rotation.z = 0.3;
  finL.rotation.x = -0.22;
  const finR = finL.clone();
  finR.position.x = 0.34;
  finR.rotation.z = -0.3;
  g.add(finL, finR);

  const burners = [];
  [-0.2, 0.2].forEach((bx) => {
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.85, 12), outerFlameMat);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(bx, -0.02, 1.82);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.55, 10), innerFlameMat);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(bx, -0.02, 1.66);
    g.add(outer, inner);
    burners.push(outer, inner);
  });

  return { group: g, burners };
}

// Friendly Alpha Airbase Island with runway, control tower, hangars & radar
function createHomeAirbaseIsland() {
  const g = new THREE.Group();

  const sand = new THREE.Mesh(
    new THREE.CylinderGeometry(9.5, 11.2, 0.55, 18),
    new THREE.MeshStandardMaterial({ color: "#fde68a", roughness: 0.9 })
  );
  sand.position.y = 0.15;
  g.add(sand);

  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 9.2, 0.45, 18),
    new THREE.MeshStandardMaterial({ color: "#16a34a", roughness: 0.85 })
  );
  grass.position.y = 0.45;
  g.add(grass);

  // Asphalt Runway
  const runway = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.14, 16),
    new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.85 })
  );
  runway.position.set(0, 0.7, 0);
  g.add(runway);

  // Center yellow dashed stripes
  const stripeMat = new THREE.MeshBasicMaterial({ color: "#facc15" });
  for (let z = -6.5; z <= 6.5; z += 2.2) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 1.1), stripeMat);
    stripe.position.set(0, 0.78, z);
    g.add(stripe);
  }

  // Control Tower + Hangars
  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 2.5, 1.1),
    new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.5 })
  );
  tower.position.set(-3.4, 1.9, -1.5);
  const towerCab = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.7, 0.65, 8),
    new THREE.MeshStandardMaterial({ color: "#0284c7", metalness: 0.5, roughness: 0.2 })
  );
  towerCab.position.set(-3.4, 3.3, -1.5);
  g.add(tower, towerCab);

  [-2.8, 2.8].forEach((hx, idx) => {
    const hangar = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 1.15, 2.8),
      new THREE.MeshStandardMaterial({ color: idx === 0 ? "#475569" : "#334155", metalness: 0.5, roughness: 0.4 })
    );
    hangar.position.set(hx > 0 ? 3.4 : -3.4, 1.25, 2.2);
    g.add(hangar);
  });

  return g;
}

function createStealthBomberMesh() {
  const g = new THREE.Group();
  const stealthMat = new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.7, roughness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.8, roughness: 0.3 });

  const shape = new THREE.Shape();
  shape.moveTo(0, -1.3);
  shape.lineTo(3.4, 0.8);
  shape.lineTo(2.9, 1.35);
  shape.lineTo(1.2, 0.85);
  shape.lineTo(0, 1.4);
  shape.lineTo(-1.2, 0.85);
  shape.lineTo(-2.9, 1.35);
  shape.lineTo(-3.4, 0.8);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04 });
  geo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(geo, stealthMat);
  body.castShadow = true;
  g.add(body);

  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), darkMat);
  cockpit.scale.set(1.3, 0.5, 1.9);
  cockpit.position.set(0, 0.12, -0.4);
  g.add(cockpit);
  return g;
}

function createSubmarineMesh() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.72, roughness: 0.32 });
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 3.2, 10, 18), mat);
  hull.rotation.x = Math.PI / 2;
  g.add(hull);

  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.65, 0.85), mat);
  tower.position.set(0, 0.52, -0.1);
  g.add(tower);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), new THREE.MeshBasicMaterial({ color: "#ef4444" }));
  beacon.position.set(0, 0.92, -0.1);
  g.add(beacon);

  const wake = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 1.35, 28),
    new THREE.MeshBasicMaterial({ color: "#e0f2fe", transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.y = 0.08;
  g.add(wake);
  return g;
}

function createBaseMesh() {
  const g = new THREE.Group();
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 3.6, 1.0, 14),
    new THREE.MeshStandardMaterial({ color: "#65a30d", roughness: 0.85 })
  );
  island.position.y = 0.3;
  g.add(island);

  const beach = new THREE.Mesh(
    new THREE.CylinderGeometry(3.65, 4.1, 0.35, 14),
    new THREE.MeshStandardMaterial({ color: "#fde68a", roughness: 0.9 })
  );
  beach.position.y = 0.05;
  g.add(beach);

  const bunker = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.95, 1.6),
    new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.55, roughness: 0.38 })
  );
  bunker.position.set(-0.45, 1.1, 0);
  g.add(bunker);

  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.14, 0.45, 14),
    new THREE.MeshStandardMaterial({ color: "#e2e8f0", metalness: 0.8 })
  );
  dish.position.set(-0.45, 1.75, 0);
  dish.rotation.x = 0.5;
  g.add(dish);

  const depot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 1.15, 16),
    new THREE.MeshStandardMaterial({ color: "#dc2626", metalness: 0.35, roughness: 0.4 })
  );
  depot.position.set(1.05, 1.1, 0.35);
  g.add(depot);
  return g;
}

function createMountainIsland(snowy = false) {
  const g = new THREE.Group();
  const baseRadius = 4.5 + Math.random() * 4.5;
  const height = 4 + Math.random() * 6.5;

  const sand = new THREE.Mesh(
    new THREE.CylinderGeometry(baseRadius * 0.92, baseRadius * 1.15, 0.55, 12),
    new THREE.MeshStandardMaterial({ color: snowy ? "#cbd5e1" : "#fef08a", roughness: 0.9 })
  );
  sand.position.y = 0.1;
  g.add(sand);

  const peak = new THREE.Mesh(
    new THREE.ConeGeometry(baseRadius * 0.82, height, 8),
    new THREE.MeshStandardMaterial({ color: snowy ? "#64748b" : "#15803d", roughness: 0.88, flatShading: true })
  );
  peak.position.y = height * 0.5;
  g.add(peak);

  if (snowy || height > 7.5) {
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(baseRadius * 0.36, height * 0.42, 8),
      new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.7, flatShading: true })
    );
    cap.position.y = height * 0.8;
    g.add(cap);
  }
  return g;
}

function createCloudCluster() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, transparent: true, opacity: 0.88 });
  const puffs = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < puffs; i += 1) {
    const r = 1.6 + Math.random() * 1.4;
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
    puff.scale.set(1.6, 0.72, 1.3);
    puff.position.set((i - puffs / 2) * 2.1, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 1.5);
    g.add(puff);
  }
  return g;
}

function domElementExists(parent, child) {
  return Boolean(parent && child && child.parentNode === parent);
}

function SkyStrikeGamePage() {
  const game = findGame("sky-strike");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [phase, setPhase] = useState("idle"); // idle | takeoff | playing | levelup | finished
  const [levelIdx, setLevelIdx] = useState(0);
  const [hp, setHp] = useState(100);
  const [fuel, setFuel] = useState(100);
  const [missiles, setMissiles] = useState(14);
  const [score, setScore] = useState(0);
  const [muted, setMuted] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [webglError, setWebglError] = useState(null);
  const [counts, setCounts] = useState({ total: 5, remaining: 5, bases: 1, subs: 1, jets: 3, bombers: 0 });
  const [radioMsg, setRadioMsg] = useState(LEVELS[0].officerLine);
  const [hudData, setHudData] = useState({ roll: 0, pitch: 0, speedKts: 540, targets: [], radar: [] });
  const [stickKnob, setStickKnob] = useState({ x: 0, y: 0 });
  const [durationMs, setDurationMs] = useState(0);
  const [summaryMetrics, setSummaryMetrics] = useState({ missionsCleared: 0, basesDestroyed: 0, subsSunk: 0 });

  const viewportRef = useRef(null);
  const mountRef = useRef(null);
  const inputRef = useRef({ x: 0, y: 0, firing: false, turbo: false });
  const fireMissileRef = useRef(null);
  const barrelRollRef = useRef(null);
  const launchLevelRef = useRef(null);
  const mutedRef = useRef(false);
  const phaseRef = useRef("idle");
  const startedAtRef = useRef(0);
  const statsRef = useRef({ basesDestroyed: 0, subsSunk: 0, missionsCleared: 0, score: 0, hp: 100, fuel: 100, missiles: 14 });

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const finishCampaign = useCallback((won) => {
    const elapsed = Math.max(1000, Math.round(performance.now() - startedAtRef.current));
    setDurationMs(elapsed);
    setSummaryMetrics({
      missionsCleared: statsRef.current.missionsCleared,
      basesDestroyed: statsRef.current.basesDestroyed,
      subsSunk: statsRef.current.subsSunk,
    });
    setPhase("finished");
    setRadioMsg(won
      ? "Commander Vance: Outstanding flying, Ace! All 5 enemy sectors neutralized!"
      : "Commander Vance: Mayday! Eject, pilot! Regroup and re-launch the strike.");
    submitCompletedResult({
      game: "sky-strike",
      difficulty,
      score: statsRef.current.score,
      durationMs: elapsed,
      metrics: {
        missionsCleared: statsRef.current.missionsCleared,
        basesDestroyed: statsRef.current.basesDestroyed,
        subsSunk: statsRef.current.subsSunk,
      },
    });
  }, [difficulty, submitCompletedResult]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      const getSize = () => ({
        w: container.clientWidth || 720,
        h: container.clientHeight || 480,
      });
      const { w, h } = getSize();

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2("#bae6fd", 0.0085);

      const camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 240);
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      container.appendChild(renderer.domElement);

      const skyGeo = new THREE.SphereGeometry(210, 24, 16);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          topColor: { value: new THREE.Color("#1d4ed8") },
          midColor: { value: new THREE.Color("#60a5fa") },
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
            vec3 col = mix(bottomColor, midColor, smoothstep(-0.05, 0.28, h));
            col = mix(col, topColor, smoothstep(0.28, 0.85, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      scene.add(new THREE.Mesh(skyGeo, skyMat));

      const oceanTex = makeOceanTexture();

      scene.add(new THREE.HemisphereLight("#ffffff", "#0284c7", 1.25));
      const sun = new THREE.DirectionalLight("#fffbeb", 2.8);
      sun.position.set(28, 42, -45);
      sun.castShadow = true;
      scene.add(sun);

      const sunDisc = new THREE.Mesh(
        new THREE.SphereGeometry(6.5, 24, 24),
        new THREE.MeshBasicMaterial({ color: "#fef9c3" })
      );
      sunDisc.position.set(34, 34, -135);
      scene.add(sunDisc);

      const oceanGeo = new THREE.PlaneGeometry(320, 320, 48, 48);
      oceanGeo.rotateX(-Math.PI / 2);
      const oceanMat = new THREE.MeshStandardMaterial({
        map: oceanTex,
        metalness: 0.45,
        roughness: 0.22,
      });
      const ocean = new THREE.Mesh(oceanGeo, oceanMat);
      ocean.receiveShadow = true;
      scene.add(ocean);

      // Home Airbase Island (visible on takeoff and recedes behind you)
      const homeIsland = createHomeAirbaseIsland();
      homeIsland.position.set(0, 0, -2);
      scene.add(homeIsland);

      const sceneryIslands = [];
      for (let i = 0; i < 16; i += 1) {
        const isl = createMountainIsland(i % 2 === 0);
        const side = i % 2 === 0 ? -1 : 1;
        isl.position.set(side * (16 + Math.random() * 44), 0, -24 - Math.random() * 145);
        scene.add(isl);
        sceneryIslands.push(isl);
      }

      const clouds = [];
      for (let i = 0; i < 24; i += 1) {
        const c = createCloudCluster();
        c.position.set((Math.random() - 0.5) * 120, 9.5 + Math.random() * 9, -Math.random() * 150);
        scene.add(c);
        clouds.push(c);
      }

      const player = createFighterJetMesh({ primary: "#dc2626", secondary: "#f8fafc", accent: "#0f172a", burnerColor: "#38bdf8" });
      const playerJet = player.group;
      playerJet.position.set(0, 1.15, 2.5);
      scene.add(playerJet);

      let enemies = [];
      const bullets = [];
      const smokeParticles = [];
      const contrails = [];
      const enemyShots = [];
      const explosions = [];
      let shakePower = 0;
      let rollSpin = 0;
      let takeoffTimer = 0;
      let activeLevelIdx = 0;

      const clearAll = () => {
        enemies.forEach((e) => scene.remove(e.mesh));
        bullets.forEach((b) => scene.remove(b.mesh));
        smokeParticles.forEach((s) => scene.remove(s.mesh));
        contrails.forEach((c) => scene.remove(c.mesh));
        enemyShots.forEach((s) => scene.remove(s.mesh));
        explosions.forEach((ex) => scene.remove(ex.mesh));
        enemies = [];
        bullets.length = 0;
        smokeParticles.length = 0;
        contrails.length = 0;
        enemyShots.length = 0;
        explosions.length = 0;
      };

      const spawnExplosion = (pos, scale = 1) => {
        const fireball = new THREE.Mesh(
          new THREE.SphereGeometry(0.55 * scale, 12, 12),
          new THREE.MeshBasicMaterial({ color: "#fb923c", transparent: true, opacity: 0.95 })
        );
        fireball.position.copy(pos);
        scene.add(fireball);
        explosions.push({ mesh: fireball, age: 0, scale, kind: "fire" });

        if (scale >= 1.4) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.35 * scale, 0.6 * scale, 24),
            new THREE.MeshBasicMaterial({ color: "#fef08a", transparent: true, opacity: 0.85, side: THREE.DoubleSide })
          );
          ring.position.copy(pos);
          ring.lookAt(camera.position);
          scene.add(ring);
          explosions.push({ mesh: ring, age: 0, scale, kind: "ring" });
          shakePower = Math.min(0.5, shakePower + 0.28);
          playSfx("boom", mutedRef.current);
        }
      };

      const fireMissileNow = () => {
        if (phaseRef.current !== "playing" || statsRef.current.missiles <= 0) return;
        statsRef.current.missiles -= 1;
        setMissiles(statsRef.current.missiles);
        playSfx("missile", mutedRef.current);
        shakePower = Math.min(0.25, shakePower + 0.1);

        const mGroup = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 1.0, 8),
          new THREE.MeshStandardMaterial({ color: "#f8fafc", metalness: 0.6 })
        );
        body.rotation.x = Math.PI / 2;
        const tip = new THREE.Mesh(
          new THREE.ConeGeometry(0.09, 0.3, 8),
          new THREE.MeshBasicMaterial({ color: "#ef4444" })
        );
        tip.rotation.x = -Math.PI / 2;
        tip.position.z = -0.62;
        const flame = new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 8, 8),
          new THREE.MeshBasicMaterial({ color: "#facc15" })
        );
        flame.position.z = 0.58;
        mGroup.add(body, tip, flame);
        mGroup.position.copy(playerJet.position).add(new THREE.Vector3(0, -0.25, -1.3));
        scene.add(mGroup);

        let target = null;
        let bestD = Infinity;
        for (const e of enemies) {
          const d = mGroup.position.distanceTo(e.mesh.position);
          if (d < bestD) { bestD = d; target = e; }
        }
        bullets.push({ mesh: mGroup, vel: new THREE.Vector3(0, 0, -48), dmg: 65, homing: true, target });
      };
      fireMissileRef.current = fireMissileNow;

      barrelRollRef.current = () => {
        if (phaseRef.current !== "playing" || rollSpin > 0.05) return;
        rollSpin = Math.PI * 2;
        playSfx("roll", mutedRef.current);
      };

      const launchLevel = (lIdx) => {
        clearAll();
        activeLevelIdx = lIdx;
        const lvl = LEVELS[lIdx] || LEVELS[0];

        // Reset home island and jet on runway for dramatic takeoff
        homeIsland.visible = true;
        homeIsland.position.set(0, 0, -2);
        playerJet.position.set(0, 1.15, 2.5);
        playerJet.rotation.set(0, 0, 0);
        takeoffTimer = 2.2;
        playSfx("takeoff", mutedRef.current);

        for (let i = 0; i < lvl.bases; i += 1) {
          const mesh = createBaseMesh();
          mesh.position.set((i - (lvl.bases - 1) / 2) * 18 + (Math.random() - 0.5) * 4, 0, -38 - i * 16);
          scene.add(mesh);
          enemies.push({
            id: `b-${lIdx}-${i}`, type: "base", label: "BASE CAMP", mesh,
            hp: Math.round(65 * lvl.hpScale), maxHp: Math.round(65 * lvl.hpScale),
            fireCd: (2.2 + Math.random() * 1.4) / lvl.fireRate,
          });
        }
        for (let i = 0; i < lvl.subs; i += 1) {
          const mesh = createSubmarineMesh();
          mesh.position.set((Math.random() - 0.5) * 32, 0.15, -30 - i * 14);
          scene.add(mesh);
          enemies.push({
            id: `s-${lIdx}-${i}`, type: "sub", label: "SUBMARINE", mesh,
            hp: Math.round(50 * lvl.hpScale), maxHp: Math.round(50 * lvl.hpScale),
            phase: Math.random() * 6,
            fireCd: (2.4 + Math.random() * 1.4) / lvl.fireRate,
          });
        }
        for (let i = 0; i < lvl.jets; i += 1) {
          const palette = i % 2 === 0
            ? { primary: "#475569", secondary: "#f59e0b", burnerColor: "#fb923c" }
            : { primary: "#991b1b", secondary: "#e2e8f0", burnerColor: "#f97316" };
          const ej = createFighterJetMesh(palette);
          ej.group.rotation.y = Math.PI;
          ej.group.position.set((Math.random() - 0.5) * 30, 3.8 + Math.random() * 3.5, -36 - i * 10);
          scene.add(ej.group);
          enemies.push({
            id: `j-${lIdx}-${i}`, type: "jet", label: "ENEMY JET", mesh: ej.group,
            hp: Math.round(40 * lvl.hpScale), maxHp: Math.round(40 * lvl.hpScale),
            dir: i % 2 === 0 ? 1 : -1,
            fireCd: (1.7 + Math.random() * 1.4) / lvl.fireRate,
          });
        }
        for (let i = 0; i < (lvl.bombers || 0); i += 1) {
          const bm = createStealthBomberMesh();
          bm.rotation.y = Math.PI;
          bm.position.set(i === 0 ? -7 : 8, 6.4 + i * 1.2, -55 - i * 14);
          scene.add(bm);
          enemies.push({
            id: `bm-${lIdx}-${i}`, type: "bomber", label: "B-2 BOMBER", mesh: bm,
            hp: Math.round(115 * lvl.hpScale), maxHp: Math.round(115 * lvl.hpScale),
            dir: i % 2 === 0 ? 1 : -1,
            fireCd: 1.4 / lvl.fireRate,
          });
        }

        const total = lvl.bases + lvl.subs + lvl.jets + (lvl.bombers || 0);
        setCounts({ total, remaining: total, bases: lvl.bases, subs: lvl.subs, jets: lvl.jets, bombers: lvl.bombers || 0 });
        setRadioMsg(lvl.officerLine);
      };
      launchLevelRef.current = launchLevel;

      const onResize = () => {
        if (!container) return;
        const s = getSize();
        camera.aspect = s.w / s.h;
        camera.updateProjectionMatrix();
        renderer.setSize(s.w, s.h);
      };
      window.addEventListener("resize", onResize);

      let fireCd = 0;
      let smokeCd = 0;
      let contrailCd = 0;
      let hudTimer = 0;
      let raf = 0;
      let last = performance.now();
      const posAttr = oceanGeo.attributes.position;

      const animate = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const tSec = now / 1000;
        const speedMult = phaseRef.current === "takeoff" ? 1.3 : (inputRef.current.turbo ? 1.55 : 1.0);

        if (phaseRef.current !== "idle" && phaseRef.current !== "levelup") {
          oceanTex.offset.y -= dt * 1.15 * speedMult;
        }
        for (let i = 0; i < posAttr.count; i += 1) {
          const ox = posAttr.getX(i);
          const oz = posAttr.getZ(i);
          posAttr.setY(i, Math.sin(ox * 0.2 + tSec * 2.5) * 0.18 + Math.cos(oz * 0.2 + tSec * 2.1) * 0.18);
        }
        posAttr.needsUpdate = true;

        if (phaseRef.current === "playing" || phaseRef.current === "takeoff") {
          if (homeIsland.visible) {
            homeIsland.position.z += 12 * speedMult * dt;
            if (homeIsland.position.z > 40) homeIsland.visible = false;
          }
          sceneryIslands.forEach((isl) => {
            isl.position.z += 12 * speedMult * dt;
            if (isl.position.z > 24) isl.position.z = -160 - Math.random() * 25;
          });
          clouds.forEach((c) => {
            c.position.z += 9.5 * speedMult * dt;
            if (c.position.z > 18) c.position.z = -145;
          });
        }

        const targetFov = phaseRef.current === "takeoff" ? 68 : (inputRef.current.turbo ? 75 : 62);
        camera.fov += (targetFov - camera.fov) * 0.12;
        camera.updateProjectionMatrix();
        player.burners.forEach((b) => {
          const s = (inputRef.current.turbo || phaseRef.current === "takeoff")
            ? 1.65 + Math.sin(tSec * 34) * 0.18
            : 0.9 + Math.sin(tSec * 22) * 0.1;
          b.scale.set(1, s, 1);
        });

        // Runway Takeoff Sequence from Alpha Island
        if (phaseRef.current === "takeoff") {
          takeoffTimer -= dt;
          const progress = 1 - Math.max(0, takeoffTimer) / 2.2;
          playerJet.position.z = THREE.MathUtils.lerp(2.5, 0, Math.min(1, progress * 1.4));
          if (progress > 0.35) {
            const climbP = (progress - 0.35) / 0.65;
            playerJet.position.y = THREE.MathUtils.lerp(1.15, 4.2, climbP);
            playerJet.rotation.x = THREE.MathUtils.lerp(0, 0.28, Math.sin(climbP * Math.PI));
          }
          if (takeoffTimer <= 0) {
            playerJet.position.set(0, 4.2, 0);
            playerJet.rotation.set(0, 0, 0);
            phaseRef.current = "playing";
            setPhase("playing");
          }
        }

        if (phaseRef.current === "playing") {
          const lvl = LEVELS[activeLevelIdx] || LEVELS[0];
          playerJet.position.x = THREE.MathUtils.clamp(playerJet.position.x + inputRef.current.x * 19 * speedMult * dt, -22, 22);
          playerJet.position.y = THREE.MathUtils.clamp(playerJet.position.y + inputRef.current.y * 12 * speedMult * dt, 1.5, 10.5);

          if (rollSpin > 0) {
            const step = Math.min(rollSpin, dt * 11.5);
            rollSpin -= step;
            playerJet.rotation.z += step;
          } else {
            playerJet.rotation.z = THREE.MathUtils.lerp(playerJet.rotation.z, -inputRef.current.x * 0.72, 0.16);
          }
          playerJet.rotation.x = THREE.MathUtils.lerp(playerJet.rotation.x, inputRef.current.y * 0.4, 0.16);

          statsRef.current.fuel = Math.max(12, statsRef.current.fuel - dt * (inputRef.current.turbo ? 1.35 : 0.35));

          contrailCd -= dt;
          if (contrailCd <= 0) {
            contrailCd = inputRef.current.turbo ? 0.025 : 0.05;
            [-1.72, 1.72].forEach((wx) => {
              const offset = new THREE.Vector3(wx, 0.02, 0.95).applyEuler(playerJet.rotation);
              const dot = new THREE.Mesh(
                new THREE.SphereGeometry(0.085, 6, 6),
                new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55 })
              );
              dot.position.copy(playerJet.position).add(offset);
              scene.add(dot);
              contrails.push({ mesh: dot, age: 0 });
            });
          }

          fireCd = Math.max(0, fireCd - dt);
          if (inputRef.current.firing && fireCd <= 0) {
            fireCd = 0.095;
            playSfx("cannon", mutedRef.current);
            [-0.95, 0.95].forEach((wx) => {
              const bMesh = new THREE.Mesh(
                new THREE.BoxGeometry(0.09, 0.09, 0.95),
                new THREE.MeshBasicMaterial({ color: "#facc15" })
              );
              bMesh.position.copy(playerJet.position).add(new THREE.Vector3(wx, -0.04, -1.35));
              scene.add(bMesh);
              bullets.push({ mesh: bMesh, vel: new THREE.Vector3(0, 0, -72), dmg: 12, homing: false });
            });
          }

          smokeCd = Math.max(0, smokeCd - dt);
          for (let i = bullets.length - 1; i >= 0; i -= 1) {
            const b = bullets[i];
            if (b.homing) {
              const tgt = b.target && enemies.includes(b.target) ? b.target : enemies[0];
              if (tgt) {
                const dir = tgt.mesh.position.clone().add(new THREE.Vector3(0, 0.35, 0)).sub(b.mesh.position).normalize();
                b.vel.copy(dir.multiplyScalar(50));
                b.mesh.lookAt(tgt.mesh.position);
              }
              if (smokeCd <= 0) {
                const sm = new THREE.Mesh(
                  new THREE.SphereGeometry(0.2, 6, 6),
                  new THREE.MeshBasicMaterial({ color: "#f8fafc", transparent: true, opacity: 0.78 })
                );
                sm.position.copy(b.mesh.position);
                scene.add(sm);
                smokeParticles.push({ mesh: sm, age: 0 });
              }
            }
            b.mesh.position.addScaledVector(b.vel, dt);

            let hit = false;
            for (let j = enemies.length - 1; j >= 0; j -= 1) {
              const e = enemies[j];
              const radius = e.type === "bomber" ? 3.2 : e.type === "base" ? 2.8 : e.type === "sub" ? 2.2 : 1.9;
              if (b.mesh.position.distanceTo(e.mesh.position) < radius) {
                hit = true;
                e.hp -= b.dmg;
                spawnExplosion(b.mesh.position, b.homing ? 1.65 : 0.7);
                if (e.hp <= 0) {
                  spawnExplosion(e.mesh.position, e.type === "bomber" ? 3.4 : 2.6);
                  scene.remove(e.mesh);
                  enemies.splice(j, 1);
                  const pts = e.type === "bomber" ? 650 : e.type === "base" ? 350 : e.type === "sub" ? 300 : 220;
                  statsRef.current.score += pts;
                  if (e.type === "base") statsRef.current.basesDestroyed += 1;
                  if (e.type === "sub") statsRef.current.subsSunk += 1;
                  setScore(statsRef.current.score);
                }
                break;
              }
            }
            if (hit || b.mesh.position.z < -120 || b.mesh.position.y < -1) {
              scene.remove(b.mesh);
              bullets.splice(i, 1);
            }
          }
          if (smokeCd <= 0) smokeCd = 0.025;

          const dmgScale = difficulty === "hard" ? 14 : difficulty === "easy" ? 5 : 9;
          for (const e of enemies) {
            if (e.type === "sub") {
              e.phase += dt * 1.25 * lvl.enemySpeed;
              e.mesh.position.y = Math.sin(e.phase) > -0.35 ? 0.15 : -0.7;
              e.mesh.position.z += 1.5 * lvl.enemySpeed * dt;
              if (e.mesh.position.z > -10) e.mesh.position.z = -54;
            } else if (e.type === "jet" || e.type === "bomber") {
              const spd = (e.type === "bomber" ? 4.5 : 8.2) * lvl.enemySpeed;
              e.mesh.position.x += e.dir * spd * dt;
              e.mesh.rotation.z = THREE.MathUtils.lerp(e.mesh.rotation.z, e.dir * 0.45, 0.08);
              if (Math.abs(e.mesh.position.x) > 21) e.dir *= -1;
              e.mesh.position.z += (e.type === "bomber" ? 2.1 : 3.4) * lvl.enemySpeed * dt;
              if (e.mesh.position.z > -9) e.mesh.position.z = -58;
            }
            e.fireCd -= dt;
            if (e.fireCd <= 0 && (e.type !== "sub" || e.mesh.position.y > 0)) {
              e.fireCd = ((difficulty === "hard" ? 1.5 : 2.5) + Math.random() * 1.4) / lvl.fireRate;
              const sMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshBasicMaterial({ color: "#ef4444" }));
              sMesh.position.copy(e.mesh.position).add(new THREE.Vector3(0, 0.5, 0));
              const dir = playerJet.position.clone().sub(sMesh.position).normalize();
              scene.add(sMesh);
              enemyShots.push({ mesh: sMesh, vel: dir.multiplyScalar(21 * lvl.enemySpeed), dmg: dmgScale });
            }
          }

          for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
            const s = enemyShots[i];
            s.mesh.position.addScaledVector(s.vel, dt);
            if (s.mesh.position.distanceTo(playerJet.position) < 1.15) {
              if (rollSpin <= 0.1) {
                spawnExplosion(playerJet.position, 1.3);
                statsRef.current.hp = Math.max(0, statsRef.current.hp - s.dmg);
                setHp(statsRef.current.hp);
              }
              scene.remove(s.mesh);
              enemyShots.splice(i, 1);
              if (statsRef.current.hp <= 0) finishCampaign(false);
              continue;
            }
            if (s.mesh.position.z > 10 || s.mesh.position.y < -1) {
              scene.remove(s.mesh);
              enemyShots.splice(i, 1);
            }
          }

          hudTimer += dt;
          if (hudTimer >= 0.05) {
            hudTimer = 0;
            let nearestId = null;
            let bestDist = Infinity;
            enemies.forEach((e) => {
              const d = e.mesh.position.distanceTo(playerJet.position);
              if (d < bestDist) { bestDist = d; nearestId = e.id; }
            });

            const targets = enemies.map((e) => {
              const p = e.mesh.position.clone().add(new THREE.Vector3(0, 0.85, 0)).project(camera);
              const distM = Math.round(e.mesh.position.distanceTo(playerJet.position) * 18);
              return {
                id: e.id,
                label: e.label,
                isLocked: e.id === nearestId,
                distM,
                hpPct: Math.max(0, Math.round((e.hp / e.maxHp) * 100)),
                x: (p.x * 0.5 + 0.5) * 100,
                y: (-p.y * 0.5 + 0.5) * 100,
                visible: p.z < 1 && p.x >= -0.95 && p.x <= 0.95 && p.y >= -0.95 && p.y <= 0.95,
              };
            }).filter((t) => t.visible);

            const radar = enemies.map((e) => ({
              id: e.id,
              type: e.type,
              rx: THREE.MathUtils.clamp(((e.mesh.position.x - playerJet.position.x) / 55) * 50 + 50, 8, 92),
              ry: THREE.MathUtils.clamp((e.mesh.position.z / -75) * 80 + 10, 8, 92),
            }));

            setFuel(Math.round(statsRef.current.fuel));
            setHudData({
              roll: playerJet.rotation.z * 57.3,
              pitch: playerJet.rotation.x * 57.3,
              speedKts: Math.round(540 * speedMult + Math.sin(tSec * 3) * 12),
              targets,
              radar,
            });
            const mTotal = lvl.bases + lvl.subs + lvl.jets + (lvl.bombers || 0);
            setCounts({
              total: mTotal,
              remaining: enemies.length,
              bases: enemies.filter((e) => e.type === "base").length,
              subs: enemies.filter((e) => e.type === "sub").length,
              jets: enemies.filter((e) => e.type === "jet").length,
              bombers: enemies.filter((e) => e.type === "bomber").length,
            });
          }

          if (enemies.length === 0 && phaseRef.current === "playing") {
            statsRef.current.missionsCleared += 1;
            statsRef.current.score += 500 * (activeLevelIdx + 1);
            setScore(statsRef.current.score);
            if (activeLevelIdx + 1 < LEVELS.length) {
              const nextIdx = activeLevelIdx + 1;
              setLevelIdx(nextIdx);
              statsRef.current.hp = Math.min(100, statsRef.current.hp + 45);
              statsRef.current.fuel = 100;
              statsRef.current.missiles += 8;
              setHp(statsRef.current.hp);
              setFuel(100);
              setMissiles(statsRef.current.missiles);
              setRadioMsg(LEVELS[nextIdx].officerLine);
              phaseRef.current = "levelup";
              setPhase("levelup");
            } else {
              finishCampaign(true);
            }
          }
        }

        for (let i = contrails.length - 1; i >= 0; i -= 1) {
          const c = contrails[i];
          c.age += dt;
          c.mesh.position.z += 12 * speedMult * dt;
          c.mesh.material.opacity = Math.max(0, 0.55 - c.age * 1.1);
          c.mesh.scale.setScalar(1 + c.age * 2.2);
          if (c.age > 0.5) { scene.remove(c.mesh); contrails.splice(i, 1); }
        }
        for (let i = smokeParticles.length - 1; i >= 0; i -= 1) {
          const s = smokeParticles[i];
          s.age += dt;
          s.mesh.scale.setScalar(1 + s.age * 3.5);
          s.mesh.material.opacity = Math.max(0, 0.78 - s.age * 1.3);
          if (s.age > 0.6) { scene.remove(s.mesh); smokeParticles.splice(i, 1); }
        }
        for (let i = explosions.length - 1; i >= 0; i -= 1) {
          const ex = explosions[i];
          ex.age += dt;
          if (ex.kind === "ring") {
            ex.mesh.scale.setScalar(1 + ex.age * 11);
            ex.mesh.material.opacity = Math.max(0, 0.85 - ex.age * 2.1);
          } else {
            ex.mesh.scale.setScalar(1 + ex.age * 5.2);
            ex.mesh.material.opacity = Math.max(0, 0.95 - ex.age * 2.2);
          }
          if (ex.age > 0.45) { scene.remove(ex.mesh); explosions.splice(i, 1); }
        }

        shakePower = Math.max(0, shakePower - dt * 1.6);
        const sx = (Math.random() - 0.5) * shakePower;
        const sy = (Math.random() - 0.5) * shakePower;
        camera.position.x = THREE.MathUtils.lerp(camera.position.x, playerJet.position.x * 0.72, 0.12) + sx;
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, playerJet.position.y + 1.85, 0.12) + sy;
        camera.position.z = 6.2;
        camera.lookAt(playerJet.position.x * 0.45, playerJet.position.y + 0.35, -24);

        renderer.render(scene, camera);
        raf = requestAnimationFrame(animate);
      };
      raf = requestAnimationFrame(animate);

      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        clearAll();
        renderer.dispose();
        if (domElementExists(container, renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
      };
    } catch (err) {
      queueMicrotask(() => setWebglError(err?.message || "3D WebGL viewport unavailable on this device."));
      return undefined;
    }
  }, [difficulty, finishCampaign]);

  const startCampaign = useCallback(() => {
    beginGameRun();
    startedAtRef.current = performance.now();
    statsRef.current = { basesDestroyed: 0, subsSunk: 0, missionsCleared: 0, score: 0, hp: 100, fuel: 100, missiles: 14 };
    setLevelIdx(0);
    setHp(100);
    setFuel(100);
    setMissiles(14);
    setScore(0);
    setTurbo(false);
    inputRef.current = { x: 0, y: 0, firing: false, turbo: false };
    setStickKnob({ x: 0, y: 0 });
    phaseRef.current = "takeoff";
    setPhase("takeoff");
    launchLevelRef.current?.(0);
  }, [beginGameRun]);

  const launchNextLevel = useCallback(() => {
    inputRef.current = { x: 0, y: 0, firing: false, turbo: false };
    setStickKnob({ x: 0, y: 0 });
    phaseRef.current = "takeoff";
    setPhase("takeoff");
    launchLevelRef.current?.(levelIdx);
  }, [levelIdx]);

  useEffect(() => {
    const down = (e) => {
      if (phaseRef.current !== "playing") return;
      if (e.code === "ArrowLeft" || e.code === "KeyA") inputRef.current.x = -1;
      if (e.code === "ArrowRight" || e.code === "KeyD") inputRef.current.x = 1;
      if (e.code === "ArrowUp" || e.code === "KeyW") inputRef.current.y = 1;
      if (e.code === "ArrowDown" || e.code === "KeyS") inputRef.current.y = -1;
      if (e.code === "Space") { e.preventDefault(); inputRef.current.firing = true; }
      if (e.code === "KeyM") { e.preventDefault(); fireMissileRef.current?.(); }
      if (e.code === "KeyE") { e.preventDefault(); barrelRollRef.current?.(); }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") { inputRef.current.turbo = true; setTurbo(true); }
    };
    const up = (e) => {
      if (e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "ArrowRight" || e.code === "KeyD") inputRef.current.x = 0;
      if (e.code === "ArrowUp" || e.code === "KeyW" || e.code === "ArrowDown" || e.code === "KeyS") inputRef.current.y = 0;
      if (e.code === "Space") inputRef.current.firing = false;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") { inputRef.current.turbo = false; setTurbo(false); }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const stickBaseRef = useRef(null);
  const stickActiveRef = useRef(false);
  const updateStick = (clientX, clientY) => {
    const el = stickBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    inputRef.current.x = THREE.MathUtils.clamp(dx / maxR, -1, 1);
    inputRef.current.y = THREE.MathUtils.clamp(-dy / maxR, -1, 1);
    setStickKnob({ x: dx, y: dy });
  };
  const releaseStick = () => {
    stickActiveRef.current = false;
    inputRef.current.x = 0;
    inputRef.current.y = 0;
    setStickKnob({ x: 0, y: 0 });
  };

  const toggleFullscreen = () => {
    const el = viewportRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const currentLevel = LEVELS[levelIdx] || LEVELS[0];
  const destroyedCount = Math.max(0, counts.total - counts.remaining);

  return (
    <GameShell
      game={game}
      actions={
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <Button size="small" variant="secondary" onClick={toggleFullscreen}>
            {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          </Button>
          <Button size="small" variant="secondary" onClick={() => setMuted((m) => !m)}>
            {muted ? "Unmute SFX" : "Mute SFX"}
          </Button>
          <DifficultySelector value={difficulty} onChange={setDifficulty} disabled={phase === "playing" || phase === "takeoff"} />
        </div>
      }
    >
      <GameStats items={[
        { label: currentLevel.name, value: `Jets:${counts.jets} Bombers:${counts.bombers} Subs:${counts.subs} Bases:${counts.bases}` },
        { label: "Hull HP", value: `${hp}%` },
        { label: "Homing Missiles", value: missiles },
        { label: "Score", value: score },
      ]} />

      <div className="stack" style={{ marginTop: "12px" }}>
        {/* Live Commanding Officer Radio Comms Strip */}
        <div className="card" style={{ padding: "10px 14px", background: "#0f172a", color: "#e2e8f0", borderColor: "#1e293b", display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: "36px", height: "36px", borderRadius: "50%", flexShrink: 0,
            background: "linear-gradient(135deg, #0284c7, #1d4ed8)",
            display: "grid", placeItems: "center", fontWeight: 800, fontSize: "13px", color: "#fff",
            border: "2px solid #38bdf8",
          }}>
            HQ
          </div>
          <div style={{ fontSize: "13px", lineHeight: 1.4 }}>
            <strong style={{ color: "#38bdf8" }}>CDR. VANCE · {currentLevel.name}:</strong> {radioMsg}
          </div>
        </div>

        {/* 3D Viewport + Officer Briefing + Takeoff + Combat HUD + Mobile Touch Joystick */}
        <div
          ref={viewportRef}
          style={{
            position: "relative",
            width: "100%",
            height: isFullscreen ? "100vh" : "clamp(420px, 62vh, 560px)",
            borderRadius: isFullscreen ? 0 : "14px",
            overflow: "hidden",
            touchAction: "none",
            userSelect: "none",
            WebkitUserSelect: "none",
            background: "#0ea5e9",
            boxShadow: "0 18px 42px rgba(15, 23, 42, 0.25)",
          }}
        >
          {webglError ? (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "#0f172a", color: "#fff", padding: "24px", textAlign: "center" }}>
              <div>
                <h3>3D Graphics Unavailable</h3>
                <p style={{ color: "#94a3b8" }}>{webglError}</p>
              </div>
            </div>
          ) : (
            <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
          )}

          {/* Commanding Officer Briefing Overlay (Idle OR Level-Up) */}
          {(phase === "idle" || phase === "levelup") && (
            <div style={{
              position: "absolute", inset: 0, display: "grid", placeItems: "center",
              background: "linear-gradient(180deg, rgba(15,23,42,0.35) 0%, rgba(15,23,42,0.78) 100%)",
              padding: "16px", color: "#fff",
            }}>
              <div style={{
                width: "min(460px, 100%)", background: "rgba(15, 23, 42, 0.9)",
                padding: "20px", borderRadius: "16px", border: "1px solid rgba(56, 189, 248, 0.35)",
                backdropFilter: "blur(10px)",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "10px" }}>
                  <div style={{
                    width: "48px", height: "48px", borderRadius: "12px",
                    background: "linear-gradient(135deg, #2563eb, #0ea5e9)",
                    display: "grid", placeItems: "center", fontWeight: 900, fontSize: "16px",
                    border: "2px solid #7dd3fc",
                  }}>
                    CDR
                  </div>
                  <div>
                    <div style={{ fontSize: "11px", fontWeight: 800, color: "#38bdf8", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                      {phase === "levelup" ? "LEVEL CLEARED — NEXT ORDERS" : "AIR FORCE COMMAND BRIEFING"}
                    </div>
                    <h3 style={{ margin: "2px 0 0", fontSize: "18px" }}>{currentLevel.name}</h3>
                  </div>
                </div>

                <p style={{ margin: "0 0 12px", fontSize: "13.5px", color: "#e2e8f0", lineHeight: 1.5, background: "rgba(30, 41, 59, 0.7)", padding: "10px 12px", borderRadius: "10px", borderLeft: "3px solid #38bdf8" }}>
                  &ldquo;{currentLevel.officerLine}&rdquo;
                </p>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px", marginBottom: "14px", textAlign: "center", fontSize: "11px" }}>
                  <div style={{ background: "rgba(30,41,59,0.7)", padding: "6px", borderRadius: "8px" }}>
                    <div style={{ color: "#f87171", fontWeight: 800 }}>{currentLevel.jets}</div>
                    <div style={{ color: "#94a3b8" }}>Jets</div>
                  </div>
                  <div style={{ background: "rgba(30,41,59,0.7)", padding: "6px", borderRadius: "8px" }}>
                    <div style={{ color: "#facc15", fontWeight: 800 }}>{currentLevel.bases}</div>
                    <div style={{ color: "#94a3b8" }}>Bases</div>
                  </div>
                  <div style={{ background: "rgba(30,41,59,0.7)", padding: "6px", borderRadius: "8px" }}>
                    <div style={{ color: "#22d3ee", fontWeight: 800 }}>{currentLevel.subs}</div>
                    <div style={{ color: "#94a3b8" }}>Subs</div>
                  </div>
                  <div style={{ background: "rgba(30,41,59,0.7)", padding: "6px", borderRadius: "8px" }}>
                    <div style={{ color: "#c084fc", fontWeight: 800 }}>{currentLevel.bombers}</div>
                    <div style={{ color: "#94a3b8" }}>Bombers</div>
                  </div>
                </div>

                <Button style={{ width: "100%" }} onClick={phase === "levelup" ? launchNextLevel : startCampaign}>
                  {phase === "levelup" ? `Scramble Jet — Launch Level ${currentLevel.id}` : "Take Off From Alpha Island"}
                </Button>
              </div>
            </div>
          )}

          {/* Runway Takeoff Banner */}
          {phase === "takeoff" && (
            <div style={{
              position: "absolute", top: "20px", left: "50%", transform: "translateX(-50%)",
              background: "rgba(15,23,42,0.82)", color: "#38bdf8", padding: "8px 18px",
              borderRadius: "999px", fontSize: "13px", fontWeight: 800, border: "1px solid rgba(56,189,248,0.4)",
              letterSpacing: "0.06em",
            }}>
              ALPHA ISLAND RUNWAY — AFTERBURNER TAKEOFF!
            </div>
          )}

          {/* Active Combat HUD + Virtual Joystick + Action Buttons */}
          {phase === "playing" && (
            <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
              {/* Top-Left Radar + Fuel + Hull + Level Objective */}
              <div style={{ position: "absolute", top: "12px", left: "12px", display: "flex", alignItems: "flex-start", gap: "10px" }}>
                <div style={{
                  position: "relative", width: "74px", height: "74px", borderRadius: "50%",
                  border: "2px solid rgba(56, 189, 248, 0.8)",
                  background: "radial-gradient(circle, rgba(15,23,42,0.85) 0%, rgba(15,23,42,0.65) 100%)",
                  boxShadow: "0 0 12px rgba(14,165,233,0.35)",
                  overflow: "hidden",
                }}>
                  <div style={{ position: "absolute", inset: "22%", borderRadius: "50%", border: "1px solid rgba(56,189,248,0.28)" }} />
                  <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: "1px", background: "rgba(56,189,248,0.25)" }} />
                  <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: "1px", background: "rgba(56,189,248,0.25)" }} />
                  {hudData.radar.map((r) => (
                    <span key={r.id} style={{
                      position: "absolute", left: `${r.rx}%`, top: `${100 - r.ry}%`,
                      width: r.type === "bomber" ? "7px" : "5px",
                      height: r.type === "bomber" ? "7px" : "5px",
                      borderRadius: "50%",
                      background: r.type === "base" ? "#facc15" : r.type === "sub" ? "#22d3ee" : "#ef4444",
                      transform: "translate(-50%, -50%)",
                    }} />
                  ))}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ background: "rgba(15,23,42,0.75)", padding: "5px 9px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.14)", minWidth: "130px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", fontWeight: 700, color: "#e2e8f0", marginBottom: "3px" }}>
                      <span>FUEL</span><span>{fuel}%</span>
                    </div>
                    <div style={{ height: "5px", background: "#1e293b", borderRadius: "99px", overflow: "hidden" }}>
                      <div style={{ width: `${fuel}%`, height: "100%", background: "linear-gradient(90deg, #22c55e, #84cc16)" }} />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", fontWeight: 700, color: "#e2e8f0", margin: "5px 0 3px" }}>
                      <span>HULL</span><span>{hp}%</span>
                    </div>
                    <div style={{ height: "5px", background: "#1e293b", borderRadius: "99px", overflow: "hidden" }}>
                      <div style={{ width: `${hp}%`, height: "100%", background: hp > 40 ? "#38bdf8" : "#ef4444" }} />
                    </div>
                  </div>

                  <div style={{
                    display: "inline-flex", alignItems: "center", gap: "6px",
                    background: "rgba(15,23,42,0.8)", color: "#fff",
                    padding: "4px 10px", borderRadius: "999px", fontSize: "11px", fontWeight: 700,
                    border: "1px solid rgba(255,255,255,0.16)",
                  }}>
                    <span style={{ color: "#facc15" }}>{destroyedCount}/{counts.total}</span>
                    <span>LVL {currentLevel.id} · Destroy</span>
                  </div>
                </div>
              </div>

              {/* Top-Right Speed & Missiles */}
              <div style={{
                position: "absolute", top: "12px", right: "12px",
                background: "rgba(15,23,42,0.75)", color: "#e2e8f0",
                padding: "6px 10px", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.15)",
                fontSize: "11px", fontWeight: 700, textAlign: "right",
              }}>
                <div style={{ color: turbo ? "#f97316" : "#38bdf8" }}>{hudData.speedKts} KTS</div>
                <div style={{ fontSize: "10px", color: "#94a3b8" }}>MISSILES: {missiles}</div>
              </div>

              {/* Center Horizon Crosshair */}
              <div style={{
                position: "absolute", left: "50%", top: "48%", width: "92px", height: "2px",
                background: "rgba(255, 255, 255, 0.55)",
                transform: `translate(-50%, -50%) rotate(${hudData.roll}deg)`,
              }}>
                <div style={{ position: "absolute", left: "50%", top: "50%", width: "8px", height: "8px", borderRadius: "50%", border: "1.5px solid #38bdf8", transform: "translate(-50%, -50%)" }} />
              </div>

              {/* 3D Target Lock-On Reticles */}
              {hudData.targets.map((t) => (
                <div key={t.id} style={{
                  position: "absolute", left: `${t.x}%`, top: `${t.y}%`,
                  transform: "translate(-50%, -50%)",
                  display: "flex", flexDirection: "column", alignItems: "center", gap: "2px",
                }}>
                  <div style={{
                    width: t.isLocked ? "28px" : "20px",
                    height: t.isLocked ? "28px" : "20px",
                    border: `2px solid ${t.isLocked ? "#ef4444" : "#facc15"}`,
                    transform: "rotate(45deg)",
                    boxShadow: t.isLocked ? "0 0 12px rgba(239,68,68,0.85)" : "none",
                  }} />
                  <span style={{
                    fontSize: "9px", fontWeight: 800,
                    color: t.isLocked ? "#fecaca" : "#fef08a",
                    background: "rgba(15,23,42,0.72)", padding: "1px 5px", borderRadius: "4px", whiteSpace: "nowrap",
                  }}>
                    {t.isLocked ? "LOCK " : ""}{t.label} · {t.distM}m · {t.hpPct}%
                  </span>
                </div>
              ))}

              {/* Bottom-Left Mobile/Desktop Virtual Analog Joystick */}
              <div
                ref={stickBaseRef}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  stickActiveRef.current = true;
                  updateStick(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (!stickActiveRef.current) return;
                  updateStick(e.clientX, e.clientY);
                }}
                onPointerUp={releaseStick}
                onPointerCancel={releaseStick}
                style={{
                  pointerEvents: "auto",
                  position: "absolute", bottom: "16px", left: "16px",
                  width: "108px", height: "108px", borderRadius: "50%",
                  background: "rgba(15, 23, 42, 0.45)",
                  border: "2px solid rgba(255, 255, 255, 0.42)",
                  backdropFilter: "blur(4px)",
                  display: "grid", placeItems: "center",
                  touchAction: "none", cursor: "grab",
                }}
              >
                <div style={{
                  width: "46px", height: "46px", borderRadius: "50%",
                  background: "radial-gradient(circle at 35% 35%, #f8fafc, #94a3b8)",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.45)",
                  transform: `translate(${stickKnob.x}px, ${stickKnob.y}px)`,
                }} />
              </div>

              {/* Bottom-Right Mobile/Desktop Touch Combat Buttons */}
              <div style={{
                pointerEvents: "auto",
                position: "absolute", bottom: "16px", right: "16px",
                display: "grid", gridTemplateColumns: "repeat(2, auto)", gap: "8px", alignItems: "end",
              }}>
                <button
                  type="button"
                  onPointerDown={(e) => { e.preventDefault(); inputRef.current.turbo = true; setTurbo(true); }}
                  onPointerUp={() => { inputRef.current.turbo = false; setTurbo(false); }}
                  onPointerLeave={() => { inputRef.current.turbo = false; setTurbo(false); }}
                  onPointerCancel={() => { inputRef.current.turbo = false; setTurbo(false); }}
                  style={{
                    width: "54px", height: "54px", borderRadius: "50%",
                    border: "2px solid rgba(255,255,255,0.45)",
                    background: turbo ? "#f97316" : "rgba(15,23,42,0.7)",
                    color: "#fff", fontSize: "10px", fontWeight: 800, cursor: "pointer",
                  }}
                >
                  BOOST
                </button>
                <button
                  type="button"
                  onClick={() => barrelRollRef.current?.()}
                  style={{
                    width: "54px", height: "54px", borderRadius: "50%",
                    border: "2px solid rgba(255,255,255,0.45)",
                    background: "rgba(15,23,42,0.7)",
                    color: "#38bdf8", fontSize: "10px", fontWeight: 800, cursor: "pointer",
                  }}
                >
                  ROLL
                </button>
                <button
                  type="button"
                  disabled={missiles <= 0}
                  onClick={() => fireMissileRef.current?.()}
                  style={{
                    width: "64px", height: "64px", borderRadius: "50%",
                    border: "2px solid #fca5a5",
                    background: missiles > 0 ? "rgba(220, 38, 38, 0.88)" : "rgba(71, 85, 105, 0.6)",
                    color: "#fff", fontSize: "10px", fontWeight: 800, cursor: missiles > 0 ? "pointer" : "not-allowed",
                  }}
                >
                  MISSILE
                  <div style={{ fontSize: "11px" }}>({missiles})</div>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => { e.preventDefault(); inputRef.current.firing = true; }}
                  onPointerUp={() => { inputRef.current.firing = false; }}
                  onPointerLeave={() => { inputRef.current.firing = false; }}
                  onPointerCancel={() => { inputRef.current.firing = false; }}
                  style={{
                    width: "72px", height: "72px", borderRadius: "50%",
                    border: "2.5px solid #fde047",
                    background: "rgba(234, 179, 8, 0.92)",
                    color: "#0f172a", fontSize: "11px", fontWeight: 900, cursor: "pointer",
                    boxShadow: "0 0 18px rgba(234, 179, 8, 0.45)",
                  }}
                >
                  FIRE
                </button>
              </div>
            </div>
          )}
        </div>

        {phase === "finished" && (
          <GameResultPanel
            title={hp > 0 ? "Campaign Victory!" : "Jet Destroyed"}
            score={score}
            durationMs={durationMs}
            metrics={[
              { label: "Levels Cleared", value: summaryMetrics.missionsCleared },
              { label: "Bases Destroyed", value: summaryMetrics.basesDestroyed },
              { label: "Submarines Sunk", value: summaryMetrics.subsSunk },
            ]}
            onReplay={startCampaign}
          />
        )}
      </div>
    </GameShell>
  );
}

export default SkyStrikeGamePage;
