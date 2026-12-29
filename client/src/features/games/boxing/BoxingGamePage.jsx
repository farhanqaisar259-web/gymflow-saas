import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";

const MOVES = [
  { id: "left", label: "Left Jab (A / ←)", short: "JAB" },
  { id: "center", label: "Uppercut (S / ↓)", short: "UPPERCUT" },
  { id: "right", label: "Right Hook (D / →)", short: "HOOK" },
];

function BoxingGamePage() {
  const game = findGame("boxing");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [phase, setPhase] = useState("idle");
  const [timeLeft, setTimeLeft] = useState(45);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [landed, setLanded] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [targetMove, setTargetMove] = useState("left");
  const [statusText, setStatusText] = useState("Hit the glowing punch cue!");

  const mountRef = useRef(null);
  const bagVelRef = useRef({ x: 0, z: 0 });
  const gloveSwingRef = useRef({ left: 0, right: 0 });
  const stateRef = useRef({ phase: "idle", score: 0, combo: 0, maxCombo: 0, landed: 0, attempts: 0, targetMove: "left" });
  stateRef.current = { phase, score, combo, maxCombo, landed, attempts, targetMove };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const w = container.clientWidth || 560;
    const h = 290;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090d16");
    const camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 30);
    camera.position.set(0, 1.45, 3.6);
    camera.lookAt(0, 1.25, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight("#94a3b8", 0.65));
    const key = new THREE.DirectionalLight("#ffffff", 2.2);
    key.position.set(2, 4, 3);
    scene.add(key);
    const rim = new THREE.PointLight("#ef4444", 3, 8);
    rim.position.set(-2, 2, -1);
    scene.add(rim);

    // Ring floor
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.2, 0.1, 48),
      new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.6 })
    );
    floor.position.y = -0.05;
    scene.add(floor);

    // Hanging Heavy Bag pivot at ceiling
    const bagPivot = new THREE.Group();
    bagPivot.position.set(0, 2.75, 0);
    scene.add(bagPivot);

    const chain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.75, 8),
      new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.8 })
    );
    chain.position.y = -0.37;
    bagPivot.add(chain);

    const bag = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.95, 10, 20),
      new THREE.MeshStandardMaterial({ color: "#dc2626", roughness: 0.45, metalness: 0.1 })
    );
    bag.position.y = -1.3;
    bagPivot.add(bag);

    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.33, 0.33, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.4 })
    );
    belt.position.y = -1.2;
    bagPivot.add(belt);

    // Boxing Gloves
    const gloveMat = new THREE.MeshStandardMaterial({ color: "#4f46e5", roughness: 0.35 });
    const leftGlove = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), gloveMat);
    leftGlove.position.set(-0.55, 0.95, 1.15);
    const rightGlove = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), gloveMat);
    rightGlove.position.set(0.55, 0.95, 1.15);
    scene.add(leftGlove, rightGlove);

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 560;
      camera.aspect = nw / h;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, h);
    };
    window.addEventListener("resize", onResize);

    let angleX = 0;
    let angleZ = 0;
    let raf = 0;
    const animate = () => {
      bagVelRef.current.x -= angleX * 0.08;
      bagVelRef.current.z -= angleZ * 0.08;
      bagVelRef.current.x *= 0.88;
      bagVelRef.current.z *= 0.88;
      angleX += bagVelRef.current.x;
      angleZ += bagVelRef.current.z;
      bagPivot.rotation.set(angleX, 0, angleZ);

      gloveSwingRef.current.left *= 0.8;
      gloveSwingRef.current.right *= 0.8;
      leftGlove.position.z = 1.15 - gloveSwingRef.current.left * 0.85;
      rightGlove.position.z = 1.15 - gloveSwingRef.current.right * 0.85;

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

  const pickNextMove = () => MOVES[Math.floor(Math.random() * MOVES.length)].id;

  const finishRound = useCallback(() => {
    const s = stateRef.current;
    setPhase("finished");
    const acc = s.attempts > 0 ? Number(((s.landed / s.attempts) * 100).toFixed(1)) : 0;
    submitCompletedResult({
      game: "boxing",
      difficulty,
      score: s.score,
      durationMs: 45000,
      metrics: {
        punchesLanded: s.landed,
        maxCombo: s.maxCombo,
        accuracy: acc,
      },
    });
  }, [difficulty, submitCompletedResult]);

  useEffect(() => {
    if (phase !== "playing") return undefined;
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timer);
          finishRound();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [finishRound, phase]);

  const throwPunch = useCallback((moveId) => {
    if (stateRef.current.phase !== "playing") return;
    const nextAttempts = stateRef.current.attempts + 1;
    setAttempts(nextAttempts);

    if (moveId === "left") gloveSwingRef.current.left = 1;
    else if (moveId === "right") gloveSwingRef.current.right = 1;
    else { gloveSwingRef.current.left = 0.8; gloveSwingRef.current.right = 0.8; }

    if (moveId === stateRef.current.targetMove) {
      const nextCombo = stateRef.current.combo + 1;
      const mult = Math.min(5, 1 + Math.floor(nextCombo / 4));
      const pts = 25 * mult;
      const nextScore = stateRef.current.score + pts;
      bagVelRef.current.x = -0.14;
      bagVelRef.current.z = moveId === "left" ? 0.12 : moveId === "right" ? -0.12 : 0;

      setCombo(nextCombo);
      setMaxCombo((m) => Math.max(m, nextCombo));
      setLanded((l) => l + 1);
      setScore(nextScore);
      setTargetMove(pickNextMove());
      setStatusText(`BOOM! +${pts} pts (${mult}x combo)`);
    } else {
      setCombo(0);
      setStatusText("Miss! Follow the glowing cue!");
    }
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (stateRef.current.phase !== "playing") return;
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") throwPunch("left");
      if (e.key === "s" || e.key === "S" || e.key === "ArrowDown") throwPunch("center");
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") throwPunch("right");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [throwPunch]);

  const startRound = () => {
    beginGameRun();
    setTimeLeft(45);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setLanded(0);
    setAttempts(0);
    setTargetMove(pickNextMove());
    setStatusText("Go! Match the highlighted punch!");
    setPhase("playing");
  };

  const accuracy = attempts > 0 ? Math.round((landed / attempts) * 100) : 100;

  return (
    <GameShell
      game={game}
      actions={<DifficultySelector value={difficulty} onChange={setDifficulty} disabled={phase === "playing"} />}
    >
      <GameStats items={[
        { label: "Time", value: `${timeLeft}s` },
        { label: "Score", value: score },
        { label: "Combo", value: `${combo}x` },
        { label: "Accuracy", value: `${accuracy}%` },
      ]} />

      <div className="stack" style={{ marginTop: "12px" }}>
        <div ref={mountRef} style={{ width: "100%", height: "290px", borderRadius: "10px", overflow: "hidden" }} />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" }}>
          {MOVES.map((m) => {
            const isTarget = phase === "playing" && targetMove === m.id;
            return (
              <Button
                key={m.id}
                variant={isTarget ? "primary" : "secondary"}
                disabled={phase !== "playing"}
                onClick={() => throwPunch(m.id)}
              >
                {m.short}
              </Button>
            );
          })}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <span className="muted">{statusText}</span>
          {phase !== "playing" && (
            <Button onClick={startRound}>{phase === "finished" ? "Fight Again" : "Start 45s Round"}</Button>
          )}
        </div>

        {phase === "finished" && (
          <GameResultPanel
            title="Round Complete"
            score={score}
            durationMs={45000}
            metrics={[
              { label: "Punches Landed", value: landed },
              { label: "Max Combo", value: `${maxCombo}x` },
              { label: "Accuracy", value: `${accuracy}%` },
            ]}
            onReplay={startRound}
          />
        )}
      </div>
    </GameShell>
  );
}

export default BoxingGamePage;
