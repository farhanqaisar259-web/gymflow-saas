import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";

const MISSIONS = [
  { id: 1, name: "Op 1: Coastal Strike", bases: 2, subs: 2, jets: 2, briefing: "Destroy 2 coastal radar bases, 2 submarines, and 2 patrol jets." },
  { id: 2, name: "Op 2: Sub Hunter", bases: 2, subs: 3, jets: 3, briefing: "Sink 3 enemy submarines, 2 SAM bases, and 3 enemy interceptors." },
  { id: 3, name: "Op 3: Iron Storm", bases: 3, subs: 3, jets: 5, briefing: "Final assault: wipe out 3 island fortresses, 3 subs, and 5 jets." },
];

// Procedural Canvas Textures for realistic PBR surfaces
function makeStealthTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#475569";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(128, 128, 128, 128);
  ctx.strokeStyle = "#1e293b";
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
  grad.addColorStop(0, "#0369a1");
  grad.addColorStop(0.5, "#0284c7");
  grad.addColorStop(1, "#075985");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(186, 230, 253, 0.18)";
  ctx.lineWidth = 2;
  for (let y = 8; y < 256; y += 18) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + Math.sin(x * 0.1 + y) * 3;
      if (x === 0) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}

// Lightweight Web Audio SFX (no external MP3 needed)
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
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now); osc.stop(now + 0.065);
    } else if (type === "missile") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.28);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now); osc.stop(now + 0.29);
    } else if (type === "boom") {
      osc.type = "square";
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.35);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now); osc.stop(now + 0.36);
    }
  } catch {
    // ignore audio policy block
  }
}

function createJetMesh(tex, tint = "#64748b", glow = "#38bdf8") {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: tint, map: tex, metalness: 0.75, roughness: 0.26 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.85, roughness: 0.25 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: "#0ea5e9", metalness: 0.1, roughness: 0.05, clearcoat: 1, opacity: 0.85, transparent: true });
  const glowMat = new THREE.MeshBasicMaterial({ color: glow });

  const body = new THREE.Mesh(new THREE.ConeGeometry(0.26, 2.8, 14), hullMat);
  body.rotation.x = -Math.PI / 2;
  body.castShadow = true;
  g.add(body);

  const intakes = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 1.3), darkMat);
  intakes.position.set(0, -0.04, 0.25);
  g.add(intakes);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), glassMat);
  canopy.scale.set(0.85, 0.7, 2.3);
  canopy.position.set(0, 0.16, -0.4);
  g.add(canopy);

  // Swept delta wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.5);
  wingShape.lineTo(1.55, 0.45);
  wingShape.lineTo(1.55, 0.85);
  wingShape.lineTo(0.2, 0.75);
  wingShape.lineTo(-0.2, 0.75);
  wingShape.lineTo(-1.55, 0.85);
  wingShape.lineTo(-1.55, 0.45);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.05, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, 0.02, 0.1);
  wings.castShadow = true;
  g.add(wings);

  const finL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.52, 0.48), darkMat);
  finL.position.set(-0.32, 0.28, 1.0);
  finL.rotation.z = 0.28;
  const finR = finL.clone();
  finR.position.x = 0.32;
  finR.rotation.z = -0.28;
  g.add(finL, finR);

  const burnerL = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.65, 12), glowMat);
  burnerL.rotation.x = Math.PI / 2;
  burnerL.position.set(-0.18, 0, 1.55);
  const burnerR = burnerL.clone();
  burnerR.position.x = 0.18;
  g.add(burnerL, burnerR);

  return { group: g, burners: [burnerL, burnerR] };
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
    new THREE.RingGeometry(0.75, 1.25, 28),
    new THREE.MeshBasicMaterial({ color: "#bae6fd", transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.y = 0.08;
  g.add(wake);
  return g;
}

function createBaseMesh() {
  const g = new THREE.Group();
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.8, 0.85, 12),
    new THREE.MeshStandardMaterial({ color: "#57534e", roughness: 0.88 })
  );
  island.position.y = 0.25;
  g.add(island);

  const bunker = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.85, 1.4),
    new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.55, roughness: 0.38 })
  );
  bunker.position.set(-0.4, 0.9, 0);
  g.add(bunker);

  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.12, 0.45, 14),
    new THREE.MeshStandardMaterial({ color: "#e2e8f0", metalness: 0.8 })
  );
  dish.position.set(-0.4, 1.55, 0);
  dish.rotation.x = 0.5;
  g.add(dish);

  const depot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 1.05, 16),
    new THREE.MeshStandardMaterial({ color: "#dc2626", metalness: 0.35, roughness: 0.4 })
  );
  depot.position.set(0.85, 0.95, 0.35);
  g.add(depot);
  return g;
}

