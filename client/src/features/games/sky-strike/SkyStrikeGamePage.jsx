import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";
import {
  JET_HANGAR,
  createFighterJetMesh,
  createStealthBomberMesh,
  createSubmarineMesh,
} from "./skyStrikeEntities.js";
import {
  createCloudBank,
  createEnemyBaseCampMesh,
  createHomeAirbaseIsland,
  createOceanShaderMesh,
  createRealisticMountainIsland,
  createSkyDome,
  createSunHaloSprite,
  makeSoftCloudTexture,
} from "./skyStrikeWorld.js";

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
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.start(now); osc.stop(now + 0.06);
    } else if (type === "missile") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.32);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now); osc.stop(now + 0.33);
    } else if (type === "boom") {
      osc.type = "square";
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.38);
      gain.gain.setValueAtTime(0.2, now);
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

function domElementExists(parent, child) {
  return Boolean(parent && child && child.parentNode === parent);
}

function SkyStrikeGamePage() {
  const game = findGame("sky-strike");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [selectedJetId, setSelectedJetId] = useState("crimson");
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
  const [killBanner, setKillBanner] = useState("");
  const [missileWarning, setMissileWarning] = useState(false);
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
      scene.fog = new THREE.FogExp2("#bae6fd", 0.0055);

      const camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 320);
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      container.appendChild(renderer.domElement);

      scene.add(createSkyDome());

      const sunHalo = createSunHaloSprite();
      sunHalo.position.set(42, 40, -165);
      scene.add(sunHalo);

      scene.add(new THREE.HemisphereLight("#ffffff", "#0284c7", 1.35));
      const sun = new THREE.DirectionalLight("#fffbeb", 2.9);
      sun.position.set(35, 48, -60);
      sun.castShadow = true;
      scene.add(sun);

      const { mesh: oceanMesh, uniforms: oceanUniforms } = createOceanShaderMesh();
      scene.add(oceanMesh);

      const homeIsland = createHomeAirbaseIsland();
      homeIsland.position.set(0, 0, -2);
      scene.add(homeIsland);

      // Realistic FBM heightmap mountain islands (some inside flight corridor to dodge, some flanking)
      const sceneryIslands = [];
      for (let i = 0; i < 12; i += 1) {
        const isCorridor = i % 3 === 1;
        const isl = createRealisticMountainIsland({
          seed: i + 2,
          snowy: i % 2 === 0,
          scale: isCorridor ? 0.42 : 0.78 + (i % 3) * 0.22,
        });
        const side = i % 2 === 0 ? -1 : 1;
        const xPos = isCorridor ? side * (7 + Math.random() * 11) : side * (28 + Math.random() * 48);
        isl.position.set(xPos, 0, -38 - i * 16);
        scene.add(isl);
        sceneryIslands.push(isl);
      }

      // Soft volumetric cloud sprites
      const cloudTex = makeSoftCloudTexture();
      const clouds = [];
      for (let i = 0; i < 20; i += 1) {
        const c = createCloudBank(cloudTex);
        c.position.set((Math.random() - 0.5) * 145, 11 + Math.random() * 11, -Math.random() * 185);
        scene.add(c);
        clouds.push(c);
      }

      const jetSpec = JET_HANGAR.find((j) => j.id === selectedJetId) || JET_HANGAR[0];
      const player = createFighterJetMesh(jetSpec);
      const playerJet = player.group;
      playerJet.position.set(0, 1.25, 2.5);
      scene.add(playerJet);

      let enemies = [];
      const bullets = [];
      const smokeParticles = [];
      const contrails = [];
      const debrisShards = [];
      const enemyShots = [];
      const explosions = [];
      let shakePower = 0;
      let rollSpin = 0;
      let collisionCd = 0;
      let takeoffTimer = 0;
      let crashTimer = 0;
      let crashSmokeCd = 0;
      let activeLevelIdx = 0;

      const clearAll = () => {
        enemies.forEach((e) => scene.remove(e.mesh));
        bullets.forEach((b) => scene.remove(b.mesh));
        smokeParticles.forEach((s) => scene.remove(s.mesh));
        contrails.forEach((c) => scene.remove(c.mesh));
        debrisShards.forEach((d) => scene.remove(d.mesh));
        enemyShots.forEach((s) => scene.remove(s.mesh));
        explosions.forEach((ex) => scene.remove(ex.mesh));
        enemies = [];
        bullets.length = 0;
        smokeParticles.length = 0;
        contrails.length = 0;
        debrisShards.length = 0;
        enemyShots.length = 0;
        explosions.length = 0;
      };

      const spawnExplosion = (pos, scale = 1, fullDestruct = false) => {
        const fireball = new THREE.Mesh(
          new THREE.SphereGeometry(0.65 * scale, 14, 14),
          new THREE.MeshBasicMaterial({ color: "#f97316", transparent: true, opacity: 0.96 })
        );
        fireball.position.copy(pos);
        scene.add(fireball);
        explosions.push({ mesh: fireball, age: 0, scale, kind: "fire" });

        if (scale >= 1.2 || fullDestruct) {
          const core = new THREE.Mesh(
            new THREE.SphereGeometry(0.45 * scale, 12, 12),
            new THREE.MeshBasicMaterial({ color: "#fef08a", transparent: true, opacity: 0.95 })
          );
          core.position.copy(pos);
          scene.add(core);
          explosions.push({ mesh: core, age: 0, scale: scale * 0.9, kind: "fire" });

          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.45 * scale, 0.8 * scale, 28),
            new THREE.MeshBasicMaterial({ color: "#fde047", transparent: true, opacity: 0.9, side: THREE.DoubleSide })
          );
          ring.position.copy(pos);
          ring.lookAt(camera.position);
          scene.add(ring);
          explosions.push({ mesh: ring, age: 0, scale, kind: "ring" });

          shakePower = Math.min(0.6, shakePower + (fullDestruct ? 0.36 : 0.2));
          playSfx("boom", mutedRef.current);
        }

        if (fullDestruct) {
          // Spawn tumbling burning debris shards + dark smoke cloud
          const shardCount = Math.min(14, Math.round(6 * scale));
          for (let i = 0; i < shardCount; i += 1) {
            const shard = new THREE.Mesh(
              new THREE.BoxGeometry(0.28 + Math.random() * 0.35, 0.14, 0.36 + Math.random() * 0.4),
              new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? "#1e293b" : "#dc2626", metalness: 0.6, roughness: 0.4 })
            );
            shard.position.copy(pos);
            scene.add(shard);
            debrisShards.push({
              mesh: shard,
              vel: new THREE.Vector3((Math.random() - 0.5) * 18, 4 + Math.random() * 11, (Math.random() - 0.5) * 18),
              rotVel: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
              age: 0,
            });
          }
          for (let i = 0; i < 6; i += 1) {
            const sm = new THREE.Mesh(
              new THREE.SphereGeometry(0.45 * scale, 8, 8),
              new THREE.MeshBasicMaterial({ color: "#334155", transparent: true, opacity: 0.72 })
            );
            sm.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, Math.random() * 1.2, (Math.random() - 0.5) * 1.4));
            scene.add(sm);
            smokeParticles.push({ mesh: sm, age: 0 });
          }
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
        bullets.push({ mesh: mGroup, vel: new THREE.Vector3(0, 0, -50), dmg: 65, homing: true, target });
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

        playerJet.visible = true;
        homeIsland.visible = true;
        homeIsland.position.set(0, 0, -2);
        playerJet.position.set(0, 1.25, 2.5);
        playerJet.rotation.set(0, 0, 0);
        takeoffTimer = 2.2;
        crashTimer = 0;
        playSfx("takeoff", mutedRef.current);

        for (let i = 0; i < lvl.bases; i += 1) {
          const mesh = createEnemyBaseCampMesh();
          mesh.position.set((i - (lvl.bases - 1) / 2) * 20 + (Math.random() - 0.5) * 4, 0, -40 - i * 18);
          scene.add(mesh);
          enemies.push({
            id: `b-${lIdx}-${i}`, type: "base", label: "BASE CAMP", mesh,
            hp: Math.round(65 * lvl.hpScale), maxHp: Math.round(65 * lvl.hpScale),
            fireCd: (2.2 + Math.random() * 1.4) / lvl.fireRate,
          });
        }
        for (let i = 0; i < lvl.subs; i += 1) {
          const mesh = createSubmarineMesh();
          mesh.position.set((Math.random() - 0.5) * 28, 0.25, -24 - i * 12);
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
          ej.group.position.set((Math.random() - 0.5) * 32, 4.0 + Math.random() * 3.5, -38 - i * 10);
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
          bm.position.set(i === 0 ? -7 : 8, 6.8 + i * 1.2, -56 - i * 14);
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

      const triggerPlayerCrash = (reason) => {
        if (phaseRef.current === "crashing" || phaseRef.current === "finished") return;
        statsRef.current.hp = 0;
        setHp(0);
        setKillBanner(reason);
        setMissileWarning(false);
        spawnExplosion(playerJet.position, 2.6, true);
        crashTimer = 1.85;
        phaseRef.current = "crashing";
        setPhase("crashing");
      };

      const animate = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const tSec = now / 1000;
        const speedMult = phaseRef.current === "takeoff"
          ? 1.35
          : ((inputRef.current.turbo ? 1.55 : 1.0) * jetSpec.speedMult);

        oceanUniforms.uTime.value = tSec;
        if (phaseRef.current !== "idle" && phaseRef.current !== "levelup") {
          oceanUniforms.uSpeedOffset.value += 14 * speedMult * dt;
        }

        if (phaseRef.current === "playing" || phaseRef.current === "takeoff") {
          if (homeIsland.visible) {
            homeIsland.position.z += 13 * speedMult * dt;
            if (homeIsland.position.z > 45) homeIsland.visible = false;
          }
          sceneryIslands.forEach((isl) => {
            isl.position.z += 13 * speedMult * dt;
            if (isl.position.z > 36) isl.position.z = -180 - Math.random() * 25;
          });
          clouds.forEach((c) => {
            c.position.z += 10 * speedMult * dt;
            if (c.position.z > 22) c.position.z = -175;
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

        if (phaseRef.current === "takeoff") {
          takeoffTimer -= dt;
          const progress = 1 - Math.max(0, takeoffTimer) / 2.2;
          playerJet.position.z = THREE.MathUtils.lerp(2.5, 0, Math.min(1, progress * 1.4));
          if (progress > 0.35) {
            const climbP = (progress - 0.35) / 0.65;
            playerJet.position.y = THREE.MathUtils.lerp(1.25, 4.4, climbP);
            playerJet.rotation.x = THREE.MathUtils.lerp(0, 0.28, Math.sin(climbP * Math.PI));
          }
          if (takeoffTimer <= 0) {
            playerJet.position.set(0, 4.4, 0);
            playerJet.rotation.set(0, 0, 0);
            phaseRef.current = "playing";
            setPhase("playing");
          }
        }

        // Dramatic break-apart & spiral-down crash animation when jet is destroyed
        if (phaseRef.current === "crashing") {
          crashTimer -= dt;
          playerJet.rotation.z += dt * 7.8;
          playerJet.rotation.x = THREE.MathUtils.lerp(playerJet.rotation.x, -0.55, 0.08);
          playerJet.position.y = Math.max(0.25, playerJet.position.y - 5.2 * dt);

          crashSmokeCd -= dt;
          if (crashSmokeCd <= 0) {
            crashSmokeCd = 0.05;
            spawnExplosion(playerJet.position, 0.85, false);
            const sm = new THREE.Mesh(
              new THREE.SphereGeometry(0.38, 7, 7),
              new THREE.MeshBasicMaterial({ color: "#1e293b", transparent: true, opacity: 0.78 })
            );
            sm.position.copy(playerJet.position);
            scene.add(sm);
            smokeParticles.push({ mesh: sm, age: 0 });
          }

          if (playerJet.position.y <= 0.35 || crashTimer <= 0) {
            spawnExplosion(playerJet.position, 2.8, true);
            playerJet.visible = false;
            finishCampaign(false);
          }
        }

        if (phaseRef.current === "playing") {
          const lvl = LEVELS[activeLevelIdx] || LEVELS[0];
          playerJet.position.x = THREE.MathUtils.clamp(playerJet.position.x + inputRef.current.x * 19 * speedMult * dt, -22, 22);
          playerJet.position.y = THREE.MathUtils.clamp(playerJet.position.y + inputRef.current.y * 12 * speedMult * dt, 0.35, 11.0);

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
            [-1.78, 1.78].forEach((wx) => {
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
              bullets.push({ mesh: bMesh, vel: new THREE.Vector3(0, 0, -74), dmg: 12, homing: false });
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
                  spawnExplosion(e.mesh.position, e.type === "bomber" ? 3.0 : 2.2, true);
                  scene.remove(e.mesh);
                  enemies.splice(j, 1);
                  const pts = e.type === "bomber" ? 650 : e.type === "base" ? 350 : e.type === "sub" ? 300 : 220;
                  statsRef.current.score += pts;
                  if (e.type === "base") statsRef.current.basesDestroyed += 1;
                  if (e.type === "sub") statsRef.current.subsSunk += 1;
                  setScore(statsRef.current.score);
                  setKillBanner(`+${pts} ${e.label} DESTROYED!`);
                }
                break;
              }
            }
            if (hit || b.mesh.position.z < -125 || b.mesh.position.y < -1) {
              scene.remove(b.mesh);
              bullets.splice(i, 1);
            }
          }
          if (smokeCd <= 0) smokeCd = 0.025;

          const dmgScale = difficulty === "hard" ? 14 : difficulty === "easy" ? 5 : 9;
          collisionCd = Math.max(0, collisionCd - dt);

          // Ocean surface crash check
          if (playerJet.position.y <= 0.65) {
            triggerPlayerCrash("OCEAN IMPACT — JET CRASHED!");
          }

          // Mountain island collision check
          for (const isl of sceneryIslands) {
            const distXZ = Math.hypot(playerJet.position.x - isl.position.x, playerJet.position.z - isl.position.z);
            if (distXZ < (isl.userData.hitRadius || 5) && playerJet.position.y < (isl.userData.peakHeight || 4.5)) {
              triggerPlayerCrash("MOUNTAIN COLLISION — JET DESTROYED!");
              break;
            }
          }

          for (let ei = enemies.length - 1; ei >= 0; ei -= 1) {
            const e = enemies[ei];
            if (e.type === "sub") {
              e.phase += dt * 1.4 * lvl.enemySpeed;
              e.mesh.position.y = 0.25 + Math.sin(e.phase) * 0.12;
              e.mesh.position.z += 1.6 * lvl.enemySpeed * dt;
              if (e.mesh.position.z > 4) e.mesh.position.z = -50;
            } else if (e.type === "jet" || e.type === "bomber") {
              const spd = (e.type === "bomber" ? 4.5 : 8.2) * lvl.enemySpeed;
              e.mesh.position.x += e.dir * spd * dt;
              e.mesh.rotation.z = THREE.MathUtils.lerp(e.mesh.rotation.z, e.dir * 0.45, 0.08);
              if (Math.abs(e.mesh.position.x) > 21) e.dir *= -1;
              e.mesh.position.z += (e.type === "bomber" ? 2.2 : 3.6) * lvl.enemySpeed * dt;
              if (e.mesh.position.z > 6) e.mesh.position.z = -58;
            } else if (e.type === "base") {
              e.mesh.position.z += 1.2 * dt;
              if (e.mesh.position.z > 6) e.mesh.position.z = -58;
            }

            // Damaged enemy smoke trail
            if (e.hp < e.maxHp * 0.55 && Math.random() < 0.32) {
              const dmgSm = new THREE.Mesh(
                new THREE.SphereGeometry(0.24, 6, 6),
                new THREE.MeshBasicMaterial({ color: "#1e293b", transparent: true, opacity: 0.65 })
              );
              dmgSm.position.copy(e.mesh.position);
              scene.add(dmgSm);
              smokeParticles.push({ mesh: dmgSm, age: 0 });
            }

            // Mid-air / object collision with player jet
            const colRad = e.type === "bomber" ? 3.2 : e.type === "base" ? 3.0 : e.type === "sub" ? 2.4 : 2.1;
            if (collisionCd <= 0 && playerJet.position.distanceTo(e.mesh.position) < colRad) {
              collisionCd = 0.9;
              spawnExplosion(playerJet.position, 2.1, true);
              statsRef.current.hp = Math.max(0, statsRef.current.hp - 18);
              setHp(statsRef.current.hp);
              setKillBanner(`COLLISION WITH ${e.label}!`);
              e.hp -= 45;
              if (e.hp <= 0) {
                spawnExplosion(e.mesh.position, 2.2, true);
                scene.remove(e.mesh);
                enemies.splice(ei, 1);
              }
              if (statsRef.current.hp <= 0) {
                triggerPlayerCrash(`DESTROYED BY ${e.label} COLLISION!`);
                break;
              }
              continue;
            }

            e.fireCd -= dt;
            if (e.fireCd <= 0 && (e.type !== "sub" || e.mesh.position.y > 0)) {
              e.fireCd = ((difficulty === "hard" ? 1.5 : 2.5) + Math.random() * 1.4) / lvl.fireRate;
              const sMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: "#ef4444" }));
              sMesh.position.copy(e.mesh.position).add(new THREE.Vector3(0, 0.5, 0));
              const dir = playerJet.position.clone().sub(sMesh.position).normalize();
              scene.add(sMesh);
              enemyShots.push({ mesh: sMesh, vel: dir.multiplyScalar(21 * lvl.enemySpeed), dmg: dmgScale });
            }
          }

          let incomingClose = false;
          for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
            const s = enemyShots[i];
            s.mesh.position.addScaledVector(s.vel, dt);
            const dToPlayer = s.mesh.position.distanceTo(playerJet.position);
            if (dToPlayer < 16 && s.mesh.position.z < playerJet.position.z) incomingClose = true;
            if (dToPlayer < 1.25) {
              if (rollSpin <= 0.1) {
                spawnExplosion(playerJet.position, 1.4, false);
                statsRef.current.hp = Math.max(0, statsRef.current.hp - s.dmg);
                setHp(statsRef.current.hp);
              }
              scene.remove(s.mesh);
              enemyShots.splice(i, 1);
              if (statsRef.current.hp <= 0) {
                triggerPlayerCrash("SHOT DOWN BY ENEMY FIRE!");
                break;
              }
              continue;
            }
            if (s.mesh.position.z > 10 || s.mesh.position.y < -1) {
              scene.remove(s.mesh);
              enemyShots.splice(i, 1);
            }
          }
          setMissileWarning(incomingClose);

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
          c.mesh.position.z += 13 * speedMult * dt;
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
        for (let i = debrisShards.length - 1; i >= 0; i -= 1) {
          const d = debrisShards[i];
          d.age += dt;
          d.vel.y -= 16 * dt;
          d.mesh.position.addScaledVector(d.vel, dt);
          d.mesh.rotation.x += d.rotVel.x * dt;
          d.mesh.rotation.y += d.rotVel.y * dt;
          if (d.age > 1.4 || d.mesh.position.y < -0.5) {
            scene.remove(d.mesh);
            debrisShards.splice(i, 1);
          }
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

        // Tight chase camera locked behind player jet so jet is always visible in lower-center frame
        shakePower = Math.max(0, shakePower - dt * 1.6);
        const sx = (Math.random() - 0.5) * shakePower;
        const sy = (Math.random() - 0.5) * shakePower;
        camera.position.x = THREE.MathUtils.lerp(camera.position.x, playerJet.position.x * 0.92, 0.16) + sx;
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, playerJet.position.y + 1.55, 0.16) + sy;
        camera.position.z = playerJet.position.z + 6.4;
        camera.lookAt(playerJet.position.x * 0.72, playerJet.position.y + 0.35, -24);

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
  }, [difficulty, finishCampaign, selectedJetId]);

  const startCampaign = useCallback(() => {
    beginGameRun();
    const jetSpec = JET_HANGAR.find((j) => j.id === selectedJetId) || JET_HANGAR[0];
    const startHp = Math.max(75, 100 + jetSpec.hpBonus);
    startedAtRef.current = performance.now();
    statsRef.current = { basesDestroyed: 0, subsSunk: 0, missionsCleared: 0, score: 0, hp: startHp, fuel: 100, missiles: 14 };
    setLevelIdx(0);
    setHp(startHp);
    setFuel(100);
    setMissiles(14);
    setScore(0);
    setTurbo(false);
    inputRef.current = { x: 0, y: 0, firing: false, turbo: false };
    setStickKnob({ x: 0, y: 0 });
    phaseRef.current = "takeoff";
    setPhase("takeoff");
    launchLevelRef.current?.(0);
  }, [beginGameRun, selectedJetId]);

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

          {(phase === "idle" || phase === "levelup") && (
            <div style={{
              position: "absolute", inset: 0, display: "grid", placeItems: "center",
              background: "linear-gradient(180deg, rgba(15,23,42,0.32) 0%, rgba(15,23,42,0.78) 100%)",
              padding: "14px", color: "#fff", overflowY: "auto",
            }}>
              <div style={{
                width: "min(490px, 100%)", background: "rgba(15, 23, 42, 0.9)",
                padding: "18px", borderRadius: "16px", border: "1px solid rgba(56, 189, 248, 0.35)",
                backdropFilter: "blur(10px)",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "10px" }}>
                  <div style={{
                    width: "46px", height: "46px", borderRadius: "12px",
                    background: "linear-gradient(135deg, #2563eb, #0ea5e9)",
                    display: "grid", placeItems: "center", fontWeight: 900, fontSize: "15px",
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

                <p style={{ margin: "0 0 10px", fontSize: "13px", color: "#e2e8f0", lineHeight: 1.45, background: "rgba(30, 41, 59, 0.72)", padding: "9px 11px", borderRadius: "10px", borderLeft: "3px solid #38bdf8" }}>
                  &ldquo;{currentLevel.officerLine}&rdquo;
                </p>

                {phase === "idle" && (
                  <div style={{ marginBottom: "12px" }}>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#94a3b8", marginBottom: "6px", textTransform: "uppercase" }}>Select Fighter Jet</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "6px" }}>
                      {JET_HANGAR.map((jet) => {
                        const active = jet.id === selectedJetId;
                        return (
                          <button
                            key={jet.id}
                            type="button"
                            onClick={() => setSelectedJetId(jet.id)}
                            style={{
                              textAlign: "left", padding: "7px 8px", borderRadius: "9px", cursor: "pointer",
                              background: active ? "rgba(56, 189, 248, 0.18)" : "rgba(30, 41, 59, 0.7)",
                              border: active ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.12)",
                              color: "#fff",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 800 }}>
                              <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: jet.primary, display: "inline-block" }} />
                              <span>{jet.name.split(" ")[0]}</span>
                            </div>
                            <div style={{ fontSize: "10px", color: "#cbd5e1", marginTop: "2px" }}>{jet.tag}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px", marginBottom: "12px", textAlign: "center", fontSize: "11px" }}>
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

          {phase === "finished" && (
            <div style={{
              position: "absolute", inset: 0, display: "grid", placeItems: "center",
              background: "linear-gradient(180deg, rgba(15,23,42,0.45) 0%, rgba(15,23,42,0.88) 100%)",
              padding: "16px", color: "#fff", textAlign: "center",
            }}>
              <div style={{
                width: "min(420px, 100%)", background: "rgba(15, 23, 42, 0.94)",
                padding: "24px", borderRadius: "18px",
                border: `2px solid ${hp > 0 ? "#22c55e" : "#ef4444"}`,
                boxShadow: hp > 0 ? "0 0 28px rgba(34,197,94,0.35)" : "0 0 28px rgba(239,68,68,0.4)",
              }}>
                <div style={{ fontSize: "12px", fontWeight: 800, color: hp > 0 ? "#4ade80" : "#f87171", letterSpacing: "0.1em", textTransform: "uppercase" }}>
                  {hp > 0 ? "MISSION ACCOMPLISHED" : "YOU LOSE — MAYDAY!"}
                </div>
                <h2 style={{ margin: "6px 0 8px", fontSize: "26px" }}>
                  {hp > 0 ? "Campaign Victory!" : "Jet Destroyed!"}
                </h2>
                <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#cbd5e1" }}>
                  {killBanner || (hp > 0 ? "All enemy forces eliminated." : "Your aircraft went down in combat.")}
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px", marginBottom: "18px", fontSize: "12px" }}>
                  <div style={{ background: "rgba(30,41,59,0.8)", padding: "8px", borderRadius: "10px" }}>
                    <div style={{ color: "#94a3b8" }}>Score</div>
                    <div style={{ fontSize: "18px", fontWeight: 800, color: "#facc15" }}>{score}</div>
                  </div>
                  <div style={{ background: "rgba(30,41,59,0.8)", padding: "8px", borderRadius: "10px" }}>
                    <div style={{ color: "#94a3b8" }}>Levels Cleared</div>
                    <div style={{ fontSize: "18px", fontWeight: 800, color: "#38bdf8" }}>{summaryMetrics.missionsCleared}</div>
                  </div>
                </div>
                <Button style={{ width: "100%" }} variant={hp > 0 ? "primary" : "danger"} onClick={startCampaign}>
                  Try Again
                </Button>
              </div>
            </div>
          )}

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

          {phase === "playing" && (
            <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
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

              <div style={{
                position: "absolute", top: "12px", right: "12px",
                background: "rgba(15,23,42,0.75)", color: "#e2e8f0",
                padding: "6px 10px", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.15)",
                fontSize: "11px", fontWeight: 700, textAlign: "right",
              }}>
                <div style={{ color: turbo ? "#f97316" : "#38bdf8" }}>{hudData.speedKts} KTS</div>
                <div style={{ fontSize: "10px", color: "#94a3b8" }}>MISSILES: {missiles}</div>
              </div>

              <div style={{
                position: "absolute", left: "50%", top: "48%", width: "92px", height: "2px",
                background: "rgba(255, 255, 255, 0.55)",
                transform: `translate(-50%, -50%) rotate(${hudData.roll}deg)`,
              }}>
                <div style={{ position: "absolute", left: "50%", top: "50%", width: "8px", height: "8px", borderRadius: "50%", border: "1.5px solid #38bdf8", transform: "translate(-50%, -50%)" }} />
              </div>

              {missileWarning && (
                <div style={{
                  position: "absolute", top: "56px", left: "50%", transform: "translateX(-50%)",
                  background: "rgba(220, 38, 38, 0.88)", color: "#fff", padding: "4px 12px",
                  borderRadius: "999px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.08em",
                  boxShadow: "0 0 14px rgba(239, 68, 68, 0.7)",
                }}>
                  MISSILE INCOMING — PRESS ROLL!
                </div>
              )}

              {killBanner && (
                <div style={{
                  position: "absolute", top: "14px", left: "50%", transform: "translateX(-50%)",
                  background: "rgba(15, 23, 42, 0.82)", color: "#facc15", padding: "4px 12px",
                  borderRadius: "999px", fontSize: "11px", fontWeight: 800,
                  border: "1px solid rgba(250, 204, 21, 0.4)",
                }}>
                  {killBanner}
                </div>
              )}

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
