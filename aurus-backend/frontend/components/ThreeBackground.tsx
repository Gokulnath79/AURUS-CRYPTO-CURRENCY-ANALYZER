"use client";

import React, { memo, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

type Props = { coin: string };

type ScenePreset = {
  color: string;
  speed: number;
  mode: "grid" | "particles" | "waves" | "network" | "streams" | "ripples";
};

const PRESETS: Record<string, ScenePreset> = {
  BTC: { color: "#f59e0b", speed: 0.012, mode: "grid" },
  ETH: { color: "#3b82f6", speed: 0.01, mode: "particles" },
  BNB: { color: "#facc15", speed: 0.011, mode: "waves" },
  SOL: { color: "#8b5cf6", speed: 0.013, mode: "waves" },
  ADA: { color: "#60a5fa", speed: 0.009, mode: "ripples" },
  XRP: { color: "#38bdf8", speed: 0.009, mode: "ripples" },
  DOGE: { color: "#f59e0b", speed: 0.012, mode: "particles" },
  MATIC: { color: "#a78bfa", speed: 0.01, mode: "grid" },
  DOT: { color: "#f472b6", speed: 0.011, mode: "network" },
  LTC: { color: "#e2e8f0", speed: 0.008, mode: "streams" },
  AVAX: { color: "#ef4444", speed: 0.012, mode: "streams" },
  LINK: { color: "#3b82f6", speed: 0.01, mode: "network" },
};
const BACKGROUND_POINT_COUNT = 900;
const BACKGROUND_SPREAD = 12;

function normalizeCoin(coin: string): string {
  const upper = coin.toUpperCase();
  return upper.endsWith("USD") ? upper.slice(0, -3) : upper;
}

function SceneLayer({ preset }: { preset: ScenePreset }) {
  const pointsRef = useRef<THREE.Points>(null);
  const linesRef = useRef<THREE.LineSegments>(null);

  const points = useMemo(() => {
    const arr = new Float32Array(BACKGROUND_POINT_COUNT * 3);
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = (Math.random() - 0.5) * BACKGROUND_SPREAD;
      arr[i + 1] = (Math.random() - 0.5) * (BACKGROUND_SPREAD * 0.6);
      arr[i + 2] = (Math.random() - 0.5) * BACKGROUND_SPREAD;
    }
    return arr;
  }, []);

  const lines = useMemo(() => {
    const segments = Math.floor(BACKGROUND_POINT_COUNT / 6);
    const arr = new Float32Array(segments * 6);
    for (let i = 0; i < arr.length; i += 6) {
      const x = (Math.random() - 0.5) * BACKGROUND_SPREAD;
      const y = (Math.random() - 0.5) * (BACKGROUND_SPREAD * 0.6);
      const z = (Math.random() - 0.5) * BACKGROUND_SPREAD;
      arr[i] = x;
      arr[i + 1] = y;
      arr[i + 2] = z;
      arr[i + 3] = x + (Math.random() - 0.5) * 0.9;
      arr[i + 4] = y + (Math.random() - 0.5) * 0.9;
      arr[i + 5] = z + (Math.random() - 0.5) * 0.9;
    }
    return arr;
  }, []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();

    if (pointsRef.current) {
      pointsRef.current.rotation.y = t * preset.speed;
      pointsRef.current.rotation.x = Math.sin(t * preset.speed * 4) * 0.05;
      if (preset.mode === "waves" || preset.mode === "ripples") {
        pointsRef.current.position.y = Math.sin(t * preset.speed * 8) * 0.15;
      }
    }

    if (linesRef.current) {
      linesRef.current.rotation.y = -t * preset.speed * 0.7;
      linesRef.current.rotation.z = Math.sin(t * preset.speed * 3) * 0.04;
      if (preset.mode === "streams") {
        linesRef.current.position.x = Math.sin(t * preset.speed * 6) * 0.2;
      }
    }
  });

  return (
    <>
      <points ref={pointsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={points.length / 3} array={points} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial color={preset.color} size={0.03} transparent opacity={0.5} depthWrite={false} />
      </points>

      <lineSegments ref={linesRef} visible={preset.mode !== "particles"}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={lines.length / 3} array={lines} itemSize={3} />
        </bufferGeometry>
        <lineBasicMaterial color={preset.color} transparent opacity={0.22} />
      </lineSegments>
    </>
  );
}

function ThreeBackgroundComponent({ coin }: Props) {
  const normalized = normalizeCoin(coin);
  const preset = PRESETS[normalized] ?? PRESETS.BTC;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        zIndex: -10,
        pointerEvents: "none",
      }}
    >
      <Canvas
        camera={{ position: [0, 0, 8], fov: 60 }}
        dpr={[1, 1.2]}
        gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
      >
        <ambientLight intensity={0.28} color={preset.color} />
        <pointLight position={[2, 3, 4]} intensity={0.45} color={preset.color} />
        <SceneLayer preset={preset} />
      </Canvas>
    </div>
  );
}

export default memo(ThreeBackgroundComponent);