function SkyStrikeGamePage() {
  const game = findGame("sky-strike");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [phase, setPhase] = useState("idle");
  const [missionIdx, setMissionIdx] = useState(0);
  const [hp, setHp] = useState(100);
  const [missiles, setMissiles] = useState(12);
  const [score, setScore] = useState(0);
  const [muted, setMuted] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [counts, setCounts] = useState({ bases: 2, subs: 2, jets: 2 });
  const [banner, setBanner] = useState(MISSIONS[0].briefing);
  const [hudData, setHudData] = useState({ roll: 0, pitch: 0, targets: [], radar: [] });
  const [durationMs, setDurationMs] = useState(0);

  const mountRef = useRef(null);
  const inputRef = useRef({ x: 0, y: 0, firing: false, turbo: false });
  const fireMissileRef = useRef(null);
  const spawnMissionRef = useRef(null);
  const mutedRef = useRef(false);
  mutedRef.current = muted;
  const phaseRef = useRef("idle");
  phaseRef.current = phase;
  const startedAtRef = useRef(0);
  const statsRef = useRef({ basesDestroyed: 0, subsSunk: 0, missionsCleared: 0, score: 0, hp: 100, missiles: 12 });

  const finishCampaign = useCallback((won) => {
    const elapsed = Math.max(1000, Math.round(performance.now() - startedAtRef.current));
    setDurationMs(elapsed);
    setPhase("finished");
    setBanner(won ? "ALL MISSIONS ACCOMPLISHED — ACE PILOT!" : "JET SHOT DOWN — MISSION FAILED");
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
    if (!container) return;
    const w = container.clientWidth || 680;
    const h = 390;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b192e");
    scene.fog = new THREE.FogExp2("#102a49", 0.013);

    const camera = new THREE.PerspectiveCamera(60, w / h, 0.2, 180);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    const stealthTex = makeStealthTexture();
    const oceanTex = makeOceanTexture();

    scene.add(new THREE.HemisphereLight("#bae6fd", "#0f172a", 1.0));
    const sun = new THREE.DirectionalLight("#fde68a", 3.0);
    sun.position.set(20, 30, -35);
    sun.castShadow = true;
    scene.add(sun);

    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(5, 24, 24),
      new THREE.MeshBasicMaterial({ color: "#fef08a" })
    );
    sunDisc.position.set(24, 22, -95);
    scene.add(sunDisc);

    const oceanGeo = new THREE.PlaneGeometry(220, 220, 48, 48);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      map: oceanTex,
      metalness: 0.78,
      roughness: 0.18,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.receiveShadow = true;
    scene.add(ocean);

    const cloudMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.95, transparent: true, opacity: 0.72 });
    const clouds = [];
    for (let i = 0; i < 20; i += 1) {
      const c = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0 + Math.random() * 1.5, 1), cloudMat);
      c.scale.set(2.4, 0.65, 1.5);
      c.position.set((Math.random() - 0.5) * 100, 9 + Math.random() * 6, -Math.random() * 105);
      scene.add(c);
      clouds.push(c);
    }

    const player = createJetMesh(stealthTex, "#94a3b8", "#38bdf8");
    const playerJet = player.group;
    playerJet.position.set(0, 3.5, 0);
    scene.add(playerJet);

    let enemies = [];
    const bullets = [];
    const smokeParticles = [];
    const enemyShots = [];
    const explosions = [];
    let shakePower = 0;

    const clearAll = () => {
      enemies.forEach((e) => scene.remove(e.mesh));
      bullets.forEach((b) => scene.remove(b.mesh));
      smokeParticles.forEach((s) => scene.remove(s.mesh));
      enemyShots.forEach((s) => scene.remove(s.mesh));
      explosions.forEach((ex) => scene.remove(ex.mesh));
      enemies = [];
      bullets.length = 0;
      smokeParticles.length = 0;
      enemyShots.length = 0;
      explosions.length = 0;
    };

    const spawnExplosion = (pos, scale = 1) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.5 * scale, 12, 12),
        new THREE.MeshBasicMaterial({ color: "#f97316", transparent: true, opacity: 0.95 })
      );
      mesh.position.copy(pos);
      scene.add(mesh);
      explosions.push({ mesh, age: 0, scale });
      if (scale > 1.2) {
        shakePower = Math.min(0.45, shakePower + 0.25);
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
        new THREE.CylinderGeometry(0.08, 0.08, 0.95, 8),
        new THREE.MeshStandardMaterial({ color: "#f8fafc", metalness: 0.6 })
      );
      body.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.09, 0.28, 8),
        new THREE.MeshBasicMaterial({ color: "#ef4444" })
      );
      tip.rotation.x = -Math.PI / 2;
      tip.position.z = -0.6;
      const flame = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 8, 8),
        new THREE.MeshBasicMaterial({ color: "#facc15" })
      );
      flame.position.z = 0.55;
      mGroup.add(body, tip, flame);
      mGroup.position.copy(playerJet.position).add(new THREE.Vector3(0, -0.25, -1.2));
      scene.add(mGroup);

      // Lock nearest enemy
      let target = null;
      let bestD = Infinity;
      for (const e of enemies) {
        const d = mGroup.position.distanceTo(e.mesh.position);
        if (d < bestD) { bestD = d; target = e; }
      }
      bullets.push({ mesh: mGroup, vel: new THREE.Vector3(0, 0, -40), dmg: 55, homing: true, target });
    };
    fireMissileRef.current = fireMissileNow;

    const spawnMission = (mIdx) => {
      clearAll();
      const m = MISSIONS[mIdx] || MISSIONS[0];
      for (let i = 0; i < m.bases; i += 1) {
        const mesh = createBaseMesh();
        mesh.position.set((i - (m.bases - 1) / 2) * 16 + (Math.random() - 0.5) * 4, 0, -30 - i * 15);
        scene.add(mesh);
        enemies.push({ id: `b-${mIdx}-${i}`, type: "base", label: "BASE", mesh, hp: 60, maxHp: 60, fireCd: 1.8 + Math.random() * 1.5 });
      }
      for (let i = 0; i < m.subs; i += 1) {
        const mesh = createSubmarineMesh();
        mesh.position.set((Math.random() - 0.5) * 30, 0.15, -24 - i * 13);
        scene.add(mesh);
        enemies.push({ id: `s-${mIdx}-${i}`, type: "sub", label: "SUB", mesh, hp: 45, maxHp: 45, phase: Math.random() * 6, fireCd: 2.2 + Math.random() * 1.5 });
      }
      for (let i = 0; i < m.jets; i += 1) {
        const ej = createJetMesh(stealthTex, "#991b1b", "#f97316");
        ej.group.rotation.y = Math.PI;
        ej.group.position.set((Math.random() - 0.5) * 28, 3.4 + Math.random() * 2.5, -32 - i * 11);
        scene.add(ej.group);
        enemies.push({ id: `j-${mIdx}-${i}`, type: "jet", label: "JET", mesh: ej.group, hp: 35, maxHp: 35, dir: i % 2 === 0 ? 1 : -1, fireCd: 1.4 + Math.random() * 1.5 });
      }
      setCounts({ bases: m.bases, subs: m.subs, jets: m.jets });
      setBanner(m.briefing);
    };
    spawnMissionRef.current = spawnMission;

    // Direct touch/pointer drag steering on 3D canvas
    let dragging = false;
    let dragOrigin = { x: 0, y: 0 };
    const dom = renderer.domElement;
    const onPointerDown = (e) => {
      if (phaseRef.current !== "playing") return;
      dragging = true;
      dragOrigin = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e) => {
      if (!dragging || phaseRef.current !== "playing") return;
      inputRef.current.x = THREE.MathUtils.clamp((e.clientX - dragOrigin.x) / 60, -1, 1);
      inputRef.current.y = THREE.MathUtils.clamp(-(e.clientY - dragOrigin.y) / 60, -1, 1);
    };
    const onPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      inputRef.current.x = 0;
      inputRef.current.y = 0;
    };
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 680;
      camera.aspect = nw / h;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, h);
    };
    window.addEventListener("resize", onResize);

    let fireCd = 0;
    let smokeCd = 0;
    let hudTimer = 0;
    let currentMissionLocal = 0;
    let raf = 0;
    let last = performance.now();
    const posAttr = oceanGeo.attributes.position;

    const animate = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const tSec = now / 1000;

      oceanTex.offset.y -= dt * (inputRef.current.turbo ? 1.6 : 0.9);
      for (let i = 0; i < posAttr.count; i += 1) {
        const ox = posAttr.getX(i);
        const oz = posAttr.getZ(i);
        posAttr.setY(i, Math.sin(ox * 0.22 + tSec * 2.4) * 0.2 + Math.cos(oz * 0.22 + tSec * 1.9) * 0.2);
      }
      posAttr.needsUpdate = true;

      clouds.forEach((c) => {
        c.position.z += (inputRef.current.turbo ? 11 : 5) * dt;
        if (c.position.z > 12) c.position.z = -105;
      });

      const targetFov = inputRef.current.turbo ? 72 : 60;
      camera.fov += (targetFov - camera.fov) * 0.1;
      camera.updateProjectionMatrix();
      player.burners.forEach((b) => {
        const s = inputRef.current.turbo ? 1.45 + Math.sin(tSec * 30) * 0.15 : 0.85 + Math.sin(tSec * 20) * 0.1;
        b.scale.set(1, s, 1);
      });

      if (phaseRef.current === "playing") {
        const speedBoost = inputRef.current.turbo ? 1.45 : 1;
        playerJet.position.x = THREE.MathUtils.clamp(playerJet.position.x + inputRef.current.x * 17 * speedBoost * dt, -20, 20);
        playerJet.position.y = THREE.MathUtils.clamp(playerJet.position.y + inputRef.current.y * 11 * speedBoost * dt, 1.5, 9.0);
        playerJet.rotation.z = THREE.MathUtils.lerp(playerJet.rotation.z, -inputRef.current.x * 0.65, 0.15);
        playerJet.rotation.x = THREE.MathUtils.lerp(playerJet.rotation.x, inputRef.current.y * 0.38, 0.15);

        fireCd = Math.max(0, fireCd - dt);
        if (inputRef.current.firing && fireCd <= 0) {
          fireCd = 0.12;
          playSfx("cannon", mutedRef.current);
          [-0.95, 0.95].forEach((wx) => {
            const bMesh = new THREE.Mesh(
              new THREE.BoxGeometry(0.08, 0.08, 0.75),
              new THREE.MeshBasicMaterial({ color: "#38bdf8" })
            );
            bMesh.position.copy(playerJet.position).add(new THREE.Vector3(wx, -0.04, -1.2));
            scene.add(bMesh);
            bullets.push({ mesh: bMesh, vel: new THREE.Vector3(0, 0, -62), dmg: 10, homing: false });
          });
        }

        smokeCd = Math.max(0, smokeCd - dt);
        for (let i = bullets.length - 1; i >= 0; i -= 1) {
          const b = bullets[i];
          if (b.homing) {
            const tgt = b.target && enemies.includes(b.target) ? b.target : enemies[0];
            if (tgt) {
              const dir = tgt.mesh.position.clone().add(new THREE.Vector3(0, 0.4, 0)).sub(b.mesh.position).normalize();
              b.vel.copy(dir.multiplyScalar(42));
              b.mesh.lookAt(tgt.mesh.position);
            }
            if (smokeCd <= 0) {
              const sm = new THREE.Mesh(
                new THREE.SphereGeometry(0.16, 6, 6),
                new THREE.MeshBasicMaterial({ color: "#e2e8f0", transparent: true, opacity: 0.7 })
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
            const radius = e.type === "base" ? 2.5 : e.type === "sub" ? 2.1 : 1.7;
            if (b.mesh.position.distanceTo(e.mesh.position) < radius) {
              hit = true;
              e.hp -= b.dmg;
              spawnExplosion(b.mesh.position, b.homing ? 1.5 : 0.65);
              if (e.hp <= 0) {
                spawnExplosion(e.mesh.position, 2.6);
                scene.remove(e.mesh);
                enemies.splice(j, 1);
                const pts = e.type === "base" ? 350 : e.type === "sub" ? 300 : 220;
                statsRef.current.score += pts;
                if (e.type === "base") statsRef.current.basesDestroyed += 1;
                if (e.type === "sub") statsRef.current.subsSunk += 1;
                setScore(statsRef.current.score);
              }
              break;
            }
          }
          if (hit || b.mesh.position.z < -95 || b.mesh.position.y < -1) {
            scene.remove(b.mesh);
            bullets.splice(i, 1);
          }
        }
        if (smokeCd <= 0) smokeCd = 0.03;

        const dmgScale = difficulty === "hard" ? 15 : difficulty === "easy" ? 6 : 10;
        for (const e of enemies) {
          if (e.type === "sub") {
            e.phase += dt * 1.2;
            e.mesh.position.y = Math.sin(e.phase) > -0.35 ? 0.15 : -0.7;
            e.mesh.position.z += 1.2 * dt;
            if (e.mesh.position.z > -10) e.mesh.position.z = -48;
          } else if (e.type === "jet") {
            e.mesh.position.x += e.dir * 7 * dt;
            if (Math.abs(e.mesh.position.x) > 19) e.dir *= -1;
            e.mesh.position.z += 3.2 * dt;
            if (e.mesh.position.z > -8) e.mesh.position.z = -52;
          }
          e.fireCd -= dt;
          if (e.fireCd <= 0 && (e.type !== "sub" || e.mesh.position.y > 0)) {
            e.fireCd = (difficulty === "hard" ? 1.5 : 2.6) + Math.random() * 1.5;
            const sMesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshBasicMaterial({ color: "#ef4444" }));
            sMesh.position.copy(e.mesh.position).add(new THREE.Vector3(0, 0.5, 0));
            const dir = playerJet.position.clone().sub(sMesh.position).normalize();
            scene.add(sMesh);
            enemyShots.push({ mesh: sMesh, vel: dir.multiplyScalar(21), dmg: dmgScale });
          }
        }

        for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
          const s = enemyShots[i];
          s.mesh.position.addScaledVector(s.vel, dt);
          if (s.mesh.position.distanceTo(playerJet.position) < 1.15) {
            spawnExplosion(playerJet.position, 1.3);
            statsRef.current.hp = Math.max(0, statsRef.current.hp - s.dmg);
            setHp(statsRef.current.hp);
            scene.remove(s.mesh);
            enemyShots.splice(i, 1);
            if (statsRef.current.hp <= 0) finishCampaign(false);
            continue;
          }
          if (s.mesh.position.z > 8 || s.mesh.position.y < -1) {
            scene.remove(s.mesh);
            enemyShots.splice(i, 1);
          }
        }

        // Update HUD projections every ~50ms
        hudTimer += dt;
        if (hudTimer >= 0.05) {
          hudTimer = 0;
          const targets = enemies.map((e) => {
            const p = e.mesh.position.clone().add(new THREE.Vector3(0, 0.8, 0)).project(camera);
            return {
              id: e.id,
              label: e.label,
              hpPct: Math.max(0, Math.round((e.hp / e.maxHp) * 100)),
              x: (p.x * 0.5 + 0.5) * 100,
              y: (-p.y * 0.5 + 0.5) * 100,
              visible: p.z < 1 && p.x >= -0.95 && p.x <= 0.95 && p.y >= -0.95 && p.y <= 0.95,
            };
          }).filter((t) => t.visible);
          const radar = enemies.map((e) => ({
            id: e.id,
            type: e.type,
            rx: THREE.MathUtils.clamp(((e.mesh.position.x - playerJet.position.x) / 50) * 50 + 50, 8, 92),
            ry: THREE.MathUtils.clamp((e.mesh.position.z / -70) * 80 + 10, 8, 92),
          }));
          setHudData({ roll: playerJet.rotation.z * 57.3, pitch: playerJet.rotation.x * 57.3, targets, radar });
          setCounts({
            bases: enemies.filter((e) => e.type === "base").length,
            subs: enemies.filter((e) => e.type === "sub").length,
            jets: enemies.filter((e) => e.type === "jet").length,
          });
        }

        if (enemies.length === 0 && phaseRef.current === "playing") {
          statsRef.current.missionsCleared += 1;
          statsRef.current.score += 500;
          setScore(statsRef.current.score);
          if (currentMissionLocal + 1 < MISSIONS.length) {
            currentMissionLocal += 1;
            setMissionIdx(currentMissionLocal);
            statsRef.current.hp = Math.min(100, statsRef.current.hp + 35);
            statsRef.current.missiles += 6;
            setHp(statsRef.current.hp);
            setMissiles(statsRef.current.missiles);
            spawnMission(currentMissionLocal);
          } else {
            finishCampaign(true);
          }
        }
      }

      for (let i = smokeParticles.length - 1; i >= 0; i -= 1) {
        const sm = smokeParticles[i];
        sm.age += dt;
        sm.mesh.scale.setScalar(1 + sm.age * 3);
        sm.mesh.material.opacity = Math.max(0, 0.7 - sm.age * 1.4);
        if (sm.age > 0.5) { scene.remove(sm.mesh); smokeParticles.splice(i, 1); }
      }

      for (let i = explosions.length - 1; i >= 0; i -= 1) {
        const ex = explosions[i];
        ex.age += dt;
        ex.mesh.scale.setScalar(1 + ex.age * 4.5 * ex.scale);
        ex.mesh.material.opacity = Math.max(0, 1 - ex.age * 2.2);
        if (ex.age > 0.45) { scene.remove(ex.mesh); explosions.splice(i, 1); }
      }

      shakePower *= 0.88;
      const sx = (Math.random() - 0.5) * shakePower;
      const sy = (Math.random() - 0.5) * shakePower;
      camera.position.set(playerJet.position.x * 0.65 + sx, playerJet.position.y + 1.85 + sy, 6.2);
      camera.lookAt(playerJet.position.x * 0.8, playerJet.position.y + 0.3, -24);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      dom.remove();
    };
  }, [difficulty, finishCampaign]);

  useEffect(() => {
    const down = (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") inputRef.current.x = -1;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") inputRef.current.x = 1;
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") inputRef.current.y = 1;
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") inputRef.current.y = -1;
      if (e.code === "Space") { e.preventDefault(); inputRef.current.firing = true; }
      if (e.key === "m" || e.key === "M" || e.key === "f" || e.key === "F") fireMissileRef.current?.();
      if (e.key === "Shift") { inputRef.current.turbo = true; setTurbo(true); }
    };
    const up = (e) => {
      if (["ArrowLeft", "ArrowRight", "a", "A", "d", "D"].includes(e.key)) inputRef.current.x = 0;
      if (["ArrowUp", "ArrowDown", "w", "W", "s", "S"].includes(e.key)) inputRef.current.y = 0;
      if (e.code === "Space") inputRef.current.firing = false;
      if (e.key === "Shift") { inputRef.current.turbo = false; setTurbo(false); }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const startCampaign = () => {
    beginGameRun();
    startedAtRef.current = performance.now();
    statsRef.current = { basesDestroyed: 0, subsSunk: 0, missionsCleared: 0, score: 0, hp: 100, missiles: 12 };
    setMissionIdx(0);
    setHp(100);
    setMissiles(12);
    setScore(0);
    setPhase("playing");
    spawnMissionRef.current?.(0);
  };

  return (
    <GameShell
      game={game}
      actions={
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <Button size="small" variant="secondary" onClick={() => setMuted((m) => !m)}>
            {muted ? "Unmute SFX" : "Mute SFX"}
          </Button>
          <DifficultySelector value={difficulty} onChange={setDifficulty} disabled={phase === "playing"} />
        </div>
      }
    >
      <GameStats items={[
        { label: MISSIONS[missionIdx]?.name || "Mission", value: `Bases:${counts.bases} Subs:${counts.subs} Jets:${counts.jets}` },
        { label: "Hull HP", value: `${hp}%` },
        { label: "Homing Missiles", value: missiles },
        { label: "Score", value: score },
      ]} />

      <div className="stack" style={{ marginTop: "12px" }}>
        <div className="card" style={{ padding: "10px 14px", background: "#090d16", color: "#e2e8f0", borderColor: "#1e293b" }}>
          <strong style={{ color: "#38bdf8" }}>{MISSIONS[missionIdx]?.name}:</strong> {banner}
        </div>

        {/* 3D Viewport + Tactical Cockpit HUD Overlay */}
        <div style={{ position: "relative", width: "100%", height: "390px", borderRadius: "10px", overflow: "hidden", touchAction: "none" }}>
          <div ref={mountRef} style={{ width: "100%", height: "100%" }} />

          {phase === "playing" && (
            <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
              {/* Horizon Pitch/Roll Reticle */}
              <div style={{
                position: "absolute", left: "50%", top: "50%", width: "90px", height: "2px",
                background: "rgba(56, 189, 248, 0.55)",
                transform: `translate(-50%, -50%) rotate(${hudData.roll}deg)`,
              }} />

              {/* 3D Projected Lock-On Diamonds */}
              {hudData.targets.map((t) => (
                <div key={t.id} style={{
                  position: "absolute", left: `${t.x}%`, top: `${t.y}%`,
                  transform: "translate(-50%, -50%)",
                  display: "flex", flexDirection: "column", alignItems: "center", gap: "2px",
                }}>
                  <div style={{
                    width: "22px", height: "22px", border: "2px solid #ef4444",
                    transform: "rotate(45deg)", boxShadow: "0 0 8px rgba(239,68,68,0.7)",
                  }} />
                  <span style={{ fontSize: "9px", fontWeight: 700, color: "#fca5a5", background: "rgba(0,0,0,0.55)", padding: "1px 4px", borderRadius: "3px" }}>
                    {t.label} {t.hpPct}%
                  </span>
                </div>
              ))}

              {/* Corner Mini Radar */}
              <div style={{
                position: "absolute", top: "10px", right: "10px", width: "78px", height: "78px",
                borderRadius: "50%", border: "1.5px solid rgba(56,189,248,0.65)",
                background: "rgba(9, 13, 22, 0.72)",
              }}>
                {hudData.radar.map((r) => (
                  <span key={r.id} style={{
                    position: "absolute", left: `${r.rx}%`, top: `${100 - r.ry}%`,
                    width: "5px", height: "5px", borderRadius: "50%",
                    background: r.type === "base" ? "#f59e0b" : r.type === "sub" ? "#06b6d4" : "#ef4444",
                    transform: "translate(-50%, -50%)",
                  }} />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Combat Controls (Mobile + Desktop Touch-Safe) */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", userSelect: "none", WebkitUserSelect: "none", touchAction: "none" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px", flex: "1 1 240px" }}>
            <Button size="small" variant="secondary" style={{ touchAction: "none", userSelect: "none" }}
              onTouchStart={(e) => { e.preventDefault(); inputRef.current.x = -1; }}
              onTouchEnd={(e) => { e.preventDefault(); inputRef.current.x = 0; }}
              onPointerDown={() => { inputRef.current.x = -1; }} onPointerUp={() => { inputRef.current.x = 0; }} onPointerCancel={() => { inputRef.current.x = 0; }}>◀ Left</Button>
            <Button size="small" variant="secondary" style={{ touchAction: "none", userSelect: "none" }}
              onTouchStart={(e) => { e.preventDefault(); inputRef.current.y = 1; }}
              onTouchEnd={(e) => { e.preventDefault(); inputRef.current.y = 0; }}
              onPointerDown={() => { inputRef.current.y = 1; }} onPointerUp={() => { inputRef.current.y = 0; }} onPointerCancel={() => { inputRef.current.y = 0; }}>▲ Climb</Button>
            <Button size="small" variant="secondary" style={{ touchAction: "none", userSelect: "none" }}
              onTouchStart={(e) => { e.preventDefault(); inputRef.current.y = -1; }}
              onTouchEnd={(e) => { e.preventDefault(); inputRef.current.y = 0; }}
              onPointerDown={() => { inputRef.current.y = -1; }} onPointerUp={() => { inputRef.current.y = 0; }} onPointerCancel={() => { inputRef.current.y = 0; }}>▼ Dive</Button>
            <Button size="small" variant="secondary" style={{ touchAction: "none", userSelect: "none" }}
              onTouchStart={(e) => { e.preventDefault(); inputRef.current.x = 1; }}
              onTouchEnd={(e) => { e.preventDefault(); inputRef.current.x = 0; }}
              onPointerDown={() => { inputRef.current.x = 1; }} onPointerUp={() => { inputRef.current.x = 0; }} onPointerCancel={() => { inputRef.current.x = 0; }}>Right ▶</Button>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", flex: "1 1 240px", justifyContent: "flex-end" }}>
            {phase === "playing" ? (
              <>
                <Button
                  style={{ touchAction: "none", userSelect: "none" }}
                  onTouchStart={(e) => { e.preventDefault(); inputRef.current.firing = true; }}
                  onTouchEnd={(e) => { e.preventDefault(); inputRef.current.firing = false; }}
                  onPointerDown={() => { inputRef.current.firing = true; }}
                  onPointerUp={() => { inputRef.current.firing = false; }}
                  onPointerCancel={() => { inputRef.current.firing = false; }}
                >
                  Cannon (Space)
                </Button>
                <Button
                  variant="danger"
                  disabled={missiles <= 0}
                  style={{ touchAction: "manipulation", userSelect: "none" }}
                  onTouchStart={(e) => { e.preventDefault(); fireMissileRef.current?.(); }}
                  onClick={() => fireMissileRef.current?.()}
                >
                  Fire Missile ({missiles})
                </Button>
                <Button
                  variant={turbo ? "primary" : "secondary"}
                  style={{ touchAction: "none", userSelect: "none" }}
                  onTouchStart={(e) => { e.preventDefault(); inputRef.current.turbo = true; setTurbo(true); }}
                  onTouchEnd={(e) => { e.preventDefault(); inputRef.current.turbo = false; setTurbo(false); }}
                  onPointerDown={() => { inputRef.current.turbo = true; setTurbo(true); }}
                  onPointerUp={() => { inputRef.current.turbo = false; setTurbo(false); }}
                  onPointerCancel={() => { inputRef.current.turbo = false; setTurbo(false); }}
                >
                  Turbo
                </Button>
              </>
            ) : (
              <Button onClick={startCampaign}>{phase === "finished" ? "Replay Campaign" : "Launch Mission 1"}</Button>
            )}
          </div>
        </div>

        {phase === "finished" && (
          <GameResultPanel
            title={hp > 0 ? "Campaign Victory!" : "Jet Destroyed"}
            score={score}
            durationMs={durationMs}
            metrics={[
              { label: "Missions Cleared", value: statsRef.current.missionsCleared },
              { label: "Bases Destroyed", value: statsRef.current.basesDestroyed },
              { label: "Submarines Sunk", value: statsRef.current.subsSunk },
            ]}
            onReplay={startCampaign}
          />
        )}
      </div>
    </GameShell>
  );
}

export default SkyStrikeGamePage;
