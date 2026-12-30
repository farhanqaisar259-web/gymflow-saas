import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";

function HoopGamePage() {
  const game = findGame("hoop");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [phase, setPhase] = useState("idle");
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [baskets, setBaskets] = useState(0);
  const [swishes, setSwishes] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [aimPos, setAimPos] = useState(50);
  const [feedback, setFeedback] = useState("Tap Shoot when the aim marker lines up!");

  const mountRef = useRef(null);
  const aimRef = useRef(50);
  const aimDirRef = useRef(1);
  const hoopXRef = useRef(0);
  const ballFlightRef = useRef({ active: false, t: 0, startX: 0, targetX: 0, made: false, swish: false });
  const stateRef = useRef({ phase: "idle", score: 0, baskets: 0, swishes: 0, streak: 0, bestStreak: 0 });
  stateRef.current = { phase, score, baskets, swishes, streak, bestStreak };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const w = container.clientWidth || 560;
    const h = 290;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090d16");
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 40);
    camera.position.set(0, 2.0, 5.2);
    camera.lookAt(0, 2.2, -1.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight("#94a3b8", 0.7));
    const key = new THREE.DirectionalLight("#ffffff", 2.0);
    key.position.set(2, 5, 4);
    scene.add(key);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.7 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const hoopGroup = new THREE.Group();
    hoopGroup.position.set(0, 2.6, -1.8);
    scene.add(hoopGroup);

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.1, 0.08),
      new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.3 })
    );
    board.position.set(0, 0.45, -0.35);
    hoopGroup.add(board);

    const square = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.45, 0.09),
      new THREE.MeshStandardMaterial({ color: "#ef4444" })
    );
    square.position.set(0, 0.25, -0.34);
    hoopGroup.add(square);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.035, 12, 32),
      new THREE.MeshStandardMaterial({ color: "#f97316", metalness: 0.5, roughness: 0.3 })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0, 0.08);
    hoopGroup.add(rim);

    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.22, 0.48, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: "#e2e8f0", wireframe: true })
    );
    net.position.set(0, -0.25, 0.08);
    hoopGroup.add(net);

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 20, 20),
      new THREE.MeshStandardMaterial({ color: "#ea580c", roughness: 0.5 })
    );
    ball.position.set(0, 1.15, 2.6);
    scene.add(ball);

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 560;
      camera.aspect = nw / h;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, h);
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    let tNow = 0;
    const animate = () => {
      tNow += 0.025;
      if (stateRef.current.streak >= 3 && stateRef.current.phase === "playing") {
        hoopXRef.current = Math.sin(tNow * 1.4) * 0.9;
      } else {
        hoopXRef.current *= 0.9;
      }
      hoopGroup.position.x = hoopXRef.current;

      const fl = ballFlightRef.current;
      if (fl.active) {
        fl.t += 0.045;
        const p = Math.min(1, fl.t);
        ball.position.x = fl.startX + (fl.targetX - fl.startX) * p;
        ball.position.z = 2.6 + (-1.72 - 2.6) * p;
        const arc = Math.sin(p * Math.PI) * 2.1;
        ball.position.y = 1.15 + (2.6 - 1.15) * p + arc;
        ball.rotation.x -= 0.18;
        if (p >= 1) {
          fl.active = false;
          ball.position.set(0, 1.15, 2.6);
        }
      }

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

  const finishRound = useCallback(() => {
    const s = stateRef.current;
    setPhase("finished");
    submitCompletedResult({
      game: "hoop",
      difficulty,
      score: s.score,
      durationMs: 60000,
      metrics: {
        basketsMade: s.baskets,
        swishes: s.swishes,
        bestStreak: s.bestStreak,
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

  useEffect(() => {
    if (phase !== "playing") return undefined;
    let raf = 0;
    let last = performance.now();
    const speed = difficulty === "easy" ? 72 : difficulty === "hard" ? 128 : 96;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      aimRef.current += aimDirRef.current * speed * dt;
      if (aimRef.current >= 100) { aimRef.current = 100; aimDirRef.current = -1; }
      else if (aimRef.current <= 0) { aimRef.current = 0; aimDirRef.current = 1; }
      setAimPos(aimRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [difficulty, phase]);

  const shoot = useCallback(() => {
    if (stateRef.current.phase !== "playing" || ballFlightRef.current.active) return;
    const err = Math.abs(aimRef.current - 50);
    const made = err <= (difficulty === "hard" ? 12 : 16);
    const swish = err <= 5;
    ballFlightRef.current = {
      active: true,
      t: 0,
      startX: 0,
      targetX: hoopXRef.current + (aimRef.current - 50) * 0.03,
      made,
      swish,
    };
    if (made) {
      const nextStreak = stateRef.current.streak + 1;
      const pts = (swish ? 150 : 100) + nextStreak * 15;
      setBaskets((b) => b + 1);
      if (swish) setSwishes((s) => s + 1);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setScore((s) => s + pts);
      setFeedback(swish ? `SWISH! +${pts} pts (${nextStreak} streak)` : `Bucket! +${pts} pts`);
    } else {
      setStreak(0);
      setFeedback("Rim out! Line it up with the center!");
    }
  }, [difficulty]);

  const startRound = () => {
    beginGameRun();
    setTimeLeft(60);
    setScore(0);
    setBaskets(0);
    setSwishes(0);
    setStreak(0);
    setBestStreak(0);
    setFeedback("Tap SHOOT when the marker hits center!");
    setPhase("playing");
  };

  return (
    <GameShell
      game={game}
      actions={<DifficultySelector value={difficulty} onChange={setDifficulty} disabled={phase === "playing"} />}
    >
      <GameStats items={[
        { label: "Time", value: `${timeLeft}s` },
        { label: "Score", value: score },
        { label: "Baskets", value: baskets },
        { label: "Streak", value: streak },
      ]} />

      <div className="stack" style={{ marginTop: "12px" }}>
        <div ref={mountRef} onPointerDown={shoot} style={{ width: "100%", height: "290px", borderRadius: "10px", overflow: "hidden", cursor: "pointer", touchAction: "manipulation", userSelect: "none" }} />

        <div style={{ background: "#0f172a", padding: "14px", borderRadius: "10px", color: "#f8fafc" }}>
          <div style={{ position: "relative", height: "20px", borderRadius: "999px", background: "#1e293b", overflow: "hidden" }}>
            <div style={{ position: "absolute", left: "35%", width: "30%", top: 0, bottom: 0, background: "rgba(249, 115, 22, 0.45)", borderLeft: "2px solid #f97316", borderRight: "2px solid #f97316" }} />
            <div style={{ position: "absolute", left: `calc(${aimPos}% - 4px)`, width: "8px", top: 0, bottom: 0, borderRadius: "999px", background: "#facc15" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "10px", flexWrap: "wrap", gap: "8px" }}>
            <span style={{ fontSize: "13px", color: "#cbd5e1" }}>{feedback}</span>
            {phase === "playing" ? (
              <Button onClick={shoot}>SHOOT</Button>
            ) : (
              <Button onClick={startRound}>{phase === "finished" ? "Play Again" : "Start 60s Shootout"}</Button>
            )}
          </div>
        </div>

        {phase === "finished" && (
          <GameResultPanel
            title="Shootout Complete"
            score={score}
            durationMs={60000}
            metrics={[
              { label: "Baskets", value: baskets },
              { label: "Swishes", value: swishes },
              { label: "Best Streak", value: bestStreak },
            ]}
            onReplay={startRound}
          />
        )}
      </div>
    </GameShell>
  );
}

export default HoopGamePage;
