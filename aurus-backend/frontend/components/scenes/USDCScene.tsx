"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function USDCScene({ opacity }: Props) {
  const octahedronRef = useRef<Mesh>(null);
  const ringRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (octahedronRef.current) {
      octahedronRef.current.rotation.x += 0.002;
      octahedronRef.current.rotation.y += 0.003;
      octahedronRef.current.rotation.z += 0.001;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = clock.getElapsedTime() * 1.8;
      const ringScale = 1 + Math.sin(clock.getElapsedTime() * 1.5) * 0.1;
      ringRef.current.scale.set(ringScale, ringScale, ringScale);
    }
  });

  return (
    <group>
      {/* Pulsing ring */}
      <mesh ref={ringRef}>
        <torusGeometry args={[2.8, 0.08, 32, 128]} />
        <meshStandardMaterial
          color="#2775CA"
          emissive="#2775CA"
          emissiveIntensity={0.4}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>

      {/* Octahedron */}
      <mesh ref={octahedronRef}>
        <octahedronGeometry args={[1.6, 1]} />
        <meshStandardMaterial
          color="#2775CA"
          emissive="#2775CA"
          emissiveIntensity={0.35}
          metalness={0.4}
          roughness={0.25}
        />
      </mesh>

      {/* Glow aura */}
      <mesh>
        <sphereGeometry args={[2.6, 32, 32]} />
        <meshBasicMaterial color="#2775CA" transparent opacity={0.1} />
      </mesh>
    </group>
  );
}
