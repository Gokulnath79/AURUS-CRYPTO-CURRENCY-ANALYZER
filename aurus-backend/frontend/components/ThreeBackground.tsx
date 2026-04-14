"use client";

import React, { Suspense, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { PerspectiveCamera, Grid } from "@react-three/drei";
import * as THREE from "three";

// Import individual coin scene components
import BTCScene from "./scenes/BTCScene";
import ETHScene from "./scenes/ETHScene";
import SOLScene from "./scenes/SOLScene";
import XRPScene from "./scenes/XRPScene";
import BNBScene from "./scenes/BNBScene";
import ADAScene from "./scenes/ADAScene";
import DOGEScene from "./scenes/DOGEScene";
import TRXScene from "./scenes/TRXScene";
import SHIBScene from "./scenes/SHIBScene";
import USDTScene from "./scenes/USDTScene";
import USDCScene from "./scenes/USDCScene";
import BDXScene from "./scenes/BDXScene";

interface Props {
  coin: string;
}

// Scene component lookup
const SCENE_COMPONENTS: Record<string, React.FC<{ opacity: number }>> = {
  BTCUSD: BTCScene,
  ETHUSD: ETHScene,
  SOLUSD: SOLScene,
  XRPUSD: XRPScene,
  BNBUSD: BNBScene,
  ADAUSD: ADAScene,
  DOGEUSD: DOGEScene,
  TRXUSD: TRXScene,
  SHIBUSD: SHIBScene,
  USDTUSD: USDTScene,
  USDCUSD: USDCScene,
  BDXUSD: BDXScene,
};

// Lighting setup component
function LightingSetup() {
  return (
    <>
      <ambientLight intensity={1} />
      <directionalLight position={[5, 5, 5]} intensity={2} />
      <pointLight position={[10, 10, 10]} intensity={1.5} color="#ffffff" />
      <pointLight position={[-10, -10, 10]} intensity={0.8} color="#6366f1" />
    </>
  );
}

// Background scene environment
function Environment({ coin }: { coin: string }) {
  const SceneComponent = SCENE_COMPONENTS[coin] ?? BTCScene;

  return (
    <>
      <LightingSetup />
      <Suspense fallback={null}>
        <SceneComponent opacity={1} />
      </Suspense>
    </>
  );
}

export default function ThreeBackground({ coin }: Props) {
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
        camera={{ position: [0, 0, 8], fov: 60, near: 0.1, far: 1000 }}
        performance={{ min: 0.5 }}
        dpr={[1, 1.5]}
        gl={{ alpha: true }}
        style={{ background: "transparent" }}
      >
        <PerspectiveCamera makeDefault />
        <Environment coin={coin} />
      </Canvas>
    </div>
  );
}
