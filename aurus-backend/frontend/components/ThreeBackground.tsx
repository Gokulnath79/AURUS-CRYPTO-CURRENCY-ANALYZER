"use client";

import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

type Theme = "dark" | "light";
type Props = { coin: string; theme?: Theme };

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

const BACKGROUND_POINT_COUNT = 720;
const BACKGROUND_SPREAD = 12;

function normalizeCoin(coin: string): string {
  const upper = coin.toUpperCase();
  return upper.endsWith("USD") ? upper.slice(0, -3) : upper;
}

const tempObject = new THREE.Object3D();

function SceneLayer({ preset, theme }: { preset: ScenePreset; theme: Theme }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const polyhedrons = useMemo(() => {
    return Array.from({ length: 8 }).map(() => ({
      x: (Math.random() - 0.5) * 22,
      y: (Math.random() - 0.5) * 14,
      z: -4 - Math.random() * 8,
      scale: 0.4 + Math.random() * 1.2,
      speedX: 0.02 + Math.random() * 0.05,
      speedY: 0.03 + Math.random() * 0.06,
      phaseX: Math.random() * Math.PI * 2,
      phaseY: Math.random() * Math.PI * 2,
      rotSpeedX: (Math.random() - 0.5) * 0.06,
      rotSpeedY: (Math.random() - 0.5) * 0.06,
      rotSpeedZ: (Math.random() - 0.5) * 0.06,
    }));
  }, []);

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const t = clock.getElapsedTime();

    polyhedrons.forEach((poly, i) => {
      const x = poly.x + Math.sin(t * poly.speedX + poly.phaseX) * 1.5;
      const y = poly.y + Math.sin(t * poly.speedY + poly.phaseY) * 1.0;
      const z = poly.z;
      
      tempObject.position.set(x, y, z);
      tempObject.rotation.set(
        t * poly.rotSpeedX,
        t * poly.rotSpeedY,
        t * poly.rotSpeedZ
      );
      tempObject.scale.setScalar(poly.scale);
      tempObject.updateMatrix();
      
      meshRef.current!.setMatrixAt(i, tempObject.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  const { color, emissiveIntensity, opacity } = useMemo(() => {
    if (theme === "dark") {
      return { color: "#00e5ff", emissiveIntensity: 0.4, opacity: 0.15 };
    } else {
      return { color: "#1e3a8a", emissiveIntensity: 0.1, opacity: 0.45 };
    }
  }, [theme]);

  return (
    <instancedMesh ref={meshRef} args={[undefined as any, undefined as any, 8]}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial 
        color={color}
        emissive={color}
        emissiveIntensity={emissiveIntensity}
        transparent
        opacity={opacity}
        wireframe
      />
    </instancedMesh>
  );
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return reduced;
}

function ThreeBackgroundComponent({ coin, theme = "light" }: Props) {
  const normalized = normalizeCoin(coin);
  const preset = PRESETS[normalized] ?? PRESETS.BTC;
  const reducedMotion = usePrefersReducedMotion();

  const overlay = theme === "dark"
    ? "radial-gradient(circle_at_15%_8%,rgba(82,120,228,0.18),transparent_34%),radial-gradient(circle_at_88%_100%,rgba(62,230,232,0.12),transparent_36%),linear-gradient(150deg,#050b18,#081325_55%,#09172b)"
    : "radial-gradient(circle_at_15%_8%,rgba(80,117,245,0.16),transparent_32%),radial-gradient(circle_at_88%_100%,rgba(16,162,132,0.1),transparent_34%),linear-gradient(150deg,#f5f9ff,#ebf2ff_55%,#e6eeff)";

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -20,
        pointerEvents: "none",
      }}
    >
      <div style={{ position: "absolute", inset: 0, background: overlay, transition: "background 0.35s ease" }} />
      {!reducedMotion ? (
        <Canvas
          camera={{ position: [0, 0, 8], fov: 60 }}
          dpr={[1, 1.2]}
          gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
        >
          <ambientLight intensity={theme === "dark" ? 0.24 : 0.3} color={preset.color} />
          <pointLight position={[2, 3, 4]} intensity={theme === "dark" ? 0.4 : 0.34} color={preset.color} />
          <SceneLayer preset={preset} theme={theme} />
        </Canvas>
      ) : null}
    </div>
  );
}

export default memo(ThreeBackgroundComponent);
