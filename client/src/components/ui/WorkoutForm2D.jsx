import { useEffect, useRef } from "react";

function drawLimb(ctx, x1, y1, x2, y2, width, color) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.stroke();
}

function WorkoutForm2D({ exercise = "curls", onRep }) {
  const canvasRef = useRef(null);
  const onRepRef = useRef(onRep);
  onRepRef.current = onRep;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let raf = 0;
    let lastPhase = 0;
    const start = performance.now();

    const render = (now) => {
      const t = (now - start) / 1000;
      const cycle = (Math.sin(t * 2.5 - Math.PI / 2) + 1) / 2; // 0..1 smooth rep
      if (lastPhase > 0.9 && cycle <= 0.9) {
        onRepRef.current?.();
      }
      lastPhase = cycle;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 380;
      const h = canvas.clientHeight || 240;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Studio dark gradient background
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#090d16");
      bg.addColorStop(1, "#111827");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle floor grid
      const floorY = h - 32;
      ctx.strokeStyle = "rgba(99, 102, 241, 0.16)";
      ctx.lineWidth = 1;
      for (let gx = 20; gx < w; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, floorY);
        ctx.lineTo(gx - (gx - w / 2) * 0.25, h);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(24, floorY);
      ctx.lineTo(w - 24, floorY);
      ctx.strokeStyle = "rgba(6, 182, 212, 0.45)";
      ctx.lineWidth = 2;
      ctx.stroke();

      const cx = w / 2;
      const squatDrop = exercise === "squats" ? cycle * 38 : 0;
      const hipY = floorY - 68 + squatDrop;
      const hipX = cx - (exercise === "squats" ? cycle * 12 : 0);
      const shoulderY = hipY - 52 + (exercise === "squats" ? cycle * 8 : 0);
      const shoulderX = cx + (exercise === "squats" ? cycle * 8 : cycle * 3);
      const headX = shoulderX + 2;
      const headY = shoulderY - 22;

      // Planted feet
      const leftFootX = cx - 20;
      const rightFootX = cx + 20;
      const kneeY = (hipY + floorY) / 2 + (exercise === "squats" ? 4 : 0);
      const kneeOffset = exercise === "squats" ? cycle * 22 : 0;

      // Legs
      drawLimb(ctx, hipX - 6, hipY, leftFootX + kneeOffset * 0.5, kneeY, 7, "#64748b");
      drawLimb(ctx, leftFootX + kneeOffset * 0.5, kneeY, leftFootX, floorY, 6, "#94a3b8");
      drawLimb(ctx, hipX + 6, hipY, rightFootX + kneeOffset, kneeY, 7, "#64748b");
      drawLimb(ctx, rightFootX + kneeOffset, kneeY, rightFootX, floorY, 6, "#94a3b8");

      // Torso
      drawLimb(ctx, hipX, hipY, shoulderX, shoulderY, 11, "#6366f1");

      // Head
      ctx.beginPath();
      ctx.arc(headX, headY, 14, 0, Math.PI * 2);
      ctx.fillStyle = "#f8fafc";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#4f46e5";
      ctx.stroke();

      // Headband + eyes
      ctx.beginPath();
      ctx.moveTo(headX - 12, headY - 5);
      ctx.lineTo(headX + 12, headY - 5);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "#06b6d4";
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(headX + 5, headY - 1, 2, 0, Math.PI * 2);
      ctx.fill();

      // Arm kinematics
      let elbowX = shoulderX + 12;
      let elbowY = shoulderY + 26;
      let handX = elbowX + 14;
      let handY = elbowY + 24;

      if (exercise === "curls") {
        const angle = 0.9 - cycle * 2.15;
        elbowX = shoulderX + 8;
        elbowY = shoulderY + 28;
        handX = elbowX + Math.cos(angle) * 28;
        handY = elbowY + Math.sin(angle) * 28;
      } else if (exercise === "press") {
        elbowX = shoulderX + 18 - cycle * 6;
        elbowY = shoulderY + 12 - cycle * 34;
        handX = shoulderX + 16 - cycle * 8;
        handY = shoulderY - 14 - cycle * 44;
      } else if (exercise === "squats") {
        elbowX = shoulderX + 16;
        elbowY = shoulderY + 22;
        handX = shoulderX + 26;
        handY = shoulderY + 10;
      }

      // Motion trail arc
      ctx.beginPath();
      ctx.arc(elbowX, elbowY, 28, -1.25, 0.9, false);
      ctx.strokeStyle = "rgba(6, 182, 212, 0.22)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target muscle glow
      const glowX = exercise === "squats" ? rightFootX + kneeOffset * 0.7 : (shoulderX + elbowX) / 2;
      const glowY = exercise === "squats" ? kneeY - 10 : (shoulderY + elbowY) / 2;
      const rad = ctx.createRadialGradient(glowX, glowY, 2, glowX, glowY, 18 + cycle * 8);
      rad.addColorStop(0, `rgba(16, 185, 129, ${0.45 + cycle * 0.4})`);
      rad.addColorStop(1, "rgba(16, 185, 129, 0)");
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(glowX, glowY, 26, 0, Math.PI * 2);
      ctx.fill();

      // Arm + Dumbbell
      drawLimb(ctx, shoulderX, shoulderY, elbowX, elbowY, 7, "#38bdf8");
      drawLimb(ctx, elbowX, elbowY, handX, handY, 6, "#e2e8f0");

      ctx.fillStyle = "#06b6d4";
      ctx.beginPath();
      ctx.arc(handX - 6, handY, 5, 0, Math.PI * 2);
      ctx.arc(handX + 6, handY, 5, 0, Math.PI * 2);
      ctx.fill();
      drawLimb(ctx, handX - 6, handY, handX + 6, handY, 3, "#cbd5e1");

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [exercise]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: "100%", height: "250px", display: "block", borderRadius: "10px" }}
      aria-label="2D biomechanical workout form animation"
    />
  );
}

export default WorkoutForm2D;
