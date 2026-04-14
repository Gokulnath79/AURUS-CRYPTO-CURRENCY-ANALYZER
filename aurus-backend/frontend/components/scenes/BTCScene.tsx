"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function BTCScene({ opacity }: Props) {
  const coinRef = useRef<Mesh>(null);
  const glowRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (coinRef.current) {
      coinRef.current.rotation.z += 0.003;
      coinRef.current.position.y = Math.sin(clock.getElapsedTime() * 0.5) * 1;
    }
    if (glowRef.current) {
      glowRef.current.scale.set(
        1 + Math.sin(clock.getElapsedTime() * 2) * 0.15,
        1 + Math.sin(clock.getElapsedTime() * 2) * 0.15,
        1 + Math.sin(clock.getElapsedTime() * 2) * 0.15
      );
    }
  });

  return (
    <group scale={[1, 1, 1]}>
      {/* Glow sphere */}
      <mesh ref={glowRef} position={[0, 0, 0]}>
        <sphereGeometry args={[3, 32, 32]} />
        <meshBasicMaterial color="#F7931A" transparent opacity={0.1} />
      </mesh>

      {/* Main coin */}
      <mesh ref={coinRef} position={[0, 0, 0]}>
        <cylinderGeometry args={[2, 2, 0.5, 64]} />
        <meshStandardMaterial color="#F7931A" metalness={0.8} roughness={0.1} emissive="#F7931A" emissiveIntensity={0.5} />
      </mesh>

      {/* Edge highlight */}
      <mesh position={[0, 0, 0]}>
        <torusGeometry args={[2.2, 0.1, 16, 32]} />
        <meshBasicMaterial color="#FFB84D" />
      </mesh>
    </group>
  );
}
