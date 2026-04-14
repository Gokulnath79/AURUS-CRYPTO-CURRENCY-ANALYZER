"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function SOLScene({ opacity }: Props) {
  const torusRef = useRef<Mesh>(null);
  const innerTorusRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (torusRef.current) {
      torusRef.current.rotation.x += 0.001;
      torusRef.current.rotation.y += 0.004;
      const scale = 1 + Math.sin(clock.getElapsedTime() * 3) * 0.15;
      torusRef.current.scale.set(scale, scale, scale);
    }
    if (innerTorusRef.current) {
      innerTorusRef.current.rotation.x = clock.getElapsedTime() * 2;
      innerTorusRef.current.rotation.z -= 0.003;
    }
  });

  return (
    <group>
      {/* Outer pulsing torus - Bright gradient */}
      <mesh ref={torusRef}>
        <torusGeometry args={[2.4, 0.6, 16, 100]} />
        <meshStandardMaterial
          color="#9945FF"
          emissive="#9945FF"
          emissiveIntensity={0.8}
          metalness={0.7}
          roughness={0.1}
        />
      </mesh>

      {/* Inner counter-rotating torus */}
      <mesh ref={innerTorusRef}>
        <torusGeometry args={[1.6, 0.4, 16, 100]} />
        <meshStandardMaterial
          color="#00D4FF"
          emissive="#00D4FF"
          emissiveIntensity={0.6}
          metalness={0.6}
          roughness={0.2}
        />
      </mesh>

      {/* Glow shell */}
      <mesh>
        <torusGeometry args={[2.6, 0.8, 16, 100]} />
        <meshBasicMaterial color="#9945FF" transparent opacity={0.08} />
      </mesh>

      {/* Pulsing center point */}
      <mesh>
        <sphereGeometry args={[0.32, 32, 32]} />
        <meshBasicMaterial color="#00D4FF" />
      </mesh>
    </group>
  );
}
