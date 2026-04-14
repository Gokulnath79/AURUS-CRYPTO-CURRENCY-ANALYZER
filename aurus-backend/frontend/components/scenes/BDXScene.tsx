"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function BDXScene({ opacity }: Props) {
  const torusKnotRef = useRef<Mesh>(null);
  const orbitRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (torusKnotRef.current) {
      torusKnotRef.current.rotation.x += 0.001;
      torusKnotRef.current.rotation.y += 0.002;
      const floatY = Math.sin(clock.getElapsedTime() * 0.7) * 0.8;
      torusKnotRef.current.position.y = floatY;
    }
    if (orbitRef.current) {
      orbitRef.current.rotation.z = clock.getElapsedTime() * 1.2;
    }
  });

  return (
    <group>
      {/* Orbital ring */}
      <mesh ref={orbitRef}>
        <torusGeometry args={[3.2, 0.06, 20, 100]} />
        <meshBasicMaterial color="#9D4EDD" wireframe />
      </mesh>

      {/* Torus */}
      <mesh ref={torusKnotRef}>
        <torusGeometry args={[2, 0.6, 20, 128]} />
        <meshStandardMaterial
          color="#9D4EDD"
          emissive="#9D4EDD"
          emissiveIntensity={0.4}
          metalness={0.6}
          roughness={0.25}
        />
      </mesh>

      {/* Core sphere */}
      <mesh>
        <sphereGeometry args={[0.48, 32, 32]} />
        <meshBasicMaterial color="#E0AAFF" />
      </mesh>

      {/* Glow shell */}
      <mesh>
        <torusGeometry args={[2.6, 0.8, 20, 128]} />
        <meshBasicMaterial color="#9D4EDD" transparent opacity={0.08} />
      </mesh>
    </group>
  );
}
