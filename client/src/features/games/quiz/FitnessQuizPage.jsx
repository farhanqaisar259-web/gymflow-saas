import { useCallback, useEffect, useRef, useState } from "react";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";

const CURATED_BANK = [
  { id: "q1", q: "Which macronutrient provides 9 calories per gram?", opts: ["Protein", "Carbohydrates", "Fats", "Fiber"], ans: 2, exp: "Fats provide 9 kcal/g, whereas protein and carbs provide 4 kcal/g." },
  { id: "q2", q: "Which muscle group is the primary mover in a flat barbell bench press?", opts: ["Latissimus dorsi", "Pectoralis major", "Biceps brachii", "Gastrocnemius"], ans: 1, exp: "The pectoralis major drives horizontal adduction during bench press." },
  { id: "q3", q: "What is the recommended daily protein range per kg for hypertrophy?", opts: ["0.4 - 0.6 g/kg", "0.8 - 1.0 g/kg", "1.6 - 2.2 g/kg", "4.0 - 5.0 g/kg"], ans: 2, exp: "Sports nutrition research supports 1.6 to 2.2 g/kg/day for muscle growth." },
  { id: "q4", q: "Which energy system dominates a 10-second all-out sprint or 1-rep max lift?", opts: ["Aerobic oxidative", "ATP-PC (Phosphagen)", "Beta-oxidation", "Ketogenesis"], ans: 1, exp: "The ATP-PC system delivers instant burst power for ~10 seconds." },
  { id: "q5", q: "Which exercise is a compound lower-body movement?", opts: ["Leg extension", "Calf raise", "Barbell back squat", "Bicep curl"], ans: 2, exp: "Back squats recruit quads, glutes, hamstrings, and core together." },
  { id: "q6", q: "Why is sleep (7-9 hours) critical after strength training?", opts: ["It stops protein digestion", "Growth hormone & tissue repair peak during deep sleep", "It reduces blood oxygen", "It replaces water intake"], ans: 1, exp: "Muscle protein synthesis and recovery hormones peak during deep sleep." },
  { id: "q7", q: "What does progressive overload mean?", opts: ["Changing exercises daily randomly", "Gradually increasing weight, reps, or volume over time", "Training only cardio", "Skipping rest days"], ans: 1, exp: "Gradual increases in mechanical tension force muscles to adapt and grow." },
  { id: "q8", q: "Which vitamin is synthesized in skin via sunlight and supports bone & testosterone health?", opts: ["Vitamin C", "Vitamin D", "Vitamin B12", "Vitamin K"], ans: 1, exp: "Vitamin D acts as a steroid-like hormone supporting bone density and immunity." },
  { id: "q9", q: "Which muscle makes up roughly two-thirds of your upper arm size?", opts: ["Biceps", "Triceps", "Deltoids", "Brachioradialis"], ans: 1, exp: "The triceps has three heads and accounts for ~60-65% of upper arm mass." },
  { id: "q10", q: "During fat loss, why should protein intake stay high?", opts: ["To store extra fat", "To preserve lean muscle mass and increase satiety", "To stop sweating", "To eliminate carbs completely"], ans: 1, exp: "High protein protects muscle tissue while in a calorie deficit." },
  { id: "q11", q: "What is the main role of electrolytes (sodium, potassium, magnesium) during heavy sweat?", opts: ["Muscle contraction & nerve signaling", "Increasing body fat", "Blocking hydration", "Slowing heart rate to zero"], ans: 0, exp: "Electrolytes prevent cramps and keep fluid balance and nerve firing sharp." },
  { id: "q12", q: "Which movement targets the posterior chain most effectively?", opts: ["Romanian deadlift", "Leg extension", "Chest fly", "Wrist curl"], ans: 0, exp: "RDLs load hamstrings, glutes, and spinal erectors." },
  { id: "q13", q: "What does RPE 8 mean on a strength set?", opts: ["8 reps left in reserve", "About 2 reps left in the tank", "80% body fat", "8 minutes rest"], ans: 1, exp: "RPE 8 means you could have done roughly 2 more reps with good form." },
  { id: "q14", q: "Creatine monohydrate primarily helps by:", opts: ["Increasing phosphocreatine stores for extra reps", "Burning fat directly without diet", "Replacing sleep", "Dehydrating muscles"], ans: 0, exp: "Creatine boosts ATP regeneration during high-intensity sets." },
  { id: "q15", q: "Which grip targets the latissimus dorsi width in pull-ups?", opts: ["Pronated wide/medium grip", "One-finger grip", "Wrist-only hang", "Reverse leg hang"], ans: 0, exp: "Overhand pronated pull-ups strongly recruit the lats and teres major." },
  { id: "q16", q: "What is NEAT in fat-loss science?", opts: ["Non-Exercise Activity Thermogenesis (walking, fidgeting)", "No Eating After Two", "New Aerobic Energy Test", "Nighttime Endurance Training"], ans: 0, exp: "NEAT accounts for daily movement outside formal workouts." },
  { id: "q17", q: "Which warm-up style is best right before heavy squats?", opts: ["Static 2-minute hamstring holds", "Dynamic mobility + light ramp-up sets", "Zero warm-up", "Ice bath"], ans: 1, exp: "Dynamic warm-ups and ramp-up sets increase blood flow without reducing force." },
  { id: "q18", q: "How many calories are in 1 gram of protein?", opts: ["2 kcal", "4 kcal", "7 kcal", "9 kcal"], ans: 1, exp: "Both protein and carbohydrates provide 4 kcal per gram." },
  { id: "q19", q: "Which part of the shoulder gives the wide 'capped' look?", opts: ["Lateral (side) deltoid", "Front deltoid only", "Rotator cuff only", "Upper trap only"], ans: 0, exp: "Lateral raises target the side delts for shoulder width." },
  { id: "q20", q: "What happens if you only do crunches for belly fat?", opts: ["Spot-reduces belly fat in 3 days", "Strengthens abs, but fat loss requires an overall calorie deficit", "Turns fat directly into muscle", "Stops digestion"], ans: 1, exp: "Spot reduction is a myth; overall calorie deficit reduces body fat." },
];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateDynamicQuestion(idx) {
  const kind = idx % 4;
  if (kind === 0) {
    const w = 55 + Math.floor(Math.random() * 45);
    const ans = Math.round(w * 1.8);
    const opts = shuffle([ans, ans - 35, ans + 40, Math.round(w * 0.8)]);
    return {
      id: `dyn-prot-${Date.now()}-${idx}`,
      q: `A ${w} kg athlete wants optimal muscle gain (1.8 g/kg). About how much daily protein should they target?`,
      opts: opts.map((v) => `${v}g`),
      ans: opts.indexOf(ans),
      exp: `${w} kg × 1.8 g/kg = ~${ans}g protein per day.`,
    };
  }
  if (kind === 1) {
    const p = (20 + Math.floor(Math.random() * 25)) * 2;
    const c = (30 + Math.floor(Math.random() * 35)) * 2;
    const f = 10 + Math.floor(Math.random() * 15);
    const kcal = p * 4 + c * 4 + f * 9;
    const opts = shuffle([kcal, kcal + 120, kcal - 140, kcal + 260]);
    return {
      id: `dyn-kcal-${Date.now()}-${idx}`,
      q: `A post-workout meal has ${p}g protein, ${c}g carbs, and ${f}g fat. Total calories?`,
      opts: opts.map((v) => `${v} kcal`),
      ans: opts.indexOf(kcal),
      exp: `(${p}×4) + (${c}×4) + (${f}×9) = ${kcal} kcal.`,
    };
  }
  if (kind === 2) {
    const w = 60 + Math.floor(Math.random() * 35);
    const liters = Number((w * 0.035).toFixed(1));
    const opts = shuffle([liters, Number((liters + 1.4).toFixed(1)), Number((liters - 0.9).toFixed(1)), Number((liters + 2.5).toFixed(1))]);
    return {
      id: `dyn-water-${Date.now()}-${idx}`,
      q: `Using 35 ml/kg baseline hydration, how much daily water does a ${w} kg member need?`,
      opts: opts.map((v) => `${v} L`),
      ans: opts.indexOf(liters),
      exp: `${w} × 0.035 = ${liters} liters daily.`,
    };
  }
  const orm = 80 + Math.floor(Math.random() * 12) * 10;
  const target = Math.round(orm * 0.75);
  const opts = shuffle([target, target - 15, target + 20, orm]);
  return {
    id: `dyn-1rm-${Date.now()}-${idx}`,
    q: `If a lifter's 1-Rep Max squat is ${orm} kg, what is their 75% working weight for hypertrophy sets?`,
    opts: opts.map((v) => `${v} kg`),
    ans: opts.indexOf(target),
    exp: `75% of ${orm} kg = ${target} kg.`,
  };
}

