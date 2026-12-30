import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import * as THREE from "three";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";
import {
  RUNNER_DIFFICULTY_OPTIONS,
  getRunnerDifficulty,
  getRunnerRating,
} from "./runner.logic.js";

const LANE_X = [-2.3, 0, 2.3];

const DIFFICULTY_3D = {
  easy: { baseSpeed: 13, maxSpeed: 24, accel: 0.22, spawnInterval: 1.05 },
  normal: { baseSpeed: 16, maxSpeed: 30, accel: 0.32, spawnInterval: 0.85 },
  hard: { baseSpeed: 20, maxSpeed: 36, accel: 0.44, spawnInterval: 0.68 },
};

function playTone(freq, duration = 0.08, type = "sine", volume = 0.08, muted = false) {
  if (muted || typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio errors
  }
}

function createAthleteMesh() {
  const group = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf3c69f, roughness: 0.45, metalness: 0.05 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35, metalness: 0.15 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35, roughness: 0.3 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7 });

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.46, 8, 16), shirtMat);
  torso.position.y = 1.28;
  torso.scale.set(1.18, 1, 0.78);
  torso.castShadow = true;
  group.add(torso);

  // Head
  // Shoulders
  const shoulderGeo = new THREE.SphereGeometry(0.18, 14, 14);
  const leftShoulder = new THREE.Mesh(shoulderGeo, skinMat);
  leftShoulder.position.set(-0.44, 1.54, 0);
  const rightShoulder = new THREE.Mesh(shoulderGeo, skinMat);
  rightShoulder.position.set(0.44, 1.54, 0);
  group.add(leftShoulder, rightShoulder);

  // Head (smooth sphere) + Sweatband (torus)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 18), skinMat);
  head.position.y = 1.96;
  head.castShadow = true;
  group.add(head);

  // Sweatband
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.04, 10, 24), bandMat);
  band.rotation.x = Math.PI / 2;
  band.position.y = 2.04;
  group.add(band);

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.1, 0.44, 6, 12);
  const leftArm = new THREE.Mesh(armGeo, skinMat);
  leftArm.position.set(-0.5, 1.22, 0);
  leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(armGeo, skinMat);
  rightArm.position.set(0.5, 1.22, 0);
  rightArm.castShadow = true;
  group.add(leftArm, rightArm);

  // Legs
  const legGeo = new THREE.CapsuleGeometry(0.12, 0.46, 6, 12);
  const leftLeg = new THREE.Mesh(legGeo, shortsMat);
  leftLeg.position.set(-0.19, 0.46, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, shortsMat);
  rightLeg.position.set(0.19, 0.46, 0);
  rightLeg.castShadow = true;
  group.add(rightLeg);

  const shoeGeo = new THREE.CapsuleGeometry(0.11, 0.14, 6, 10);
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.rotation.x = Math.PI / 2;
  leftShoe.position.set(0, -0.34, 0.06);
  leftLeg.add(leftShoe);

  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.rotation.x = Math.PI / 2;
  rightShoe.position.set(0, -0.34, 0.06);
  rightLeg.add(rightShoe);

  group.add(leftLeg, rightLeg);

  group.userData = { leftArm, rightArm, leftLeg, rightLeg, torso, head };
  return group;
}

function createDumbbellObstacle() {
  const g = new THREE.Group();
  const barMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.2 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.35, roughness: 0.4 });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 10), barMat);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);

  const plateGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.18, 14);
  const leftPlate = new THREE.Mesh(plateGeo, plateMat);
  leftPlate.rotation.z = Math.PI / 2;
  leftPlate.position.x = -0.55;
  leftPlate.castShadow = true;
  g.add(leftPlate);

  const rightPlate = new THREE.Mesh(plateGeo, plateMat);
  rightPlate.rotation.z = Math.PI / 2;
  rightPlate.position.x = 0.55;
  rightPlate.castShadow = true;
  g.add(rightPlate);

  g.position.y = 0.48;
  return g;
}

function createHurdleObstacle() {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x9a3412, emissiveIntensity: 0.3, roughness: 0.5 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.9, 0.65), boxMat);
  mesh.position.y = 0.45;
  mesh.castShadow = true;
  g.add(mesh);
  return g;
}

