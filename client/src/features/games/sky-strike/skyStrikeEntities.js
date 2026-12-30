import * as THREE from "three";

export const JET_HANGAR = [
  {
    id: "crimson",
    name: "F-22 Crimson Ace",
    tag: "Balanced Stealth Fighter",
    primary: "#dc2626",
    secondary: "#f8fafc",
    accent: "#0f172a",
    burnerColor: "#38bdf8",
    speedMult: 1.0,
    hpBonus: 0,
  },
  {
    id: "tomcat",
    name: "F-14 Sky Guardian",
    tag: "Heavy Armor Interceptor",
    primary: "#64748b",
    secondary: "#e2e8f0",
    accent: "#1e293b",
    burnerColor: "#60a5fa",
    speedMult: 0.94,
    hpBonus: 25,
  },
  {
    id: "falcon",
    name: "Su-57 Gold Strike",
    tag: "High-Speed Dogfighter",
    primary: "#d97706",
    secondary: "#fef3c7",
    accent: "#1e293b",
    burnerColor: "#fb923c",
    speedMult: 1.14,
    hpBonus: -10,
  },
];

function makeJetLiveryTexture(primary, secondary, panel) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 512);

  // Wing & fuselage tactical stripes
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 175, 512, 82);
  ctx.fillStyle = panel;
  ctx.fillRect(0, 257, 512, 24);

  // Metallic panel grid + rivets
  ctx.strokeStyle = "rgba(15, 23, 42, 0.35)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 48) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createFighterJetMesh({
  primary = "#dc2626",
  secondary = "#f8fafc",
  accent = "#0f172a",
  burnerColor = "#38bdf8",
} = {}) {
  const g = new THREE.Group();
  const tex = makeJetLiveryTexture(primary, secondary, accent);
  const hullMat = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.72, roughness: 0.24 });
  const trimMat = new THREE.MeshStandardMaterial({ color: secondary, metalness: 0.55, roughness: 0.26 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.85, roughness: 0.24 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#0ea5e9",
    metalness: 0.15,
    roughness: 0.05,
    clearcoat: 1,
    opacity: 0.88,
    transparent: true,
  });
  const outerFlameMat = new THREE.MeshBasicMaterial({ color: "#f97316", transparent: true, opacity: 0.88 });
  const innerFlameMat = new THREE.MeshBasicMaterial({ color: burnerColor });

  // Sculpted nose cone + main fuselage
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.55, 18), hullMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -1.32;
  nose.castShadow = true;
  g.add(nose);

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.32, 2.0, 18), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.z = 0.42;
  fuselage.castShadow = true;
  g.add(fuselage);

  // Twin engine nacelles + exhaust nozzles
  [-0.21, 0.21].forEach((ex) => {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.17, 1.48, 14), darkMat);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(ex, -0.02, 0.74);
    g.add(eng);
  });

  // Bubble canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 14), glassMat);
  canopy.scale.set(0.85, 0.75, 2.45);
  canopy.position.set(0, 0.2, -0.52);
  g.add(canopy);

  // Forward canards
  const canardShape = new THREE.Shape();
  canardShape.moveTo(0, 0);
  canardShape.lineTo(0.68, 0.26);
  canardShape.lineTo(0.68, 0.44);
  canardShape.lineTo(0, 0.36);
  canardShape.closePath();
  const canardGeo = new THREE.ExtrudeGeometry(canardShape, { depth: 0.032, bevelEnabled: false });
  canardGeo.rotateX(Math.PI / 2);
  const canardR = new THREE.Mesh(canardGeo, trimMat);
  canardR.position.set(0.18, 0.03, -0.7);
  const canardL = canardR.clone();
  canardL.scale.x = -1;
  canardL.position.x = -0.18;
  g.add(canardR, canardL);

  // Main swept delta wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.35);
  wingShape.lineTo(1.82, 0.56);
  wingShape.lineTo(1.82, 0.98);
  wingShape.lineTo(0.24, 0.9);
  wingShape.lineTo(-0.24, 0.9);
  wingShape.lineTo(-1.82, 0.98);
  wingShape.lineTo(-1.82, 0.56);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.06, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, 0.01, 0.16);
  wings.castShadow = true;
  g.add(wings);

  // Rear horizontal stabilizers
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.04, 0.46), trimMat);
  hStab.position.set(0, 0.0, 1.24);
  g.add(hStab);

  // Underwing missile pods
  [-1.08, 1.08].forEach((px) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.76, 8), trimMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(px, -0.07, 0.45);
    g.add(pod);
  });

  // Twin canted vertical tail fins
  const finL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.65, 0.58), trimMat);
  finL.position.set(-0.35, 0.35, 1.1);
  finL.rotation.z = 0.3;
  finL.rotation.x = -0.22;
  const finR = finL.clone();
  finR.position.x = 0.35;
  finR.rotation.z = -0.3;
  g.add(finL, finR);

  // Twin inner + outer afterburner cones
  const burners = [];
  [-0.21, 0.21].forEach((bx) => {
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.9, 12), outerFlameMat);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(bx, -0.02, 1.88);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.58, 10), innerFlameMat);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(bx, -0.02, 1.7);
    g.add(outer, inner);
    burners.push(outer, inner);
  });

  return { group: g, burners };
}

