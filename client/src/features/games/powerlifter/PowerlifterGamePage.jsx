import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";

const WEIGHTS = [60, 85, 110, 135, 160, 190, 220];

function PowerlifterGamePage() {
  const game = findGame("powerlifter");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [phase, setPhase] = useState("idle"); // idle | playing | finished
  const [level, setLevel] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [maxWeight, setMaxWeight] = useState(0);
  const [lifts, setLifts] = useState(0);
  const [perfectLifts, setPerfectLifts] = useState(0);
  const [meterPos, setMeterPos] = useState(50);
  const [feedback, setFeedback] = useState("Press Start, then hit the green zone!");
  const [durationMs, setDurationMs] = useState(0);

  const mountRef = useRef(null);
  const liftTargetRef = useRef(0);
  const liftCurrentRef = useRef(0);
  const platesCountRef = useRef(1);
  const meterRef = useRef(50);
  const dirRef = useRef(1);
  const startedAtRef = useRef(0);
  const stateRef = useRef({ phase: "idle", level: 0, lives: 3, score: 0, maxWeight: 0, lifts: 0, perfectLifts: 0 });
  stateRef.current = { phase, level, lives, score, maxWeight, lifts, perfectLifts };

  const currentWeight = level < WEIGHTS.length ? WEIGHTS[level] : 220 + (level - WEIGHTS.length + 1) * 15;
  const zoneHalfWidth = Math.max(7, (difficulty === "easy" ? 20 : difficulty === "hard" ? 11 : 15) - level * 0.9);
  const speed = (difficulty === "easy" ? 68 : difficulty === "hard" ? 115 : 88) + level * 11;

  // Three.js 3D Stage
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const w = container.clientWidth || 560;
    const h = 290;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090d16");
    scene.fog = new THREE.Fog("#090d16", 5, 13);

    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 30);
    camera.position.set(0, 1.9, 4.2);
    camera.lookAt(0, 0.9, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight("#94a3b8", 0.6));
    const spot = new THREE.SpotLight("#ffffff", 45);
    spot.position.set(1.5, 5, 3);
    spot.castShadow = true;
    scene.add(spot);
    const rim = new THREE.PointLight("#4f46e5", 4, 9);
    rim.position.set(-2.5, 2, -1.5);
    scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.5, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.5, metalness: 0.2 })
    );
    floor.position.y = -0.07;
    floor.receiveShadow = true;
    scene.add(floor);

    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.48, 1.6),
      new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.6 })
    );
    bench.position.set(0, 0.24, 0);
    bench.castShadow = true;
    scene.add(bench);

    const athlete = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, 0.75, 8, 16),
      new THREE.MeshStandardMaterial({ color: "#4f46e5", roughness: 0.4 })
    );
    athlete.rotation.x = Math.PI / 2;
    athlete.position.set(0, 0.62, 0);
    scene.add(athlete);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 20, 20),
      new THREE.MeshStandardMaterial({ color: "#eab696", roughness: 0.5 })
    );
    head.position.set(0, 0.7, -0.58);
    scene.add(head);

    const barbellGroup = new THREE.Group();
    barbellGroup.position.set(0, 0.92, -0.2);
    scene.add(barbellGroup);

    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.6, 16),
      new THREE.MeshStandardMaterial({ color: "#e2e8f0", metalness: 0.9, roughness: 0.2 })
    );
    bar.rotation.z = Math.PI / 2;
    bar.castShadow = true;
    barbellGroup.add(bar);

    const plateMat = new THREE.MeshStandardMaterial({ color: "#ef4444", metalness: 0.4, roughness: 0.4 });
    const platePool = [];
    for (let i = 0; i < 6; i += 1) {
      const geo = new THREE.CylinderGeometry(0.28 - i * 0.015, 0.28 - i * 0.015, 0.06, 24);
      const left = new THREE.Mesh(geo, plateMat);
      left.rotation.z = Math.PI / 2;
      left.position.x = -0.82 - i * 0.075;
      const right = new THREE.Mesh(geo, plateMat);
      right.rotation.z = Math.PI / 2;
      right.position.x = 0.82 + i * 0.075;
      barbellGroup.add(left, right);
      platePool.push([left, right]);
    }

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 560;
      camera.aspect = nw / h;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, h);
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    const animate = () => {
      liftCurrentRef.current += (liftTargetRef.current - liftCurrentRef.current) * 0.16;
      barbellGroup.position.y = 0.92 + liftCurrentRef.current * 0.65;
      const activePlates = Math.min(6, platesCountRef.current);
      platePool.forEach(([l, r], idx) => {
        const visible = idx < activePlates;
        l.visible = visible;
        r.visible = visible;
      });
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
  }, []);

  const finishGame = useCallback((finalScore, finalMaxWeight, finalLifts, finalPerfect) => {
    const elapsed = Math.max(1000, Math.round(performance.now() - startedAtRef.current));
    setDurationMs(elapsed);
    setPhase("finished");
    submitCompletedResult({
      game: "powerlifter",
      difficulty,
      score: finalScore,
      durationMs: elapsed,
      metrics: {
        maxWeightKg: finalMaxWeight,
        liftsCompleted: finalLifts,
        perfectLifts: finalPerfect,
      },
    });
  }, [difficulty, submitCompletedResult]);

  // Power meter loop
  useEffect(() => {
    if (phase !== "playing") return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      meterRef.current += dirRef.current * speed * dt;
      if (meterRef.current >= 100) {
        meterRef.current = 100;
        dirRef.current = -1;
      } else if (meterRef.current <= 0) {
        meterRef.current = 0;
        dirRef.current = 1;
      }
      setMeterPos(meterRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, speed]);

  const attemptLift = useCallback(() => {
    if (stateRef.current.phase !== "playing") return;
    const dist = Math.abs(meterRef.current - 50);
    if (dist <= zoneHalfWidth) {
      const isPerfect = dist <= 4;
      const gained = Math.round(currentWeight * (isPerfect ? 2 : 1.2));
      const nextScore = stateRef.current.score + gained;
      const nextLifts = stateRef.current.lifts + 1;
      const nextPerfect = stateRef.current.perfectLifts + (isPerfect ? 1 : 0);
      const nextMax = Math.max(stateRef.current.maxWeight, currentWeight);
      const nextLevel = stateRef.current.level + 1;

      liftTargetRef.current = 1;
      setTimeout(() => { liftTargetRef.current = 0; }, 420);
      platesCountRef.current = Math.min(6, nextLevel + 1);

      setScore(nextScore);
      setLifts(nextLifts);
      setPerfectLifts(nextPerfect);
      setMaxWeight(nextMax);
      setLevel(nextLevel);
      setFeedback(isPerfect ? `PERFECT ${currentWeight}kg! +${gained} pts` : `Clean ${currentWeight}kg lift! +${gained} pts`);
    } else {
      const nextLives = stateRef.current.lives - 1;
      setLives(nextLives);
      setFeedback(`Missed ${currentWeight}kg! ${nextLives} ${nextLives === 1 ? "attempt" : "attempts"} left.`);
      if (nextLives <= 0) {
        finishGame(stateRef.current.score, stateRef.current.maxWeight, stateRef.current.lifts, stateRef.current.perfectLifts);
      }
    }
  }, [currentWeight, finishGame, zoneHalfWidth]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.code === "Space" && stateRef.current.phase === "playing") {
        e.preventDefault();
        attemptLift();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attemptLift]);

  const startGame = () => {
    beginGameRun();
    startedAtRef.current = performance.now();
    platesCountRef.current = 1;
    liftTargetRef.current = 0;
    meterRef.current = 10;
    dirRef.current = 1;
    setLevel(0);
    setLives(3);
    setScore(0);
    setMaxWeight(0);
    setLifts(0);
    setPerfectLifts(0);
    setFeedback("Tap LIFT or press Space in the green zone!");
    setPhase("playing");
  };

  return (
    <GameShell
      game={game}
      actions={<DifficultySelector value={difficulty} onChange={setDifficulty} disabled={phase === "playing"} />}
    >
      <GameStats items={[
        { label: "Barbell", value: `${currentWeight} kg` },
        { label: "Max PR", value: `${maxWeight} kg` },
        { label: "Score", value: score },
        { label: "Attempts Left", value: lives },
      ]} />

      <div className="stack" style={{ marginTop: "12px" }}>
        <div ref={mountRef} onPointerDown={attemptLift} style={{ width: "100%", height: "290px", borderRadius: "10px", overflow: "hidden", cursor: "pointer", touchAction: "manipulation", userSelect: "none" }} />

        <div style={{ background: "#0f172a", padding: "14px", borderRadius: "10px", color: "#f8fafc" }}>
          <div style={{ position: "relative", height: "22px", borderRadius: "999px", background: "#1e293b", overflow: "hidden" }}>
            <div style={{
              position: "absolute",
              left: `${50 - zoneHalfWidth}%`,
              width: `${zoneHalfWidth * 2}%`,
              top: 0,
              bottom: 0,
              background: "rgba(16, 185, 129, 0.45)",
              borderLeft: "2px solid #10b981",
              borderRight: "2px solid #10b981",
            }} />
            <div style={{
              position: "absolute",
              left: `calc(${meterPos}% - 4px)`,
              width: "8px",
              top: 0,
              bottom: 0,
              borderRadius: "999px",
              background: "#38bdf8",
              boxShadow: "0 0 10px #38bdf8",
            }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "10px", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "13px", color: "#cbd5e1" }}>{feedback}</span>
            {phase === "playing" ? (
              <Button onClick={attemptLift}>LIFT {currentWeight}kg</Button>
            ) : (
              <Button onClick={startGame}>{phase === "finished" ? "Lift Again" : "Start Lifting"}</Button>
            )}
          </div>
        </div>

        {phase === "finished" && (
          <GameResultPanel
            title="Workout Complete"
            score={score}
            durationMs={durationMs}
            metrics={[
              { label: "Max PR", value: `${maxWeight} kg` },
              { label: "Lifts", value: lifts },
              { label: "Perfect Lifts", value: perfectLifts },
            ]}
            onReplay={startGame}
          />
        )}
      </div>
    </GameShell>
  );
}

export default PowerlifterGamePage;