function createOverheadObstacle() {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0x9f1239, emissiveIntensity: 0.45 });

  const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.2), postMat);
  leftPost.position.set(-0.85, 1.25, 0);
  g.add(leftPost);

  const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.2), postMat);
  rightPost.position.set(0.85, 1.25, 0);
  g.add(rightPost);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.42), beamMat);
  beam.position.set(0, 1.85, 0);
  beam.castShadow = true;
  g.add(beam);
  return g;
}

function createCoinPickup() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.55,
    metalness: 0.7,
    roughness: 0.2,
  });
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 16), mat);
  coin.rotation.x = Math.PI / 2;
  coin.position.y = 1.1;
  return coin;
}

function RunnerGamePage() {
  const game = findGame("runner");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const mountRef = useRef(null);
  const persistenceRunRef = useRef(null);
  const touchStartRef = useRef(null);

  const [difficulty, setDifficulty] = useState("normal");
  const [status, setStatus] = useState("idle"); // idle | running | paused | finished
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState({ score: 0, distance: 0, coins: 0, speed: 16, obstaclesPassed: 0, maxSpeed: 16, elapsedMs: 0 });
  const [bestScore, setBestScore] = useState(0);

  const stateRef = useRef({
    status: "idle",
    difficulty: "normal",
    muted: false,
    lane: 1,
    playerX: 0,
    playerY: 0,
    velY: 0,
    slidingUntil: 0,
    speed: 16,
    maxSpeed: 16,
    distance: 0,
    score: 0,
    coins: 0,
    obstaclesPassed: 0,
    elapsedMs: 0,
    spawnTimer: 0,
    obstacles: [],
    pickups: [],
    arches: [],
  });

  useEffect(() => {
    stateRef.current.muted = muted;
  }, [muted]);

  const startGame = useCallback(() => {
    const cfg = DIFFICULTY_3D[difficulty];
    persistenceRunRef.current = beginGameRun();
    const s = stateRef.current;
    // Clear old scene objects handled inside loop via reset flag or directly
    s.needsReset = true;
    s.status = "running";
    s.difficulty = difficulty;
    s.lane = 1;
    s.playerX = 0;
    s.playerY = 0;
    s.velY = 0;
    s.slidingUntil = 0;
    s.speed = cfg.baseSpeed;
    s.maxSpeed = cfg.baseSpeed;
    s.distance = 0;
    s.score = 0;
    s.coins = 0;
    s.obstaclesPassed = 0;
    s.elapsedMs = 0;
    s.spawnTimer = 0.4;
    setStatus("running");
    setHud({ score: 0, distance: 0, coins: 0, speed: cfg.baseSpeed, obstaclesPassed: 0, maxSpeed: cfg.baseSpeed, elapsedMs: 0 });
  }, [beginGameRun, difficulty]);

  const moveLane = useCallback((dir) => {
    const s = stateRef.current;
    if (s.status !== "running") return;
    const next = Math.max(0, Math.min(2, s.lane + dir));
    if (next !== s.lane) {
      s.lane = next;
      playTone(340, 0.05, "triangle", 0.06, s.muted);
    }
  }, []);

  const jump = useCallback(() => {
    const s = stateRef.current;
    if (s.status !== "running") return;
    if (s.playerY <= 0.02) {
      s.velY = 12.2;
      s.slidingUntil = 0;
      playTone(520, 0.09, "sine", 0.08, s.muted);
    }
  }, []);

  const slide = useCallback(() => {
    const s = stateRef.current;
    if (s.status !== "running") return;
    if (s.playerY > 0.2) {
      s.velY = Math.min(s.velY, -16);
    }
    s.slidingUntil = performance.now() + 650;
    playTone(220, 0.08, "square", 0.05, s.muted);
  }, []);

  const togglePause = useCallback(() => {
    const s = stateRef.current;
    if (s.status === "running") {
      s.status = "paused";
      setStatus("paused");
    } else if (s.status === "paused") {
      s.status = "running";
      setStatus("running");
    }
  }, []);

  const changeDifficulty = useCallback((nextDiff) => {
    setDifficulty(nextDiff);
    stateRef.current.status = "idle";
    stateRef.current.difficulty = nextDiff;
    stateRef.current.needsReset = true;
    setStatus("idle");
  }, []);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e) => {
      if (["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(e.target?.tagName)) return;
      if (["ArrowLeft", "a", "A"].includes(e.key)) { e.preventDefault(); moveLane(-1); }
      else if (["ArrowRight", "d", "D"].includes(e.key)) { e.preventDefault(); moveLane(1); }
      else if (["ArrowUp", "w", "W", " "].includes(e.key)) { e.preventDefault(); jump(); }
      else if (["ArrowDown", "s", "S"].includes(e.key)) { e.preventDefault(); slide(); }
      else if (e.key === "p" || e.key === "P") { e.preventDefault(); togglePause(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [jump, moveLane, slide, togglePause]);

  // Three.js 3D Engine
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090d16);
    scene.fog = new THREE.Fog(0x090d16, 18, 72);

    const camera = new THREE.PerspectiveCamera(62, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 120);
    camera.position.set(0, 4.4, 7.6);
    camera.lookAt(0, 1.3, -8);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    const dirLight = new THREE.DirectionalLight(0x93c5fd, 1.2);
    dirLight.position.set(6, 14, 10);
    dirLight.castShadow = true;
    scene.add(dirLight);

    // Track Floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8.6, 160),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = -55;
    floor.receiveShadow = true;
    scene.add(floor);

    // Glowing Lane Dividers
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const lx of [-1.15, 1.15, -3.6, 3.6]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 160), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(lx, 0.015, -55);
      scene.add(stripe);
    }

    // Rushing Gym Arches
    const arches = [];
    const archMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x0f172a });
    for (let i = 0; i < 8; i += 1) {
      const arch = new THREE.Group();
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.2, 0.35), archMat);
      postL.position.set(-4.3, 2.6, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.2, 0.35), archMat);
      postR.position.set(4.3, 2.6, 0);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.35, 0.35), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.6 }));
      topBar.position.set(0, 5.2, 0);
      arch.add(postL, postR, topBar);
      arch.position.z = -i * 15;
      scene.add(arch);
      arches.push(arch);
    }

    const athlete = createAthleteMesh();
    scene.add(athlete);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    let rafId = null;
    let lastTime = performance.now();
    let hudTick = 0;

    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const s = stateRef.current;

      if (s.needsReset) {
        while (dynamicGroup.children.length) dynamicGroup.remove(dynamicGroup.children[0]);
        s.obstacles = [];
        s.pickups = [];
        s.needsReset = false;
      }

      if (s.status === "running") {
        const cfg = DIFFICULTY_3D[s.difficulty];
        s.elapsedMs += dt * 1000;
        s.speed = Math.min(cfg.maxSpeed, s.speed + cfg.accel * dt);
        s.maxSpeed = Math.max(s.maxSpeed, s.speed);
        s.distance += s.speed * dt;
        s.score = Math.floor(s.distance * 2 + s.coins * 25 + s.obstaclesPassed * 10);

        // Lane smooth lerp
        const targetX = LANE_X[s.lane];
        s.playerX += (targetX - s.playerX) * Math.min(1, dt * 14);
        athlete.position.x = s.playerX;

        // Jump physics
        if (s.playerY > 0 || s.velY > 0) {
          s.playerY += s.velY * dt;
          s.velY -= 32 * dt;
          if (s.playerY <= 0) {
            s.playerY = 0;
            s.velY = 0;
          }
        }
        athlete.position.y = s.playerY;

        // Slide squash
        const isSliding = now < s.slidingUntil;
        athlete.scale.y = isSliding ? 0.52 : 1;
        athlete.rotation.x = isSliding ? -0.35 : 0;

        // Running limbs animation
        const swing = Math.sin(now * 0.015 * (s.speed / 16)) * 0.65;
        const { leftArm, rightArm, leftLeg, rightLeg } = athlete.userData;
        leftArm.rotation.x = swing;
        rightArm.rotation.x = -swing;
        leftLeg.rotation.x = -swing;
        rightLeg.rotation.x = swing;

        // Subtle camera follow
        camera.position.x += (s.playerX * 0.45 - camera.position.x) * Math.min(1, dt * 6);
        camera.lookAt(s.playerX * 0.25, 1.3, -10);

        // Scroll arches
        for (const arch of arches) {
          arch.position.z += s.speed * dt;
          if (arch.position.z > 10) arch.position.z -= 120;
        }

        // Spawn obstacles & coins
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = Math.max(0.42, cfg.spawnInterval * (cfg.baseSpeed / s.speed));
          const lane = Math.floor(Math.random() * 3);
          const roll = Math.random();
          let type = "hurdle";
          let mesh;
          if (roll < 0.35) { type = "dumbbell"; mesh = createDumbbellObstacle(); }
          else if (roll < 0.68) { type = "hurdle"; mesh = createHurdleObstacle(); }
          else { type = "overhead"; mesh = createOverheadObstacle(); }
          mesh.position.x = LANE_X[lane];
          mesh.position.z = -72;
          dynamicGroup.add(mesh);
          s.obstacles.push({ lane, type, mesh, passed: false });

          // Spawn coin in another lane
          if (Math.random() < 0.75) {
            const coinLane = (lane + 1 + Math.floor(Math.random() * 2)) % 3;
            const coin = createCoinPickup();
            coin.position.x = LANE_X[coinLane];
            coin.position.z = -72;
            dynamicGroup.add(coin);
            s.pickups.push({ lane: coinLane, mesh: coin });
          }
        }

        // Move & check obstacles
        for (let i = s.obstacles.length - 1; i >= 0; i -= 1) {
          const ob = s.obstacles[i];
          ob.mesh.position.z += s.speed * dt;
          if (ob.type === "dumbbell") ob.mesh.rotation.x += s.speed * dt * 0.6;

          const dz = Math.abs(ob.mesh.position.z);
          const dx = Math.abs(ob.mesh.position.x - s.playerX);
          if (dz < 0.65 && dx < 0.9) {
            const hit = ob.type === "overhead"
              ? !isSliding
              : s.playerY < 0.88;
            if (hit) {
              s.status = "finished";
              playTone(130, 0.25, "sawtooth", 0.12, s.muted);
              setStatus("finished");
              setBestScore((b) => Math.max(b, s.score));
              setHud({
                score: s.score,
                distance: Math.floor(s.distance),
                coins: s.coins,
                speed: Math.round(s.speed),
                obstaclesPassed: s.obstaclesPassed,
                maxSpeed: Math.round(s.maxSpeed),
                elapsedMs: Math.round(s.elapsedMs),
              });
              break;
            }
          }

          if (!ob.passed && ob.mesh.position.z > 1.2) {
            ob.passed = true;
            s.obstaclesPassed += 1;
          }
          if (ob.mesh.position.z > 10) {
            dynamicGroup.remove(ob.mesh);
            s.obstacles.splice(i, 1);
          }
        }

        // Move & collect coins
        for (let i = s.pickups.length - 1; i >= 0; i -= 1) {
          const p = s.pickups[i];
          p.mesh.position.z += s.speed * dt;
          p.mesh.rotation.z += dt * 4;
          const dz = Math.abs(p.mesh.position.z);
          const dx = Math.abs(p.mesh.position.x - s.playerX);
          if (dz < 0.85 && dx < 0.95 && s.playerY < 1.8) {
            s.coins += 1;
            playTone(880, 0.08, "sine", 0.07, s.muted);
            dynamicGroup.remove(p.mesh);
            s.pickups.splice(i, 1);
            continue;
          }
          if (p.mesh.position.z > 10) {
            dynamicGroup.remove(p.mesh);
            s.pickups.splice(i, 1);
          }
        }

        hudTick += dt;
        if (hudTick >= 0.08) {
          hudTick = 0;
          setHud({
            score: s.score,
            distance: Math.floor(s.distance),
            coins: s.coins,
            speed: Math.round(s.speed),
            obstaclesPassed: s.obstaclesPassed,
            maxSpeed: Math.round(s.maxSpeed),
            elapsedMs: Math.round(s.elapsedMs),
          });
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
    };
  }, []);

  // Submit score to existing MySQL leaderboard when finished
  useEffect(() => {
    if (status !== "finished" || !persistenceRunRef.current) return;
    void submitCompletedResult(persistenceRunRef.current, {
      game: "runner",
      difficulty,
      score: hud.score,
      durationMs: hud.elapsedMs,
      metrics: {
        distance: hud.distance,
        obstaclesPassed: hud.obstaclesPassed,
        maxSpeed: hud.maxSpeed,
      },
    });
  }, [difficulty, hud, status, submitCompletedResult]);

  const config = getRunnerDifficulty(difficulty);
  const rating = getRunnerRating(hud.score);

  const liveStats = useMemo(() => [
    { label: "Score", value: hud.score.toLocaleString() },
    { label: "Distance", value: `${hud.distance} m` },
    { label: "Protein Coins", value: String(hud.coins) },
    { label: "Speed", value: `${hud.speed} m/s` },
  ], [hud]);

  return (
    <GameShell game={game}>
      <div className="stack">
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
          <DifficultySelector
            disabled={status === "running"}
            options={RUNNER_DIFFICULTY_OPTIONS}
            value={difficulty}
            onChange={changeDifficulty}
          />
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <Button size="sm" variant="secondary" onClick={() => setMuted((m) => !m)}>
              {muted ? "Unmute SFX" : "Mute SFX"}
            </Button>
            {(status === "running" || status === "paused") && (
              <Button size="sm" variant="secondary" onClick={togglePause}>
                {status === "paused" ? "Resume (P)" : "Pause (P)"}
              </Button>
            )}
            <Button size="sm" onClick={startGame}>
              {status === "idle" ? "Start 3D Run" : "Restart Run"}
            </Button>
          </div>
        </div>

        <GameStats items={liveStats} />

        <div
          style={{
            position: "relative",
            width: "100%",
            height: "440px",
            borderRadius: "14px",
            overflow: "hidden",
            border: "1px solid var(--border)",
            background: "#090d16",
            touchAction: "none",
          }}
          onTouchStart={(e) => {
            const t = e.touches[0];
            touchStartRef.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            if (!touchStartRef.current) return;
            const t = e.changedTouches[0];
            const dx = t.clientX - touchStartRef.current.x;
            const dy = t.clientY - touchStartRef.current.y;
            touchStartRef.current = null;
            if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 25) {
              moveLane(dx > 0 ? 1 : -1);
            } else if (Math.abs(dy) > 25) {
              if (dy < 0) jump();
              else slide();
            }
          }}
        >
          <div ref={mountRef} style={{ width: "100%", height: "100%" }} />

          {status === "idle" && (
            <div style={{
              position: "absolute", inset: 0, display: "grid", placeItems: "center",
              background: "rgba(9,13,22,0.65)", color: "#fff", textAlign: "center", padding: "1rem",
            }}>
              <div>
                <h2 style={{ marginBottom: "0.5rem" }}>Gym Runner 3D ({config.label})</h2>
                <p style={{ marginBottom: "1rem", opacity: 0.85 }}>
                  Use <strong>A / D</strong> or <strong>Left / Right</strong> to switch lanes • <strong>W / Up / Space</strong> to Jump • <strong>S / Down</strong> to Slide
                </p>
                <Button onClick={startGame}>Start 3D Run</Button>
              </div>
            </div>
          )}

          {status === "paused" && (
            <div style={{
              position: "absolute", inset: 0, display: "grid", placeItems: "center",
              background: "rgba(9,13,22,0.7)", color: "#fff",
            }}>
              <div style={{ textAlign: "center" }}>
                <h2>Paused</h2>
                <Button onClick={togglePause}>Resume</Button>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: "0.5rem", justifyContent: "center", flexWrap: "wrap", userSelect: "none", touchAction: "manipulation" }}>
          <Button size="sm" variant="secondary" disabled={status !== "running"} onPointerDown={() => moveLane(-1)}>◀ Left (A)</Button>
          <Button size="sm" variant="secondary" disabled={status !== "running"} onPointerDown={jump}>▲ Jump (W)</Button>
          <Button size="sm" variant="secondary" disabled={status !== "running"} onPointerDown={slide}>▼ Slide (S)</Button>
          <Button size="sm" variant="secondary" disabled={status !== "running"} onPointerDown={() => moveLane(1)}>Right (D) ▶</Button>
        </div>

        {status === "finished" && (
          <GameResultPanel
            title={`Run Finished — ${rating}`}
            message={`Score ${hud.score.toLocaleString()} • Distance ${hud.distance}m • Obstacles Passed ${hud.obstaclesPassed} • Best ${bestScore.toLocaleString()}`}
            actions={(
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <Button onClick={startGame}>Play Again</Button>
                <Link to="/games"><Button variant="secondary">Back to Games Hub</Button></Link>
              </div>
            )}
          />
        )}
      </div>
    </GameShell>
  );
}

export default RunnerGamePage;
