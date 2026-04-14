"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function ETHScene({ opacity }: Props) {
  const crystalRef = useRef<Mesh>(null);
  const orbitRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (crystalRef.current) {
      crystalRef.current.rotation.x += 0.002;
      crystalRef.current.rotation.y += 0.003;
      crystalRef.current.rotation.z += 0.001;
      crystalRef.current.position.y = Math.sin(clock.getElapsedTime() * 0.7) * 3;
    }
    if (orbitRef.current) {
      orbitRef.current.rotation.z = clock.getElapsedTime() * 0.5;
    }
  });

  return (
    <group scale={[1, 1, 1]}>
      {/* Orbital ring */}
      <mesh ref={orbitRef}>
        <torusGeometry args={[3, 0.08, 16, 100]} />
        <meshBasicMaterial color="#627EEA" wireframe />
      </mesh>

      {/* Main crystal - Octahedron */}
      <mesh ref={crystalRef} position={[0, 0, 0]}>
        <octahedronGeometry args={[1.5, 0]} />
        <meshStandardMaterial
          color="#627EEA"
          metalness={0.6}
          roughness={0.2}
          emissive="#627EEA"
          emissiveIntensity={0.6}
          wireframe={false}
          transparent
          opacity={0.9}
        />
      </mesh>

      {/* Crystal glow */}
      <mesh position={[0, 0, 0]}>
        <octahedronGeometry args={[1.8, 0]} />
        <meshBasicMaterial color="#627EEA" transparent opacity={0.15} />
      </mesh>

      {/* Floating particles around crystal */}
      {[...Array(8)].map((_, i) => (
        <mesh key={i} position={[Math.cos((i / 8) * Math.PI * 2) * 2.5, Math.sin((i / 8) * Math.PI * 2) * 2.5, Math.sin(i) * 1.5]}>
          <sphereGeometry args={[0.15, 16, 16]} />
          <meshBasicMaterial color="#627EEA" />
        </mesh>
      ))}
    </group>
  );
}
