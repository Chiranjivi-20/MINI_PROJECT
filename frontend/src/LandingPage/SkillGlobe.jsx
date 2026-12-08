// Creates the interactive 3D globe that visualizes skills and exchange pairings.
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, QuadraticBezierLine } from '@react-three/drei';
import * as THREE from 'three';

const RADIUS = 3.2;

// Skills are listed in mixed order so categories spread evenly over the sphere.
// tone -> colour of the dot on each chip (defined in landing.css)
const SKILLS = [
  { label: 'Python', tone: 'tech' },
  { label: 'Guitar', tone: 'music' },
  { label: 'Spanish', tone: 'language' },
  { label: 'Sketching', tone: 'design' },
  { label: 'Public speaking', tone: 'life' },
  { label: 'React', tone: 'tech' },
  { label: 'Piano', tone: 'music' },
  { label: 'Hindi', tone: 'language' },
  { label: 'UI design', tone: 'design' },
  { label: 'Resume review', tone: 'life' },
  { label: 'Data analysis', tone: 'tech' },
  { label: 'Singing', tone: 'music' },
  { label: 'Kannada', tone: 'language' },
  { label: 'Photography', tone: 'design' },
  { label: 'Chess', tone: 'life' },
  { label: 'Excel', tone: 'tech' },
  { label: 'Music production', tone: 'music' },
  { label: 'French', tone: 'language' },
  { label: 'Video editing', tone: 'design' },
  { label: 'Cooking', tone: 'life' },
  { label: 'Interview prep', tone: 'life' },
  { label: 'English writing', tone: 'language' },
  { label: 'Yoga', tone: 'life' },
  { label: 'Study techniques', tone: 'life' },
];

// Pairs of skills joined by an animated arc: "I teach this, you teach that".
// Indices must be < SKILLS.length.
const PAIRS = [
  [0, 9],
  [3, 14],
  [5, 20],
  [7, 17],
  [11, 23],
  [2, 13],
];

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Evenly distributes n points over a sphere.
function fibonacciSphere(n, r) {
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const theta = golden * i;
    pts.push(
      new THREE.Vector3(Math.cos(theta) * ring * r, y * r, Math.sin(theta) * ring * r)
    );
  }
  return pts;
}

