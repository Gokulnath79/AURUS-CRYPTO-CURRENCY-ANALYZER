"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function USDTScene({ opacity }: Props) {
  const cylinderRef = useRef<Mesh>(null);
  const helixRef = useRef<Mesh[]>([]);

  useFrame(({ clock }) => {
    if (cylinderRef.current) {
      cylinderRef.current.rotation.z += 0.002;
      const waveY = Math.sin(clock.getElapsedTime() * 0.8) * 0.8;
      cylinderRef.current.position.y = waveY;
    }

    helixRef.current.forEach((mesh, i) => {
      if (mesh) {
        const angle = (i / 8) * Math.PI * 2 + clock.getElapsedTime() * 2;
        const height = Math.sin(angle + clock.getElapsedTime() * 1.5) * 1.6;
        mesh.position.x = Math.cos(angle) * 2.4;
        mesh.position.z = Math.sin(angle) * 2.4;
        mesh.position.y = height;
      }
    });
  });

  return (
    <group>
      {/* Main cylinder */}
      <mesh ref={cylinderRef}>
        <cylinderGeometry args={[1.6, 1.6, 0.8, 64]} />
        <meshStandardMaterial
          color="#26A69A"
          emissive="#26A69A"
          emissiveIntensity={0.3}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>

      {/* Helical particles */}
      {[...Array(8)].map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            if (el) helixRef.current[i] = el;
          }}
        >
          <sphereGeometry args={[0.14, 16, 16]} />
          <meshBasicMaterial color="#26A69A" />
        </mesh>
      ))}

      {/* Glow */}
      <mesh>
        <sphereGeometry args={[2.2, 32, 32]} />
        <meshBasicMaterial color="#26A69A" transparent opacity={0.1} />
      </mesh>
    </group>
  );
}
