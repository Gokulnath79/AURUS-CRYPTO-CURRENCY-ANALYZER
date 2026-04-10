"use client";

import Link from "next/link";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Points, PointMaterial } from "@react-three/drei";
import { useMemo, useRef } from "react";
import * as THREE from "three";

function Particles() {
  const points = useRef<THREE.Points>(null);
  const sphere = useMemo(() => {
    const arr = new Float32Array(1800);
    for (let i = 0; i < 1800; i += 3) {
      arr[i] = (Math.random() - 0.5) * 12;
      arr[i + 1] = (Math.random() - 0.5) * 7;
      arr[i + 2] = (Math.random() - 0.5) * 9;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (!points.current) return;
    points.current.rotation.y = state.clock.getElapsedTime() * 0.04;
    points.current.rotation.x = Math.sin(state.clock.getElapsedTime() * 0.2) * 0.08;
  });

  return (
    <Points ref={points} positions={sphere} stride={3} frustumCulled={false}>
      <PointMaterial transparent color="#4ed6ff" size={0.04} sizeAttenuation depthWrite={false} />
    </Points>
  );
}

export default function LandingPage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080d14] text-slate-100">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(80,180,255,0.3),transparent_30%),radial-gradient(circle_at_80%_10%,rgba(0,255,170,0.2),transparent_30%),linear-gradient(130deg,#090f1a_0%,#0b1320_45%,#05080e_100%)]" />
      <div className="absolute inset-0 opacity-90">
        <Canvas camera={{ position: [0, 0, 6], fov: 65 }}>
          <ambientLight intensity={0.5} />
          <directionalLight position={[0, 3, 2]} intensity={1.2} />
          <Float speed={1.3} rotationIntensity={0.8} floatIntensity={1.1}>
            <mesh>
              <icosahedronGeometry args={[1.5, 1]} />
              <meshStandardMaterial color="#1ad9a6" wireframe emissive="#0df5b4" emissiveIntensity={0.6} />
            </mesh>
          </Float>
          <Particles />
        </Canvas>
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-6 py-10">
        <div className="max-w-3xl rounded-3xl border border-cyan-200/20 bg-white/10 p-8 backdrop-blur-xl md:p-12">
          <p className="mb-4 inline-block rounded-full border border-cyan-200/40 bg-cyan-300/10 px-3 py-1 text-xs uppercase tracking-[0.2em] text-cyan-100">
            Production Crypto Intelligence
          </p>
          <h1 className="text-4xl font-semibold leading-tight text-white md:text-6xl">
            Multi-Coin Signal Platform with Real-Time Market Intelligence
          </h1>
          <p className="mt-5 max-w-2xl text-sm text-slate-200 md:text-base">
            Stream market data, run AI inference, monitor sentiment and trigger programmable alerts across BTC, ETH, SOL, XRP,
            DOGE and more in one dashboard.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="rounded-xl bg-cyan-400 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
            >
              Login
            </Link>
            <Link
              href="/register"
              className="rounded-xl border border-cyan-200/40 bg-slate-900/40 px-5 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-slate-900/70"
            >
              Register
            </Link>
            <Link
              href="/dashboard"
              className="rounded-xl border border-emerald-200/40 bg-emerald-500/10 px-5 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-emerald-500/20"
            >
              Enter Dashboard
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
