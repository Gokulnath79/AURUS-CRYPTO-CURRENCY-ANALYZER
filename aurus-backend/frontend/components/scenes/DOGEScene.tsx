"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function DOGEScene({ opacity }: Props) {
  const sphereRef = useRef<Mesh>(null);
  const particlesRef = useRef<Mesh[]>([]);

  useFrame(({ clock }) => {
    if (sphereRef.current) {
      sphereRef.current.rotation.x += 0.001;
      sphereRef.current.rotation.y += 0.002;
      const bounce = Math.sin(clock.getElapsedTime() * 1.5) * 0.8;
      sphereRef.current.position.y = bounce;
    }

    particlesRef.current.forEach((mesh, i) => {
      if (mesh) {
        const angle = (i / 12) * Math.PI * 2 + clock.getElapsedTime() * 1.5;
        mesh.position.x = Math.cos(angle) * 3.2;
        mesh.position.z = Math.sin(angle) * 3.2;
        mesh.rotation.x += 0.01;
      }
    });
  });

  return (
    <group>
      {/* Main sphere */}
      <mesh ref={sphereRef}>
        <sphereGeometry args={[1.6, 32, 32]} />
        <meshStandardMaterial
          color="#C2A633"
          emissive="#C2A633"
          emissiveIntensity={0.3}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>

      {/* Orbiting particles */}
      {[...Array(12)].map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            if (el) particlesRef.current[i] = el;
          }}
        >
          <sphereGeometry args={[0.16, 16, 16]} />
          <meshBasicMaterial color="#FFE64D" />
        </mesh>
      ))}

      {/* Glow */}
      <mesh>
        <sphereGeometry args={[2.2, 32, 32]} />
        <meshBasicMaterial color="#C2A633" transparent opacity={0.1} />
      </mesh>
    </group>
  );
}
