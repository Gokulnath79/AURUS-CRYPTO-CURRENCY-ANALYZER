"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function SHIBScene({ opacity }: Props) {
  const torusRef = useRef<Mesh>(null);
  const innerMeshRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (torusRef.current) {
      torusRef.current.rotation.z += 0.002;
      const pulseScale = 1 + Math.sin(clock.getElapsedTime() * 2) * 0.15;
      torusRef.current.scale.set(pulseScale, pulseScale, pulseScale);
    }
    if (innerMeshRef.current) {
      innerMeshRef.current.rotation.x += 0.003;
      innerMeshRef.current.rotation.y += 0.002;
      innerMeshRef.current.position.z = Math.sin(clock.getElapsedTime() * 0.9) * 1.2;
    }
  });

  return (
    <group>
      {/* Pulsing torus */}
      <mesh ref={torusRef}>
        <torusGeometry args={[2.6, 0.4, 16, 100]} />
        <meshStandardMaterial
          color="#FFA500"
          emissive="#FFA500"
          emissiveIntensity={0.4}
          metalness={0.5}
          roughness={0.25}
        />
      </mesh>

      {/* Inner rotating shape */}
      <mesh ref={innerMeshRef}>
        <icosahedronGeometry args={[1.2, 1]} />
        <meshStandardMaterial
          color="#FFD700"
          emissive="#FFD700"
          emissiveIntensity={0.3}
          metalness={0.4}
          roughness={0.3}
        />
      </mesh>

      {/* Glow */}
      <mesh>
        <sphereGeometry args={[3, 32, 32]} />
        <meshBasicMaterial color="#FFA500" transparent opacity={0.1} />
      </mesh>
    </group>
  );
}