export function createStealthBomberMesh() {
  const g = new THREE.Group();
  const stealthMat = new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.72, roughness: 0.32 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.85, roughness: 0.28 });

  const shape = new THREE.Shape();
  shape.moveTo(0, -1.35);
  shape.lineTo(3.5, 0.82);
  shape.lineTo(3.0, 1.38);
  shape.lineTo(1.22, 0.88);
  shape.lineTo(0, 1.44);
  shape.lineTo(-1.22, 0.88);
  shape.lineTo(-3.0, 1.38);
  shape.lineTo(-3.5, 0.82);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04 });
  geo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(geo, stealthMat);
  body.castShadow = true;
  g.add(body);

  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), darkMat);
  cockpit.scale.set(1.3, 0.5, 1.9);
  cockpit.position.set(0, 0.12, -0.4);
  g.add(cockpit);
  return g;
}

export function createSubmarineMesh() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: "#475569", metalness: 0.65, roughness: 0.32 });
  const deckMat = new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.55, roughness: 0.38 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: "#f97316" });
  const redMat = new THREE.MeshBasicMaterial({ color: "#ef4444" });

  // High-visibility naval submarine cruising on ocean surface
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 6.2, 10, 18), hullMat);
  hull.rotation.x = Math.PI / 2;
  hull.position.y = 0.35;
  hull.castShadow = true;
  g.add(hull);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 5.2), deckMat);
  deck.position.set(0, 1.15, 0);
  g.add(deck);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 3.8), stripeMat);
  stripe.position.set(0, 1.05, 0);
  g.add(stripe);

  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.45, 1.75), hullMat);
  tower.position.set(0, 1.8, -0.2);
  tower.castShadow = true;
  g.add(tower);

  const periscope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), deckMat);
  periscope.position.set(0, 2.8, -0.35);
  g.add(periscope);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), redMat);
  beacon.position.set(0, 3.25, -0.35);
  g.add(beacon);

  const wake1 = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.8, 28),
    new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.72, side: THREE.DoubleSide })
  );
  wake1.rotation.x = -Math.PI / 2;
  wake1.position.y = 0.14;
  const wake2 = new THREE.Mesh(
    new THREE.RingGeometry(3.0, 3.8, 28),
    new THREE.MeshBasicMaterial({ color: "#e0f2fe", transparent: true, opacity: 0.4, side: THREE.DoubleSide })
  );
  wake2.rotation.x = -Math.PI / 2;
  wake2.position.y = 0.12;
  g.add(wake1, wake2);
  return g;
}
