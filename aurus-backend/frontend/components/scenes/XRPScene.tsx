"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function XRPScene({ opacity }: Props) {
  const meshRef = useRef<Mesh>(null);
  const waveRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (meshRef.current) {
      meshRef.current.rotation.x += 0.002;
      meshRef.current.rotation.y += 0.003;
      meshRef.current.position.z = Math.sin(clock.getElapsedTime() * 0.8) * 1.6;
    }
    if (waveRef.current) {
      waveRef.current.rotation.z = clock.getElapsedTime() * 2;
      const waveScale = 1 + Math.sin(clock.getElapsedTime() * 2.5) * 0.1;
      waveRef.current.scale.set(waveScale, waveScale, waveScale);
    }
  });

  return (
    <group>
      {/* Wave ring */}
      <mesh ref={waveRef}>
        <torusGeometry args={[2.8, 0.12, 32, 128]} />
        <meshStandardMaterial
          color="#00AAE4"
          emissive="#00AAE4"
          emissiveIntensity={0.5}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>

      {/* Main shape - Icosahedron */}
      <mesh ref={meshRef}>
        <icosahedronGeometry args={[1.2, 2]} />
        <meshStandardMaterial
          color="#00AAE4"
          emissive="#00AAE4"
          emissiveIntensity={0.3}
          metalness={0.4}
          roughness={0.2}
        />
      </mesh>

      {/* Glow */}
      <mesh>
        <sphereGeometry args={[2.0, 32, 32]} />
        <meshBasicMaterial color="#00AAE4" transparent opacity={0.1} />
      </mesh>
    </group>
  );
}
