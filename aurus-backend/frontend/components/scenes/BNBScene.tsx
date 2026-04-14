"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function BNBScene({ opacity }: Props) {
  const pyramidRef = useRef<Mesh>(null);
  const orbitRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (pyramidRef.current) {
      pyramidRef.current.rotation.x += 0.001;
      pyramidRef.current.rotation.y += 0.003;
      pyramidRef.current.position.y = Math.sin(clock.getElapsedTime() * 0.6) * 1;
    }
    if (orbitRef.current) {
      orbitRef.current.rotation.z = clock.getElapsedTime() * 1.5;
    }
  });

  return (
    <group>
      {/* Orbital rings */}
      <mesh ref={orbitRef}>
        <torusGeometry args={[3.2, 0.06, 16, 100]} />
        <meshBasicMaterial color="#F3BA2F" wireframe />
      </mesh>

      {/* Pyramid */}
      <mesh ref={pyramidRef}>
        <tetrahedronGeometry args={[2, 0]} />
        <meshStandardMaterial
          color="#F3BA2F"
          emissive="#F3BA2F"
          emissiveIntensity={0.4}
          metalness={0.6}
          roughness={0.25}
        />
      </mesh>

      {/* Glow aura */}
      <mesh>
        <sphereGeometry args={[2.6, 32, 32]} />
        <meshBasicMaterial color="#F3BA2F" transparent opacity={0.12} />
      </mesh>
    </group>
  );
}
