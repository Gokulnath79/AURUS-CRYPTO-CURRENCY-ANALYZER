"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function ADAScene({ opacity }: Props) {
  const cubeRef = useRef<Mesh>(null);
  const ringRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (cubeRef.current) {
      cubeRef.current.rotation.x += 0.002;
      cubeRef.current.rotation.y += 0.002;
      cubeRef.current.position.y = Math.cos(clock.getElapsedTime() * 0.7) * 1.2;
    }
    if (ringRef.current) {
      ringRef.current.rotation.x = clock.getElapsedTime() * 0.8;
    }
  });

  return (
    <group>
      {/* Decorative ring */}
      <mesh ref={ringRef}>
        <torusGeometry args={[2.8, 0.08, 16, 128]} />
        <meshStandardMaterial
          color="#0033F0"
          emissive="#0033F0"
          emissiveIntensity={0.4}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>

      {/* Cube */}
      <mesh ref={cubeRef}>
        <boxGeometry args={[2, 2, 2]} />
        <meshStandardMaterial
          color="#0033F0"
          emissive="#0033F0"
          emissiveIntensity={0.3}
          metalness={0.4}
          roughness={0.3}
        />
      </mesh>

      {/* Glow effect */}
      <mesh>
        <sphereGeometry args={[2.6, 32, 32]} />
        <meshBasicMaterial color="#0033F0" transparent opacity={0.1} />
      </mesh>
    </group>
  );
}
