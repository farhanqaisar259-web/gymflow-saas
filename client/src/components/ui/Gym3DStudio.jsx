import { Suspense, lazy, useEffect, useRef, useState } from "react";
import * as THREE from "three";

const WorkoutForm2D = lazy(() => import("./WorkoutForm2D.jsx"));

const EXERCISES = [
  { id: "curls", label: "Bicep Curls", muscle: "Biceps Brachii" },
  { id: "press", label: "Shoulder Press", muscle: "Anterior Deltoids" },
  { id: "squats", label: "Goblet Squats", muscle: "Quads & Glutes" },
];

function createDumbbell(metalMat, plateMat) {
  const group = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.36, 16), metalMat);
  bar.rotation.z = Math.PI / 2;
  bar.castShadow = true;
  group.add(bar);

  const plateGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 6);
  const leftPlate = new THREE.Mesh(plateGeo, plateMat);
  leftPlate.rotation.z = Math.PI / 2;
  leftPlate.position.x = -0.14;
  leftPlate.castShadow = true;

  const rightPlate = new THREE.Mesh(plateGeo, plateMat);
  rightPlate.rotation.z = Math.PI / 2;
  rightPlate.position.x = 0.14;
  rightPlate.castShadow = true;

  group.add(leftPlate, rightPlate);
  return group;
}

function Gym3DCanvas({ exercise, onRep }) {
  const mountRef = useRef(null);
  const exerciseRef = useRef(exercise);
  const onRepRef = useRef(onRep);
  exerciseRef.current = exercise;
  onRepRef.current = onRep;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 420;
    const height = container.clientHeight || 250;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090d16");
    scene.fog = new THREE.Fog("#090d16", 4.5, 11);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 30);
    camera.position.set(0.6, 1.55, 3.35);
    camera.lookAt(0, 1.05, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // 3-Point Studio Lighting (Key, Rim, Fill)
    const ambient = new THREE.AmbientLight("#94a3b8", 0.55);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight("#ffffff", 2.2);
    keyLight.position.set(2.5, 4.2, 3.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimCyan = new THREE.PointLight("#06b6d4", 3.2, 8);
    rimCyan.position.set(-2.2, 2.1, -1.5);
    scene.add(rimCyan);

    const rimIndigo = new THREE.PointLight("#6366f1", 2.8, 8);
    rimIndigo.position.set(2.1, 1.6, -1.8);
    scene.add(rimIndigo);

    // Gym Studio Platform
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.85, 0.12, 48),
      new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.45, metalness: 0.25 })
    );
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    scene.add(floor);

    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.018, 12, 64),
      new THREE.MeshStandardMaterial({ color: "#06b6d4", emissive: "#06b6d4", emissiveIntensity: 1.8 })
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.01;
    scene.add(glowRing);

    // Materials
    const skinMat = new THREE.MeshStandardMaterial({ color: "#eab696", roughness: 0.55, metalness: 0.05 });
    const tankMat = new THREE.MeshStandardMaterial({ color: "#4f46e5", roughness: 0.4, metalness: 0.15 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.65 });
    const metalMat = new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.2, metalness: 0.9 });
    const plateMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.4, metalness: 0.65 });
    const accentMat = new THREE.MeshStandardMaterial({ color: "#06b6d4", emissive: "#06b6d4", emissiveIntensity: 0.5 });

    // Articulated Athlete Rig
    const athlete = new THREE.Group();
    scene.add(athlete);

    const hips = new THREE.Group();
    hips.position.y = 0.88;
    athlete.add(hips);

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.26), shortsMat);
    pelvis.castShadow = true;
    hips.add(pelvis);

    const torso = new THREE.Group();
    torso.position.y = 0.12;
    hips.add(torso);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.2, 0.56, 16), tankMat);
    chest.position.y = 0.28;
    chest.scale.set(1.15, 1, 0.72);
    chest.castShadow = true;
    torso.add(chest);

    const headGroup = new THREE.Group();
    headGroup.position.y = 0.68;
    torso.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 24), skinMat);
    head.castShadow = true;
    headGroup.add(head);

    const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.154, 0.154, 0.045, 24), accentMat);
    headband.position.y = 0.04;
    headGroup.add(headband);

    // Legs
    const makeLeg = (x) => {
      const hipJoint = new THREE.Group();
      hipJoint.position.set(x, -0.06, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.42, 14), shortsMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hipJoint.add(thigh);

      const kneeJoint = new THREE.Group();
      kneeJoint.position.y = -0.42;
      hipJoint.add(kneeJoint);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.052, 0.4, 14), skinMat);
      shin.position.y = -0.2;
      shin.castShadow = true;
      kneeJoint.add(shin);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.24), plateMat);
      shoe.position.set(0, -0.39, 0.05);
      shoe.castShadow = true;
      kneeJoint.add(shoe);

      hips.add(hipJoint);
      return { hipJoint, kneeJoint };
    };

    const leftLeg = makeLeg(-0.14);
    const rightLeg = makeLeg(0.14);

    // Arms + Dumbbells
    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.34, 0.5, 0);
      torso.add(shoulder);

      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.088, 16, 16), skinMat);
      delt.castShadow = true;
      shoulder.add(delt);

      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.32, 14), skinMat);
      upperArm.position.y = -0.16;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.y = -0.32;
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.28, 14), skinMat);
      forearm.position.y = -0.14;
      forearm.castShadow = true;
      elbow.add(forearm);

      const db = createDumbbell(metalMat, plateMat);
      db.position.y = -0.28;
      elbow.add(db);

      return { shoulder, elbow };
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // Drag orbit controls
    let drag = false;
    let prevX = 0;
    let orbitYaw = 0.24;
    const onDown = (e) => { drag = true; prevX = e.clientX; };
    const onMove = (e) => {
      if (!drag) return;
      orbitYaw += (e.clientX - prevX) * 0.01;
      prevX = e.clientX;
    };
    const onUp = () => { drag = false; };
    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 420;
      const h = container.clientHeight || 250;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    let prevCycle = 0;
    const start = performance.now();

    const animate = (now) => {
      const t = (now - start) / 1000;
      const cycle = (Math.sin(t * 2.5 - Math.PI / 2) + 1) / 2;
      if (prevCycle > 0.9 && cycle <= 0.9) onRepRef.current?.();
      prevCycle = cycle;

      const mode = exerciseRef.current;

      // Reset default poses
      hips.position.y = 0.88;
      torso.rotation.set(0, 0, 0);
      leftLeg.hipJoint.rotation.set(0, 0, 0);
      rightLeg.hipJoint.rotation.set(0, 0, 0);
      leftLeg.kneeJoint.rotation.set(0, 0, 0);
      rightLeg.kneeJoint.rotation.set(0, 0, 0);

      if (mode === "curls") {
        const curl = -0.15 - cycle * 2.05;
        leftArm.shoulder.rotation.set(-0.08, 0, -0.12);
        rightArm.shoulder.rotation.set(-0.08, 0, 0.12);
        leftArm.elbow.rotation.set(curl, 0, 0);
        rightArm.elbow.rotation.set(curl, 0, 0);
        torso.rotation.x = -0.04 + cycle * 0.06;
      } else if (mode === "press") {
        leftArm.shoulder.rotation.set(-1.35 - cycle * 1.45, 0, -0.35 + cycle * 0.25);
        rightArm.shoulder.rotation.set(-1.35 - cycle * 1.45, 0, 0.35 - cycle * 0.25);
        leftArm.elbow.rotation.set(-1.3 + cycle * 1.15, 0, 0);
        rightArm.elbow.rotation.set(-1.3 + cycle * 1.15, 0, 0);
      } else {
        hips.position.y = 0.88 - cycle * 0.34;
        torso.rotation.x = cycle * 0.28;
        leftLeg.hipJoint.rotation.x = -cycle * 1.05;
        rightLeg.hipJoint.rotation.x = -cycle * 1.05;
        leftLeg.kneeJoint.rotation.x = cycle * 1.75;
        rightLeg.kneeJoint.rotation.x = cycle * 1.75;
        leftArm.shoulder.rotation.set(-0.75, 0, -0.18);
        rightArm.shoulder.rotation.set(-0.75, 0, 0.18);
        leftArm.elbow.rotation.set(-1.25, 0, 0);
        rightArm.elbow.rotation.set(-1.25, 0, 0);
      }

      if (!drag) orbitYaw += 0.003;
      camera.position.x = Math.sin(orbitYaw) * 3.35;
      camera.position.z = Math.cos(orbitYaw) * 3.35;
      camera.lookAt(0, 1.02, 0);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };

    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      dom.remove();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      style={{ width: "100%", height: "250px", borderRadius: "10px", overflow: "hidden", cursor: "grab" }}
      aria-label="Interactive 3D gym athlete animation — drag to rotate"
    />
  );
}

