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
  { id: 1, name: "Mission 1: Coastal Strike", bases: 2, subs: 1, jets: 2, briefing: "Destroy 2 coastal radar bases, 1 submarine, and 2 patrol jets." },
  { id: 2, name: "Mission 2: Sub Hunter", bases: 2, subs: 3, jets: 3, briefing: "Sink 3 enemy submarines, 2 SAM bases, and 3 enemy interceptors." },
  { id: 3, name: "Mission 3: Iron Storm", bases: 3, subs: 3, jets: 4, briefing: "Final assault: wipe out 3 island fortresses, 3 subs, and 4 jets." },
];

function createJetMesh(bodyColor = "#475569", accentColor = "#38bdf8") {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: bodyColor, metalness: 0.72, roughness: 0.28 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.85, roughness: 0.25 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: "#0ea5e9", metalness: 0.1, roughness: 0.05, transmission: 0.45, clearcoat: 1 });
  const glowMat = new THREE.MeshBasicMaterial({ color: accentColor });

  const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.5, 12), hullMat);
  fuselage.rotation.x = -Math.PI / 2;
  fuselage.castShadow = true;
  g.add(fuselage);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), glassMat);
  canopy.scale.set(0.8, 0.7, 2.2);
  canopy.position.set(0, 0.14, -0.35);
  g.add(canopy);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.04, 0.75), hullMat);
  wing.position.set(0, 0, 0.15);
  wing.castShadow = true;
  g.add(wing);

  const tailFinL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.42), darkMat);
  tailFinL.position.set(-0.28, 0.24, 0.9);
  tailFinL.rotation.z = 0.25;
  const tailFinR = tailFinL.clone();
  tailFinR.position.x = 0.28;
  tailFinR.rotation.z = -0.25;
  g.add(tailFinL, tailFinR);

  const burnerL = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 12), glowMat);
  burnerL.rotation.x = Math.PI / 2;
  burnerL.position.set(-0.14, 0, 1.38);
  const burnerR = burnerL.clone();
  burnerR.position.x = 0.14;
  g.add(burnerL, burnerR);

  return g;
}

function createSubmarineMesh() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.65, roughness: 0.35 });
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 2.8, 8, 16), mat);
  hull.rotation.x = Math.PI / 2;
  hull.castShadow = true;
  g.add(hull);

  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.55, 0.75), mat);
  tower.position.set(0, 0.45, -0.1);
  g.add(tower);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 10),
    new THREE.MeshBasicMaterial({ color: "#ef4444" })
  );
  beacon.position.set(0, 0.8, -0.1);
  g.add(beacon);

  const wake = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.95, 24),
    new THREE.MeshBasicMaterial({ color: "#bae6fd", transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.y = 0.05;
  g.add(wake);
  return g;
}

function createBaseMesh() {
  const g = new THREE.Group();
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 2.3, 0.65, 10),
    new THREE.MeshStandardMaterial({ color: "#57534e", roughness: 0.9 })
  );
  island.position.y = 0.2;
  island.receiveShadow = true;
  g.add(island);

  const bunker = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.75, 1.2),
    new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.5, roughness: 0.4 })
  );
  bunker.position.set(-0.35, 0.75, 0);
  bunker.castShadow = true;
  g.add(bunker);

  const radar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.1, 0.4, 12),
    new THREE.MeshStandardMaterial({ color: "#e2e8f0", metalness: 0.8 })
  );
  radar.position.set(-0.35, 1.35, 0);
  radar.rotation.x = 0.5;
  g.add(radar);

  const depot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 0.9, 14),
    new THREE.MeshStandardMaterial({ color: "#b91c1c", metalness: 0.35, roughness: 0.45 })
  );
  depot.position.set(0.75, 0.8, 0.3);
  g.add(depot);

  return g;
}

