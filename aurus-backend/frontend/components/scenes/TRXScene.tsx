"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh } from "three";

interface Props {
  opacity: number;
}

export default function TRXScene({ opacity }: Props) {
  const dodecahedronRef = useRef<Mesh>(null);
  const outerRingRef = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (dodecahedronRef.current) {
      dodecahedronRef.current.rotation.x += 0.0015;
      dodecahedronRef.current.rotation.y += 0.0025;
      dodecahedronRef.current.rotation.z += 0.001;
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z -= clock.getDelta() * 1.2;
    }
  });

  return (
    <group>
      {/* Outer rotating ring */}
      <mesh ref={outerRingRef}>
        <torusGeometry args={[3.2, 0.1, 32, 256]} />
        <meshStandardMaterial
          color="#EB0029"
          emissive="#EB0029"
          emissiveIntensity={0.5}
          metalness={0.6}
          roughness={0.2}
        />
      </mesh>

      {/* Dodecahedron */}
      <mesh ref={dodecahedronRef}>
        <dodecahedronGeometry args={[1.6, 0]} />
        <meshStandardMaterial
          color="#EB0029"
          emissive="#EB0029"
          emissiveIntensity={0.35}
          metalness={0.5}
          roughness={0.25}
        />
      </mesh>

      {/* Glow aura */}
      <mesh>
        <sphereGeometry args={[2.4, 32, 32]} />
        <meshBasicMaterial color="#EB0029" transparent opacity={0.12} />
      </mesh>
    </group>
  );
}
