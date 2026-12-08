// Renders the animated 3D alien illustration used on the authentication page.
import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

function AlienModel() {
  const alien = useRef();
  const pupils = useRef([]);
  const feelers = useRef([]);
  const reduceMotion = useMemo(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const bodyProfile = useMemo(
    () => [
      new THREE.Vector2(0, -1.08),
      new THREE.Vector2(0.38, -1.08),
      new THREE.Vector2(0.58, -0.98),
      new THREE.Vector2(0.7, -0.79),
      new THREE.Vector2(0.84, -0.56),
      new THREE.Vector2(0.94, -0.23),
      new THREE.Vector2(0.93, 0.15),
      new THREE.Vector2(0.82, 0.5),
      new THREE.Vector2(0.6, 0.79),
      new THREE.Vector2(0.32, 0.98),
      new THREE.Vector2(0, 1.03),
    ],
    [],
  );
  const smile = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.18, -0.3, 0.68),
        new THREE.Vector3(0, -0.38, 0.73),
        new THREE.Vector3(0.18, -0.3, 0.68),
      ]),
    [],
  );

  useFrame(({ clock, pointer }, delta) => {
    if (!alien.current) return;
    alien.current.rotation.y = THREE.MathUtils.damp(
      alien.current.rotation.y,
      pointer.x * 0.32,
      4,
      delta,
    );
    alien.current.rotation.x = THREE.MathUtils.damp(
      alien.current.rotation.x,
      -pointer.y * 0.15,
      4,
      delta,
    );
    alien.current.position.y = reduceMotion
      ? 0
      : Math.sin(clock.elapsedTime * 1.5) * 0.12;

    pupils.current.forEach((pupil) => {
      if (!pupil) return;
      pupil.position.x = THREE.MathUtils.damp(
        pupil.position.x,
        pupil.userData.baseX + pointer.x * 0.045,
        8,
        delta,
      );
      pupil.position.y = THREE.MathUtils.damp(
        pupil.position.y,
        pupil.userData.baseY + pointer.y * 0.035,
        8,
        delta,
      );
    });

    if (!reduceMotion) {
      alien.current.rotation.z = Math.sin(clock.elapsedTime * 0.8) * 0.025;
      feelers.current.forEach((feeler, index) => {
        if (feeler) {
          feeler.rotation.z =
            Math.sin(clock.elapsedTime * 1.7 + index * 1.8) * 0.12;
        }
      });
    } else {
      alien.current.rotation.z = THREE.MathUtils.damp(alien.current.rotation.z, 0, 4, delta);
    }
  });

  return (
    <group ref={alien} scale={1.05}>
      <mesh position={[0, 0, -0.03]} scale={[0.96, 1.08, 0.72]}>
        <latheGeometry args={[bodyProfile, 64]} />
        <meshPhysicalMaterial
          color="#a94bff"
          emissive="#401075"
          emissiveIntensity={0.34}
          metalness={0.12}
          roughness={0.24}
          clearcoat={0.9}
          clearcoatRoughness={0.16}
        />
      </mesh>

      {[-0.65, -0.33, 0, 0.33, 0.65].map((x, index) => (
        <group
          key={x}
          ref={(node) => {
            feelers.current[index] = node;
          }}
          position={[x, -1.08 + Math.abs(x) * 0.18, 0.02]}
          rotation={[0, 0, x * 0.35]}
        >
          <mesh position={[0, -0.1, 0]}>
            <capsuleGeometry args={[0.12, index === 2 ? 0.34 : 0.26, 6, 12]} />
            <meshStandardMaterial
              color="#b95dff"
              emissive="#601ca0"
              emissiveIntensity={0.32}
              roughness={0.3}
            />
          </mesh>
        </group>
      ))}

      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * 0.82, -0.08, 0.02]}
          rotation={[0, 0, side * -0.3]}
        >
          <mesh scale={[0.3, 0.14, 0.2]}>
            <sphereGeometry args={[1, 28, 20]} />
            <meshPhysicalMaterial
              color="#a94bff"
              emissive="#4c168f"
              emissiveIntensity={0.3}
              clearcoat={0.8}
              roughness={0.25}
            />
          </mesh>
        </group>
      ))}

      {[-0.36, 0.36].map((x, index) => (
        <group key={x}>
          <mesh position={[x, 0.12, 0.65]} scale={[0.27, 0.34, 0.18]}>
            <sphereGeometry args={[1, 32, 28]} />
            <meshPhysicalMaterial color="#fffaff" roughness={0.12} clearcoat={1} />
          </mesh>
          <mesh
            ref={(node) => {
              pupils.current[index] = node;
              if (node) {
                node.userData.baseX = x;
                node.userData.baseY = 0.1;
              }
            }}
            position={[x, 0.1, 0.81]}
            scale={[0.12, 0.19, 0.09]}
          >
            <sphereGeometry args={[1, 28, 24]} />
            <meshStandardMaterial color="#20143a" roughness={0.18} />
          </mesh>
          <mesh position={[x - 0.035, 0.19, 0.89]} scale={0.045}>
            <sphereGeometry args={[1, 16, 16]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      ))}

      {[-0.62, 0.62].map((x) => (
        <mesh key={x} position={[x, -0.22, 0.66]} scale={[0.11, 0.055, 0.035]}>
          <sphereGeometry args={[1, 20, 16]} />
          <meshBasicMaterial color="#ff8bd8" transparent opacity={0.68} />
        </mesh>
      ))}

      <mesh position={[0, 0.6, 0]} rotation={[0, 0, -0.08]}>
        <cylinderGeometry args={[0.035, 0.05, 0.28, 16]} />
        <meshStandardMaterial color="#bb79ff" metalness={0.25} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.77, 0]}>
        <sphereGeometry args={[0.12, 24, 20]} />
        <meshStandardMaterial color="#ff82ec" emissive="#c122b8" emissiveIntensity={1.2} />
      </mesh>

      <mesh>
        <tubeGeometry args={[smile, 24, 0.025, 8, false]} />
        <meshBasicMaterial color="#3a175e" />
      </mesh>

      <mesh rotation={[Math.PI / 2.7, 0.15, 0.1]} position={[0, -0.15, -0.32]}>
        <torusGeometry args={[1.38, 0.014, 8, 96]} />
        <meshBasicMaterial color="#cb8bff" transparent opacity={0.42} />
      </mesh>
    </group>
  );
}

export default function AuthAlien() {
  return (
    <div className="auth-alien-scene" aria-hidden="true">
      <div className="auth-alien-glow" />
      <Canvas camera={{ position: [0, 0, 5.1], fov: 36 }} dpr={[1, 1.5]}>
        <ambientLight intensity={1.2} />
        <directionalLight position={[-3, 4, 5]} intensity={2.1} color="#ffe3ff" />
        <pointLight position={[-3, 2, 3]} intensity={18} color="#df9dff" />
        <pointLight position={[3, -1, 2]} intensity={12} color="#7162ff" />
        <pointLight position={[0, 2, -3]} intensity={16} color="#ff5fd8" />
        <AlienModel />
      </Canvas>
    </div>
  );
}