function SkyStrikeGamePage() {
  const game = findGame("sky-strike");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [phase, setPhase] = useState("idle"); // idle | playing | finished
  const [missionIdx, setMissionIdx] = useState(0);
  const [hp, setHp] = useState(100);
  const [missiles, setMissiles] = useState(8);
  const [score, setScore] = useState(0);
  const [basesLeft, setBasesLeft] = useState(2);
  const [subsLeft, setSubsLeft] = useState(1);
  const [jetsLeft, setJetsLeft] = useState(2);
  const [banner, setBanner] = useState(MISSIONS[0].briefing);
  const [durationMs, setDurationMs] = useState(0);

  const mountRef = useRef(null);
  const inputRef = useRef({ x: 0, y: 0, firing: false, missileQueued: false });
  const statsRef = useRef({ basesDestroyed: 0, subsSunk: 0, missionsCleared: 0, score: 0, hp: 100, missiles: 8 });
  const startedAtRef = useRef(0);
  const spawnMissionRef = useRef(null);
  const phaseRef = useRef("idle");
  phaseRef.current = phase;

  const finishCampaign = useCallback((won) => {
    const elapsed = Math.max(1000, Math.round(performance.now() - startedAtRef.current));
    setDurationMs(elapsed);
    setPhase("finished");
    setBanner(won ? "ALL MISSIONS ACCOMPLISHED!" : "JET SHOT DOWN — MISSION FAILED");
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
    const w = container.clientWidth || 640;
    const h = 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0c192c");
    scene.fog = new THREE.FogExp2("#0f2744", 0.016);

    const camera = new THREE.PerspectiveCamera(58, w / h, 0.2, 160);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    // Golden-hour realistic lighting
    const hemi = new THREE.HemisphereLight("#bae6fd", "#0f172a", 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight("#fde68a", 2.8);
    sun.position.set(18, 28, -30);
    sun.castShadow = true;
    scene.add(sun);

    // Sun disc
    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 24, 24),
      new THREE.MeshBasicMaterial({ color: "#fef08a" })
    );
    sunDisc.position.set(22, 22, -85);
    scene.add(sunDisc);

    // Animated 3D Ocean
    const oceanGeo = new THREE.PlaneGeometry(180, 180, 44, 44);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: "#0369a1",
      metalness: 0.78,
      roughness: 0.22,
      flatShading: true,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.receiveShadow = true;
    scene.add(ocean);

    // Volumetric-style cloud puffs
    const cloudMat = new THREE.MeshStandardMaterial({ color: "#f1f5f9", roughness: 0.95, transparent: true, opacity: 0.75 });
    const clouds = [];
    for (let i = 0; i < 18; i += 1) {
      const c = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8 + Math.random() * 1.5, 1), cloudMat);
      c.scale.set(2.2, 0.7, 1.4);
      c.position.set((Math.random() - 0.5) * 90, 9 + Math.random() * 5, -Math.random() * 95);
      scene.add(c);
      clouds.push(c);
    }

    const playerJet = createJetMesh("#64748b", "#38bdf8");
    playerJet.position.set(0, 3.2, 0);
    scene.add(playerJet);

    let enemies = [];
    const bullets = [];
    const enemyShots = [];
    const explosions = [];

    const clearEntities = () => {
      enemies.forEach((e) => scene.remove(e.mesh));
      bullets.forEach((b) => scene.remove(b.mesh));
      enemyShots.forEach((s) => scene.remove(s.mesh));
      explosions.forEach((ex) => scene.remove(ex.mesh));
      enemies = [];
      bullets.length = 0;
      enemyShots.length = 0;
      explosions.length = 0;
    };

    const spawnExplosion = (pos, scale = 1) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.45 * scale, 12, 12),
        new THREE.MeshBasicMaterial({ color: "#f97316", transparent: true, opacity: 0.95 })
      );
      mesh.position.copy(pos);
      scene.add(mesh);
      explosions.push({ mesh, age: 0, scale });
    };

    const spawnMission = (mIdx) => {
      clearEntities();
      const m = MISSIONS[mIdx] || MISSIONS[0];
      for (let i = 0; i < m.bases; i += 1) {
        const mesh = createBaseMesh();
        mesh.position.set((i - (m.bases - 1) / 2) * 16 + (Math.random() - 0.5) * 5, 0, -28 - i * 16);
        scene.add(mesh);
        enemies.push({ type: "base", mesh, hp: 60, maxHp: 60, fireCd: 1.5 + Math.random() * 2 });
      }
      for (let i = 0; i < m.subs; i += 1) {
        const mesh = createSubmarineMesh();
        mesh.position.set((Math.random() - 0.5) * 28, 0.1, -22 - i * 14);
        scene.add(mesh);
        enemies.push({ type: "sub", mesh, hp: 45, maxHp: 45, phase: Math.random() * 6, fireCd: 2 + Math.random() * 2 });
      }
      for (let i = 0; i < m.jets; i += 1) {
        const mesh = createJetMesh("#991b1b", "#f97316");
        mesh.rotation.y = Math.PI;
        mesh.position.set((Math.random() - 0.5) * 26, 3.2 + Math.random() * 2.5, -30 - i * 12);
        scene.add(mesh);
        enemies.push({ type: "jet", mesh, hp: 30, maxHp: 30, dir: i % 2 === 0 ? 1 : -1, fireCd: 1.2 + Math.random() * 1.5 });
      }
      setBasesLeft(m.bases);
      setSubsLeft(m.subs);
      setJetsLeft(m.jets);
      setBanner(m.briefing);
    };
    spawnMissionRef.current = spawnMission;

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 640;
      camera.aspect = nw / h;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, h);
    };
    window.addEventListener("resize", onResize);

    let fireCooldown = 0;
    let currentMissionLocal = 0;
    let raf = 0;
    let last = performance.now();
    const posAttr = oceanGeo.attributes.position;

    const animate = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const tSec = now / 1000;

      // Animate ocean waves
      for (let i = 0; i < posAttr.count; i += 1) {
        const ox = posAttr.getX(i);
        const oz = posAttr.getZ(i);
        posAttr.setY(i, Math.sin(ox * 0.25 + tSec * 2.2) * 0.18 + Math.cos(oz * 0.25 + tSec * 1.8) * 0.18);
      }
      posAttr.needsUpdate = true;

      clouds.forEach((c) => {
        c.position.z += 4.5 * dt;
        if (c.position.z > 10) c.position.z = -95;
      });

      if (phaseRef.current === "playing") {
        // Player flight
        playerJet.position.x = THREE.MathUtils.clamp(playerJet.position.x + inputRef.current.x * 16 * dt, -18, 18);
        playerJet.position.y = THREE.MathUtils.clamp(playerJet.position.y + inputRef.current.y * 10 * dt, 1.4, 8.5);
        playerJet.rotation.z = THREE.MathUtils.lerp(playerJet.rotation.z, -inputRef.current.x * 0.55, 0.14);
        playerJet.rotation.x = THREE.MathUtils.lerp(playerJet.rotation.x, inputRef.current.y * 0.35, 0.14);

        fireCooldown = Math.max(0, fireCooldown - dt);
        if (inputRef.current.firing && fireCooldown <= 0) {
          fireCooldown = 0.13;
          const bMesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 8, 8),
            new THREE.MeshBasicMaterial({ color: "#38bdf8" })
          );
          bMesh.position.copy(playerJet.position).add(new THREE.Vector3(0, -0.05, -1.4));
          scene.add(bMesh);
          bullets.push({ mesh: bMesh, vel: new THREE.Vector3(0, 0, -52), dmg: 15, homing: false });
        }

        if (inputRef.current.missileQueued && statsRef.current.missiles > 0) {
          inputRef.current.missileQueued = false;
          statsRef.current.missiles -= 1;
          setMissiles(statsRef.current.missiles);
          const mMesh = new THREE.Mesh(
            new THREE.ConeGeometry(0.14, 0.7, 8),
            new THREE.MeshBasicMaterial({ color: "#facc15" })
          );
          mMesh.rotation.x = -Math.PI / 2;
          mMesh.position.copy(playerJet.position).add(new THREE.Vector3(0, -0.2, -1.2));
          scene.add(mMesh);
          bullets.push({ mesh: mMesh, vel: new THREE.Vector3(0, 0, -38), dmg: 50, homing: true });
        }

        // Bullets update
        for (let i = bullets.length - 1; i >= 0; i -= 1) {
          const b = bullets[i];
          if (b.homing && enemies.length > 0) {
            let nearest = enemies[0];
            let bestD = Infinity;
            for (const e of enemies) {
              const d = b.mesh.position.distanceTo(e.mesh.position);
              if (d < bestD) { bestD = d; nearest = e; }
            }
            const dir = nearest.mesh.position.clone().sub(b.mesh.position).normalize();
            b.vel.copy(dir.multiplyScalar(36));
          }
          b.mesh.position.addScaledVector(b.vel, dt);

          let hit = false;
          for (let j = enemies.length - 1; j >= 0; j -= 1) {
            const e = enemies[j];
            const radius = e.type === "base" ? 2.2 : e.type === "sub" ? 1.8 : 1.5;
            if (b.mesh.position.distanceTo(e.mesh.position) < radius) {
              hit = true;
              e.hp -= b.dmg;
              spawnExplosion(b.mesh.position, 0.6);
              if (e.hp <= 0) {
                spawnExplosion(e.mesh.position, 2.2);
                scene.remove(e.mesh);
                enemies.splice(j, 1);
                const pts = e.type === "base" ? 300 : e.type === "sub" ? 250 : 200;
                statsRef.current.score += pts;
                if (e.type === "base") statsRef.current.basesDestroyed += 1;
                if (e.type === "sub") statsRef.current.subsSunk += 1;
                setScore(statsRef.current.score);
              }
              break;
            }
          }
          if (hit || b.mesh.position.z < -85 || b.mesh.position.y < -1) {
            scene.remove(b.mesh);
            bullets.splice(i, 1);
          }
        }

        // Enemies update
        const dmgScale = difficulty === "hard" ? 16 : difficulty === "easy" ? 7 : 11;
        for (const e of enemies) {
          if (e.type === "sub") {
            e.phase += dt * 1.4;
            e.mesh.position.y = Math.sin(e.phase) > -0.25 ? 0.12 : -0.65;
            e.mesh.position.z += 1.4 * dt;
            if (e.mesh.position.z > -10) e.mesh.position.z = -45;
          } else if (e.type === "jet") {
            e.mesh.position.x += e.dir * 6.5 * dt;
            if (Math.abs(e.mesh.position.x) > 18) e.dir *= -1;
            e.mesh.position.z += 3.5 * dt;
            if (e.mesh.position.z > -6) e.mesh.position.z = -50;
          }
          e.fireCd -= dt;
          if (e.fireCd <= 0 && (e.type !== "sub" || e.mesh.position.y > 0)) {
            e.fireCd = (difficulty === "hard" ? 1.5 : 2.5) + Math.random() * 1.5;
            const sMesh = new THREE.Mesh(
              new THREE.SphereGeometry(0.16, 8, 8),
              new THREE.MeshBasicMaterial({ color: "#ef4444" })
            );
            sMesh.position.copy(e.mesh.position).add(new THREE.Vector3(0, 0.5, 0));
            const dir = playerJet.position.clone().sub(sMesh.position).normalize();
            scene.add(sMesh);
            enemyShots.push({ mesh: sMesh, vel: dir.multiplyScalar(22), dmg: dmgScale });
          }
        }

        // Enemy shots update
        for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
          const s = enemyShots[i];
          s.mesh.position.addScaledVector(s.vel, dt);
          if (s.mesh.position.distanceTo(playerJet.position) < 1.1) {
            spawnExplosion(playerJet.position, 1.0);
            statsRef.current.hp = Math.max(0, statsRef.current.hp - s.dmg);
            setHp(statsRef.current.hp);
            scene.remove(s.mesh);
            enemyShots.splice(i, 1);
            if (statsRef.current.hp <= 0) {
              finishCampaign(false);
            }
            continue;
          }
          if (s.mesh.position.z > 8 || s.mesh.position.y < -1) {
            scene.remove(s.mesh);
            enemyShots.splice(i, 1);
          }
        }

        const remBases = enemies.filter((e) => e.type === "base").length;
        const remSubs = enemies.filter((e) => e.type === "sub").length;
        const remJets = enemies.filter((e) => e.type === "jet").length;
        setBasesLeft(remBases);
        setSubsLeft(remSubs);
        setJetsLeft(remJets);

        if (enemies.length === 0 && phaseRef.current === "playing") {
          statsRef.current.missionsCleared += 1;
          statsRef.current.score += 500;
          setScore(statsRef.current.score);
          if (currentMissionLocal + 1 < MISSIONS.length) {
            currentMissionLocal += 1;
            setMissionIdx(currentMissionLocal);
            statsRef.current.hp = Math.min(100, statsRef.current.hp + 30);
            statsRef.current.missiles += 5;
            setHp(statsRef.current.hp);
            setMissiles(statsRef.current.missiles);
            spawnMission(currentMissionLocal);
          } else {
            finishCampaign(true);
          }
        }
      }

      // Explosions fade
      for (let i = explosions.length - 1; i >= 0; i -= 1) {
        const ex = explosions[i];
        ex.age += dt;
        ex.mesh.scale.setScalar(1 + ex.age * 4 * ex.scale);
        ex.mesh.material.opacity = Math.max(0, 1 - ex.age * 2.4);
        if (ex.age > 0.45) {
          scene.remove(ex.mesh);
          explosions.splice(i, 1);
        }
      }

      camera.position.set(playerJet.position.x * 0.65, playerJet.position.y + 1.85, 6.2);
      camera.lookAt(playerJet.position.x * 0.8, playerJet.position.y + 0.3, -24);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [difficulty, finishCampaign]);

  // Keyboard controls
  useEffect(() => {
    const down = (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") inputRef.current.x = -1;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") inputRef.current.x = 1;
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") inputRef.current.y = 1;
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") inputRef.current.y = -1;
      if (e.code === "Space") { e.preventDefault(); inputRef.current.firing = true; }
      if (e.key === "m" || e.key === "M" || e.key === "Shift") inputRef.current.missileQueued = true;
    };
    const up = (e) => {
      if (["ArrowLeft", "ArrowRight", "a", "A", "d", "D"].includes(e.key)) inputRef.current.x = 0;
      if (["ArrowUp", "ArrowDown", "w", "W", "s", "S"].includes(e.key)) inputRef.current.y = 0;
      if (e.code === "Space") inputRef.current.firing = false;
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
    statsRef.current = { basesDestroyed: 0, subsSunk: 0, missionsCleared: 0, score: 0, hp: 100, missiles: 8 };
    setMissionIdx(0);
    setHp(100);
    setMissiles(8);
    setScore(0);
    setPhase("playing");
    spawnMissionRef.current?.(0);
  };

  return (
    <GameShell
      game={game}
      actions={<DifficultySelector value={difficulty} onChange={setDifficulty} disabled={phase === "playing"} />}
    >
      <GameStats items={[
        { label: MISSIONS[missionIdx]?.name || "Mission", value: `Bases:${basesLeft} Subs:${subsLeft} Jets:${jetsLeft}` },
        { label: "Hull HP", value: `${hp}%` },
        { label: "Missiles", value: missiles },
        { label: "Score", value: score },
      ]} />

      <div className="stack" style={{ marginTop: "12px" }}>
        <div className="card" style={{ padding: "10px 14px", background: "#090d16", color: "#e2e8f0", borderColor: "#1e293b" }}>
          <strong style={{ color: "#38bdf8" }}>{MISSIONS[missionIdx]?.name}:</strong> {banner}
        </div>

        <div ref={mountRef} style={{ width: "100%", height: "360px", borderRadius: "10px", overflow: "hidden" }} />

        {/* Mobile & Desktop Controls */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <Button size="small" variant="secondary"
              onPointerDown={() => { inputRef.current.x = -1; }} onPointerUp={() => { inputRef.current.x = 0; }} onPointerLeave={() => { inputRef.current.x = 0; }}>◀ Left</Button>
            <Button size="small" variant="secondary"
              onPointerDown={() => { inputRef.current.y = 1; }} onPointerUp={() => { inputRef.current.y = 0; }} onPointerLeave={() => { inputRef.current.y = 0; }}>▲ Climb</Button>
            <Button size="small" variant="secondary"
              onPointerDown={() => { inputRef.current.y = -1; }} onPointerUp={() => { inputRef.current.y = 0; }} onPointerLeave={() => { inputRef.current.y = 0; }}>▼ Dive</Button>
            <Button size="small" variant="secondary"
              onPointerDown={() => { inputRef.current.x = 1; }} onPointerUp={() => { inputRef.current.x = 0; }} onPointerLeave={() => { inputRef.current.x = 0; }}>Right ▶</Button>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {phase === "playing" ? (
              <>
                <Button
                  onPointerDown={() => { inputRef.current.firing = true; }}
                  onPointerUp={() => { inputRef.current.firing = false; }}
                  onPointerLeave={() => { inputRef.current.firing = false; }}
                >
                  Fire Cannon (Space)
                </Button>
                <Button variant="secondary" disabled={missiles <= 0} onClick={() => { inputRef.current.missileQueued = true; }}>
                  Launch Missile (M)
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
