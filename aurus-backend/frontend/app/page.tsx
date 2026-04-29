"use client";

import { useRouter } from "next/navigation";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Points, PointMaterial } from "@react-three/drei";
import { useCallback, useMemo, useRef } from "react";
import * as THREE from "three";

import { useTheme } from "./theme-provider";

function HeroParticles({ theme }: { theme: "dark" | "light" }) {
  const points = useRef<THREE.Points>(null);
  const cloud = useMemo(() => {
    const arr = new Float32Array(2200);
    for (let i = 0; i < 2200; i += 3) {
      arr[i] = (Math.random() - 0.5) * 14;
      arr[i + 1] = (Math.random() - 0.5) * 8;
      arr[i + 2] = (Math.random() - 0.5) * 12;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (!points.current) return;
    const t = state.clock.getElapsedTime();
    points.current.rotation.y = t * 0.03;
    points.current.rotation.x = Math.sin(t * 0.14) * 0.06;
  });

  return (
    <Points ref={points} positions={cloud} stride={3} frustumCulled={false}>
      <PointMaterial
        transparent
        color={theme === "dark" ? "#62dbff" : "#2b79ff"}
        size={0.03}
        opacity={theme === "dark" ? 0.5 : 0.35}
        sizeAttenuation
        depthWrite={false}
      />
    </Points>
  );
}

const STATS = [
  { label: "Price Latency", value: "< 150ms" },
  { label: "Coins Tracked", value: "12+" },
  { label: "Signals / Day", value: "25K+" },
  { label: "Service Uptime", value: "99.9%" },
];

const PRODUCT_HIGHLIGHTS = [
  {
    title: "Real-Time Prices",
    description: "Exchange-linked live ticks with resilient caching and low-latency updates.",
    accent: "from-cyan-400 to-blue-500",
    glyph: "RT",
  },
  {
    title: "AI Signals",
    description: "Actionable bullish, bearish, and neutral directional intelligence in real time.",
    accent: "from-violet-400 to-indigo-500",
    glyph: "AI",
  },
  {
    title: "Multi-Currency Support",
    description: "Instant value rendering across USD, INR, EUR, GBP, JPY, and AED.",
    accent: "from-emerald-400 to-teal-500",
    glyph: "FX",
  },
  {
    title: "Trend Charts",
    description: "Responsive historical trend visualization with timeframe-based chart data.",
    accent: "from-blue-400 to-sky-500",
    glyph: "CH",
  },
  {
    title: "Fear & Greed Analytics",
    description: "Sentiment pulse with confidence-weighted bullish, neutral, and bearish flows.",
    accent: "from-orange-400 to-amber-500",
    glyph: "FG",
  },
  {
    title: "Docker Microservices",
    description: "Containerized architecture across API, ingestion, processing, AI, and alerts.",
    accent: "from-slate-400 to-slate-600",
    glyph: "MS",
  },
  {
    title: "Redis Speed Layer",
    description: "Fast cache reads for price and market paths with graceful stale-data fallback.",
    accent: "from-rose-400 to-pink-500",
    glyph: "RD",
  },
  {
    title: "Smart Alerts",
    description: "Rule-based trigger engine for threshold and spread-based market event alerts.",
    accent: "from-fuchsia-400 to-purple-500",
    glyph: "AL",
  },
];

const TESTIMONIALS = [
  {
    quote: "Aurus looks and feels like an institutional product. Fast, clear, and investor-ready.",
    name: "Maya Patel",
    role: "Partner, Northwave Ventures",
  },
  {
    quote: "The multi-signal workflow is exactly what serious crypto desks need in one screen.",
    name: "Ethan Ross",
    role: "Head of Research, Meridian Capital",
  },
  {
    quote: "The UX quality alone makes this portfolio stand out immediately in interviews.",
    name: "Anika Mehra",
    role: "Principal Engineer, FinTech",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const highlightsRef = useRef<HTMLElement | null>(null);

  const scrollToHighlights = useCallback(() => {
    highlightsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <main className="relative min-h-screen overflow-hidden text-[var(--text-primary)]">
      <div
        className={`absolute inset-0 transition-all duration-300 ${
          isDark
            ? "bg-[radial-gradient(circle_at_15%_15%,rgba(90,124,255,0.34),transparent_34%),radial-gradient(circle_at_80%_8%,rgba(61,232,179,0.24),transparent_34%),linear-gradient(145deg,#050913_0%,#081227_52%,#060d1d_100%)]"
            : "bg-[radial-gradient(circle_at_14%_16%,rgba(103,125,255,0.22),transparent_34%),radial-gradient(circle_at_84%_8%,rgba(43,180,160,0.16),transparent_34%),linear-gradient(145deg,#f7faff_0%,#edf3ff_52%,#e6eeff_100%)]"
        }`}
      />
      <div className="absolute inset-0 opacity-90">
        <Canvas camera={{ position: [0, 0, 6], fov: 64 }} dpr={[1, 1.3]} gl={{ antialias: false, alpha: true }}>
          <ambientLight intensity={isDark ? 0.45 : 0.5} />
          <directionalLight position={[0, 3, 2]} intensity={isDark ? 1.1 : 0.9} />
          <Float speed={0.9} rotationIntensity={0.5} floatIntensity={0.7}>
            <mesh>
              <torusKnotGeometry args={[1.1, 0.28, 150, 20]} />
              <meshStandardMaterial
                color={isDark ? "#58dbf3" : "#365cff"}
                wireframe
                emissive={isDark ? "#4ce2ea" : "#4f8bff"}
                emissiveIntensity={isDark ? 0.45 : 0.22}
              />
            </mesh>
          </Float>
          <HeroParticles theme={theme} />
        </Canvas>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col px-5 pb-16 pt-6 md:px-10">
        <header className="fade-up panel flex items-center justify-between rounded-2xl px-4 py-3 md:px-5">
          <div>
            <p className="font-title text-lg font-semibold">Aurus</p>
            <p className="text-xs text-[var(--text-muted)]">Real-Time Crypto Intelligence</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={toggleTheme} className="btn-ghost rounded-xl px-3 py-2 text-sm">
              {isDark ? "Light Mode" : "Dark Mode"}
            </button>
            <button onClick={() => router.push("/dashboard")} className="btn-primary rounded-xl px-4 py-2 text-sm">
              Go to Dashboard
            </button>
          </div>
        </header>

        <section className="fade-up mt-8 grid gap-8 lg:grid-cols-[1.3fr_0.9fr]">
          <div className="panel rounded-3xl p-7 md:p-10">
            <p
              className={`mb-4 inline-flex rounded-full border px-3 py-1 text-xs uppercase tracking-[0.2em] ${
                isDark ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-100" : "border-blue-300/60 bg-blue-50 text-blue-700"
              }`}
            >
              Portfolio Flagship Build
            </p>
            <h1 className="font-title text-4xl font-semibold leading-tight md:text-6xl">
              Institutional-grade market intelligence with startup-level product polish
            </h1>
            <p className="mt-5 max-w-2xl text-sm text-[var(--text-soft)] md:text-base">
              Aurus combines live market streams, AI signal scoring, sentiment indexing, and
              alert orchestration into a premium multi-coin cockpit designed to look investor-ready and recruiter-impressive.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button onClick={() => router.push("/dashboard")} className="btn-primary rounded-xl px-6 py-3 text-sm">
                Launch Dashboard
              </button>
              <button onClick={scrollToHighlights} className="btn-ghost rounded-xl px-6 py-3 text-sm">
                View Product Highlights
              </button>
            </div>
          </div>

          <div className="glass-soft fade-up rounded-3xl p-6">
            <p className="font-title text-sm uppercase tracking-[0.18em] text-[var(--text-muted)]">System Status</p>
            <div className="mt-4 space-y-3">
              {[
                "Kafka ingestion pipeline active",
                "Redis cache hot for market snapshots",
                "AI model endpoint synchronized",
                "Sentiment feed and alerts online",
              ].map((item) => (
                <div key={item} className="rounded-xl border border-[var(--panel-border)] bg-[var(--glass-bg)] px-4 py-3 text-sm text-[var(--text-soft)]">
                  {item}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {STATS.map((stat, index) => (
            <div key={stat.label} className="glass-soft fade-up rounded-2xl p-5" style={{ animationDelay: `${index * 70}ms` }}>
              <p className="text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">{stat.label}</p>
              <p className="font-title mt-2 text-3xl font-semibold">{stat.value}</p>
            </div>
          ))}
        </section>

        <section ref={highlightsRef} className="mt-10 scroll-mt-24">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <p className={`text-xs uppercase tracking-[0.18em] ${isDark ? "text-cyan-200/85" : "text-blue-700/85"}`}>
                Product Highlights
              </p>
              <h2 className="font-title mt-1 text-2xl font-semibold md:text-3xl">Built for performance, clarity, and scale</h2>
            </div>
            <span className="hidden rounded-full border border-[var(--panel-border)] bg-[var(--glass-bg)] px-3 py-1 text-xs text-[var(--text-muted)] md:inline-flex">
              Startup-grade UX
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {PRODUCT_HIGHLIGHTS.map((feature, index) => (
              <article
                key={feature.title}
                className={`fade-up glass-soft group rounded-2xl p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl ${
                  isDark ? "hover:border-cyan-300/45" : "hover:border-blue-300/80"
                }`}
                style={{ animationDelay: `${index * 55}ms` }}
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${feature.accent} text-xs font-bold text-white shadow-md`}>
                    {feature.glyph}
                  </span>
                  <span className={`text-[10px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                    Feature
                  </span>
                </div>
                <h3 className="font-title text-lg font-semibold leading-tight">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-soft)]">{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-title text-xl font-semibold">Investor & Industry Feedback</h2>
            <span className="text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">Mock References</span>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {TESTIMONIALS.map((entry) => (
              <article key={entry.name} className="glass-soft rounded-2xl p-5 transition duration-300 hover:-translate-y-0.5 hover:border-cyan-300/40">
                <p className="text-sm leading-relaxed text-[var(--text-soft)]">"{entry.quote}"</p>
                <div className="mt-4">
                  <p className="font-title text-sm font-semibold">{entry.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{entry.role}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