// The time-credit coin at the centre of the globe.
function Coin({ reduce }) {
  const ref = useRef();
  useFrame((_, dt) => {
    if (!reduce && ref.current) ref.current.rotation.y += dt * 0.9;
  });

  return (
    <group ref={ref}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1, 1, 0.18, 64]} />
        <meshStandardMaterial color="#ffb020" metalness={0.25} roughness={0.35} />
      </mesh>
      {[0.095, -0.095].map((z) => (
        <mesh key={z} position={[0, 0, z]}>
          <torusGeometry args={[0.8, 0.04, 16, 64]} />
          <meshStandardMaterial color="#e08a00" metalness={0.25} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function OrbitingAccents({ reduce }) {
  const ref = useRef();
  const accents = [
    { position: [0, 3.55, 0], size: 0.14, color: '#7bdcff' },
    { position: [3.25, 0.8, 0.7], size: 0.11, color: '#ff77c8' },
    { position: [-3.3, -0.7, 0.5], size: 0.16, color: '#7df0bc' },
    { position: [-1.8, -2.9, -0.8], size: 0.12, color: '#a996ff' },
    { position: [2, -2.7, -1.2], size: 0.1, color: '#ffd166' },
  ];

  useFrame((_, dt) => {
    if (!reduce && ref.current) {
      ref.current.rotation.y += dt * 0.16;
      ref.current.rotation.x += dt * 0.06;
    }
  });

  return (
    <group ref={ref}>
      {accents.map(({ position, size, color }) => (
        <mesh key={color} position={position}>
          <icosahedronGeometry args={[size, 2]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={0.35}
            metalness={0.25}
            roughness={0.28}
          />
        </mesh>
      ))}
    </group>
  );
}

// Dashed arc between two chips, curved toward the centre.
function Arc({ start, end, reduce }) {
  const ref = useRef();
  const mid = useMemo(
    () => start.clone().add(end).multiplyScalar(0.5).multiplyScalar(0.4),
    [start, end]
  );

  useFrame((_, dt) => {
    if (!reduce && ref.current) ref.current.material.dashOffset -= dt * 0.4;
  });

  return (
    <QuadraticBezierLine
      ref={ref}
      start={start}
      end={end}
      mid={mid}
      color="#9bbcff"
      lineWidth={1.8}
      dashed
      dashSize={0.2}
      gapSize={0.18}
      transparent
      opacity={0.8}
    />
  );
}

// Pulls the camera back on narrow screens so the whole globe stays in view.
function CameraFit() {
  const { camera, size } = useThree();
  useEffect(() => {
    camera.position.setLength(size.width < 640 ? 14 : 11);
    camera.updateProjectionMatrix();
  }, [camera, size.width]);
  return null;
}

function Globe({ reduce, points }) {
  return (
    <>
      <mesh>
        <icosahedronGeometry args={[RADIUS * 0.97, 2]} />
        <meshBasicMaterial
          color="#91b7ff"
          wireframe
          transparent
          opacity={0.3}
          depthWrite={false}
        />
      </mesh>

      <OrbitingAccents reduce={reduce} />
      <Coin reduce={reduce} />

      {PAIRS.map(([a, b]) => (
        <Arc key={`${a}-${b}`} start={points[a]} end={points[b]} reduce={reduce} />
      ))}

    </>
  );
}

function SkillChipPositions({ points, chipRefs }) {
  const projectedPoints = useMemo(() => points.map(() => new THREE.Vector3()), [points]);

  useFrame(({ camera, size }) => {
    const cameraDistance = camera.position.length();

    points.forEach((point, index) => {
      const element = chipRefs.current[index];
      if (!element) return;

      const projected = projectedPoints[index].copy(point).project(camera);
      const distance = camera.position.distanceTo(point);
      const depth = THREE.MathUtils.clamp(
        1 - (distance - (cameraDistance - RADIUS)) / (2 * RADIUS),
        0,
        1,
      );
      element.style.left = `${(projected.x * 0.5 + 0.5) * size.width}px`;
      element.style.top = `${(-projected.y * 0.5 + 0.5) * size.height}px`;
      element.style.opacity = (0.22 + depth * 0.78).toFixed(2);
      element.style.transform = `translate(-50%, -50%) scale(${(0.78 + depth * 0.32).toFixed(2)})`;
      element.style.zIndex = String(1000 - Math.round(projected.z * 1000));
    });
  });

  return null;
}

export default function SkillGlobe() {
  const reduce = useMemo(() => prefersReducedMotion(), []);
  const points = useMemo(() => fibonacciSphere(SKILLS.length, RADIUS), []);
  const chipRefs = useRef([]);

  return (
    <>
      <div className="globe-label-layer" aria-hidden="true">
        {SKILLS.map((skill, index) => (
          <span
            key={skill.label}
            ref={(element) => {
              chipRefs.current[index] = element;
            }}
            className={`chip tone-${skill.tone}`}
          >
            {skill.label}
          </span>
        ))}
      </div>
      <Canvas camera={{ position: [0, 0, 11], fov: 40 }} dpr={[1, 2]}>
        <ambientLight intensity={1.1} />
        <directionalLight position={[4, 5, 6]} intensity={2.2} />
        <CameraFit />
        <SkillChipPositions points={points} chipRefs={chipRefs} />
        <Globe reduce={reduce} points={points} />
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          enableDamping
          autoRotate={!reduce}
          autoRotateSpeed={0.7}
          minPolarAngle={Math.PI / 3}
          maxPolarAngle={(Math.PI * 2) / 3}
        />
      </Canvas>
    </>
  );
}