function Gym3DStudio() {
  const [exercise, setExercise] = useState("curls");
  const [mode, setMode] = useState("3d");
  const [reps, setReps] = useState(0);

  const active = EXERCISES.find((e) => e.id === exercise) || EXERCISES[0];

  return (
    <section className="panel gf-studio-card" aria-label="3D and 2D Workout Form Studio">
      <div className="gf-studio-card__head">
        <div>
          <span className="eyebrow">Live Biomechanics</span>
          <h2>{active.label} — {active.muscle}</h2>
        </div>
        <div className="gf-studio-controls">
          <span className="badge badge--success">Reps: {reps}</span>
          <button
            type="button"
            className={`button button--small ${mode === "3d" ? "button--primary" : "button--secondary"}`}
            onClick={() => setMode("3d")}
          >
            3D Studio
          </button>
          <button
            type="button"
            className={`button button--small ${mode === "2d" ? "button--primary" : "button--secondary"}`}
            onClick={() => setMode("2d")}
          >
            2D Stickman
          </button>
        </div>
      </div>

      {mode === "3d" ? (
        <Gym3DCanvas exercise={exercise} onRep={() => setReps((r) => r + 1)} />
      ) : (
        <Suspense fallback={<div style={{ height: 250, display: "grid", placeItems: "center" }}>Loading 2D canvas…</div>}>
          <WorkoutForm2D exercise={exercise} onRep={() => setReps((r) => r + 1)} />
        </Suspense>
      )}

      <div className="gf-studio-tabs">
        {EXERCISES.map((ex) => (
          <button
            key={ex.id}
            type="button"
            className={`button button--small ${exercise === ex.id ? "button--primary" : "button--secondary"}`}
            onClick={() => { setExercise(ex.id); setReps(0); }}
          >
            {ex.label}
          </button>
        ))}
        <span className="gf-studio-hint">
          {mode === "3d" ? "Drag 3D view to orbit camera" : "2D biomechanical joint & muscle glow"}
        </span>
      </div>
    </section>
  );
}

export default Gym3DStudio;