const SEEN_KEY = "gymflow:quiz:seen:v1";

function buildFreshRound(count = 8) {
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch { seen = []; }
  const seenSet = new Set(seen);
  let unseen = CURATED_BANK.filter((q) => !seenSet.has(q.id));
  if (unseen.length < 5) {
    seen = [];
    unseen = [...CURATED_BANK];
  }
  const pickedCurated = shuffle(unseen).slice(0, Math.min(5, count));
  const nextSeen = [...new Set([...seen, ...pickedCurated.map((q) => q.id)])];
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(nextSeen)); } catch {}

  const dynamicCount = Math.max(0, count - pickedCurated.length);
  const dynamic = Array.from({ length: dynamicCount }, (_, idx) => generateDynamicQuestion(idx));
  return shuffle([...pickedCurated, ...dynamic]);
}

function FitnessQuizPage() {
  const game = findGame("quiz");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [phase, setPhase] = useState("idle");
  const [questions, setQuestions] = useState([]);
  const [index, setIndex] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState(null);
  const [timeLeft, setTimeLeft] = useState(12);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const startedAtRef = useRef(0);

  const timePerQ = difficulty === "easy" ? 16 : difficulty === "hard" ? 8 : 12;
  const currentQ = questions[index] || null;

  const finishQuiz = useCallback((finalScore, finalCorrect, finalBestStreak, totalQ) => {
    const elapsed = Math.max(1000, Math.round(performance.now() - startedAtRef.current));
    setPhase("finished");
    submitCompletedResult({
      game: "quiz",
      difficulty,
      score: finalScore,
      durationMs: elapsed,
      metrics: {
        correctAnswers: finalCorrect,
        totalQuestions: totalQ,
        bestStreak: finalBestStreak,
      },
    });
  }, [difficulty, submitCompletedResult]);

  useEffect(() => {
    if (phase !== "playing" || selectedOpt !== null) return undefined;
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timer);
          setSelectedOpt(-1);
          setStreak(0);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, selectedOpt, index]);

  const answerQuestion = (optIdx) => {
    if (phase !== "playing" || selectedOpt !== null || !currentQ) return;
    setSelectedOpt(optIdx);
    if (optIdx === currentQ.ans) {
      const nextStreak = streak + 1;
      const pts = 100 + timeLeft * 10 + nextStreak * 20;
      setScore((s) => s + pts);
      setCorrect((c) => c + 1);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
    } else {
      setStreak(0);
    }
  };

  const nextQuestion = () => {
    if (index + 1 >= questions.length) {
      finishQuiz(score, correct, bestStreak, questions.length);
    } else {
      setIndex((i) => i + 1);
      setSelectedOpt(null);
      setTimeLeft(timePerQ);
    }
  };

  const startQuiz = () => {
    beginGameRun();
    startedAtRef.current = performance.now();
    const fresh = buildFreshRound(8);
    setQuestions(fresh);
    setIndex(0);
    setSelectedOpt(null);
    setTimeLeft(timePerQ);
    setScore(0);
    setCorrect(0);
    setStreak(0);
    setBestStreak(0);
    setPhase("playing");
  };

  return (
    <GameShell
      game={game}
      actions={<DifficultySelector value={difficulty} onChange={setDifficulty} disabled={phase === "playing"} />}
    >
      <GameStats items={[
        { label: "Question", value: phase === "idle" ? "0 / 8" : `${Math.min(index + 1, questions.length)} / ${questions.length}` },
        { label: "Timer", value: `${timeLeft}s` },
        { label: "Score", value: score },
        { label: "Streak", value: `${streak}x` },
      ]} />

      <div className="stack" style={{ marginTop: "14px" }}>
        {phase === "idle" && (
          <div className="card">
            <h2>Real-Time Non-Repeating Fitness Quiz</h2>
            <p className="muted">Every round mixes unseen fitness science questions with live randomized nutrition &amp; 1RM calculations — never the same loop!</p>
            <Button onClick={startQuiz}>Start Fresh Challenge</Button>
          </div>
        )}

        {phase === "playing" && currentQ && (
          <div className="card stack">
            <h2 style={{ margin: 0 }}>{currentQ.q}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px" }}>
              {currentQ.opts.map((opt, idx) => {
                let variant = "secondary";
                if (selectedOpt !== null) {
                  if (idx === currentQ.ans) variant = "primary";
                  else if (idx === selectedOpt) variant = "danger";
                }
                return (
                  <Button key={idx} variant={variant} disabled={selectedOpt !== null} onClick={() => answerQuestion(idx)}>
                    {opt}
                  </Button>
                );
              })}
            </div>
            {selectedOpt !== null && (
              <div style={{ padding: "12px", borderRadius: "8px", background: "#f8fafc", border: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                <span>{selectedOpt === currentQ.ans ? "✅ Correct! " : "❌ "} {currentQ.exp}</span>
                <Button onClick={nextQuestion}>{index + 1 >= questions.length ? "Finish Quiz" : "Next Question →"}</Button>
              </div>
            )}
          </div>
        )}

        {phase === "finished" && (
          <GameResultPanel
            title="Challenge Complete"
            score={score}
            durationMs={Math.max(1000, Math.round(performance.now() - startedAtRef.current))}
            metrics={[
              { label: "Correct", value: `${correct} / ${questions.length}` },
              { label: "Best Streak", value: `${bestStreak}x` },
            ]}
            onReplay={startQuiz}
          />
        )}
      </div>
    </GameShell>
  );
}

export default FitnessQuizPage;
