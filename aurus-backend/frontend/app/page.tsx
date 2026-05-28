"use client";

import { useRouter } from "next/navigation";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Shield, Zap, Coins, TrendingUp } from "lucide-react";

import { useTheme } from "./theme-provider";

// Custom hook for animated counter on scroll
function useCounterAnimation(
  targetValue: number,
  duration: number = 1.2,
  format: "percentage" | "milliseconds" | "number" | "number-plus" | "thousands-plus" = "number"
) {
  const [count, setCount] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isVisible) {
          setIsVisible(true);
        }
      },
      { threshold: 0.3 }
    );

    if (ref.current) {
      observer.observe(ref.current);
    }

    return () => {
      if (ref.current) {
        observer.unobserve(ref.current);
      }
    };
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible) return;

    let currentCount = 0;
    const increment = targetValue / (duration * 60);
    const interval = setInterval(() => {
      currentCount += increment;
      if (currentCount >= targetValue) {
        setCount(targetValue);
        clearInterval(interval);
      } else {
        setCount(Math.floor(currentCount));
      }
    }, 16);

    return () => clearInterval(interval);
  }, [isVisible, targetValue, duration]);

  const formatValue = () => {
    if (format === "percentage") return `${count}%`;
    if (format === "milliseconds") return `${count}ms`;
    if (format === "number-plus") return `${count}+`;
    if (format === "thousands-plus") return `${count}K+`;
    return `${count}`;
  };

  return { count, formattedValue: formatValue(), ref };
}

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
    <points ref={points} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[cloud, 3]} />
      </bufferGeometry>
      <pointsMaterial
        transparent
        color={theme === "dark" ? "#62dbff" : "#2b79ff"}
        size={0.03}
        opacity={theme === "dark" ? 0.5 : 0.35}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
}

const STATS = [
  { label: "Price Latency", value: "< 150ms" },
  { label: "Coins Tracked", value: "12+" },
  { label: "Signals / Day", value: "25K+" },
  { label: "Service Uptime", value: "99.9%" },
];

const TRUST_METRICS = [
  {
    label: "Uptime Guarantee",
    value: 99.9,
    unit: "%",
    format: "percentage" as const,
    description: "Institutional-grade availability",
    icon: "shield",
  },
  {
    label: "Avg Response Time",
    value: 150,
    unit: "ms",
    format: "milliseconds" as const,
    description: "Sub-150ms latency across all endpoints",
    icon: "zap",
  },
  {
    label: "Coins Tracked",
    value: 12,
    unit: "+",
    format: "number-plus" as const,
    description: "Real-time market coverage",
    icon: "coins",
  },
  {
    label: "Signals Daily",
    value: 25,
    unit: "K+",
    format: "thousands-plus" as const,
    description: "AI-powered trading intelligence",
    icon: "trending",
  },
];

type TrustMetric = (typeof TRUST_METRICS)[number];

function TrustMetricCard({ metric, isDark }: { metric: TrustMetric; isDark: boolean }) {
  const { count, ref } = useCounterAnimation(metric.value, 1.2, metric.format);

  let displayValue = "";
  if (metric.format === "percentage") displayValue = `${count}%`;
  else if (metric.format === "milliseconds") displayValue = `${count}ms`;
  else if (metric.format === "number-plus") displayValue = `${count}+`;
  else if (metric.format === "thousands-plus") displayValue = `${count}K+`;
  else displayValue = `${count}`;

  const iconProps = {
    size: 40,
    strokeWidth: 1.5,
    className: "transition-transform duration-300 group-hover:scale-110",
  };

  const iconClass = `${iconProps.className} ${isDark ? "text-cyan-400" : "text-blue-600"}`;

  const renderIcon = () => {
    switch (metric.icon) {
      case "shield":
        return <Shield {...iconProps} className={iconClass} />;
      case "zap":
        return <Zap {...iconProps} className={iconClass} />;
      case "coins":
        return <Coins {...iconProps} className={iconClass} />;
      case "trending":
        return <TrendingUp {...iconProps} className={iconClass} />;
      default:
        return null;
    }
  };

  return (
    <div
      ref={ref}
      className={`metric-card group rounded-2xl border transition-all duration-500 hover:-translate-y-1 ${
        isDark
          ? "bg-slate-800/50 border-slate-700/50 hover:border-cyan-400/50 hover:bg-slate-800/70"
          : "bg-white/80 border-slate-200/50 hover:border-blue-300/60 hover:bg-white"
      }`}
      style={{
        boxShadow: isDark ? "0 20px 50px rgba(0, 0, 0, 0.4)" : "0 20px 50px rgba(63, 97, 161, 0.15)",
        transition: "all 0.5s cubic-bezier(0.4, 0, 0.2, 1)",
      }}
    >
      <div className="p-6 h-full flex flex-col">
        <div className="mb-6 transform transition-all duration-300 group-hover:scale-105">{renderIcon()}</div>
        <div className="counter-animate mb-4">
          <div className="font-title text-3xl sm:text-4xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
            {displayValue}
          </div>
        </div>
        <h3 className={`font-title text-sm sm:text-base font-semibold leading-snug mb-3 ${isDark ? "text-white" : "text-slate-800"}`}>
          {metric.label}
        </h3>
        <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? "text-slate-400" : "text-slate-600"}`}>
          {metric.description}
        </p>
      </div>
    </div>
  );
}

const TECH_STACK = [
  {
    name: "Next.js",
    description: "React framework",
    icon: "⚫",
    color: "from-slate-600 to-slate-800",
  },
  {
    name: "TypeScript",
    description: "Type safety",
    icon: "🔷",
    color: "from-blue-500 to-blue-700",
  },
  {
    name: "FastAPI",
    description: "Python backend",
    icon: "⚡",
    color: "from-emerald-500 to-teal-700",
  },
  {
    name: "Redis",
    description: "Cache layer",
    icon: "🔴",
    color: "from-rose-500 to-red-700",
  },
  {
    name: "Kafka",
    description: "Event streaming",
    icon: "📨",
    color: "from-amber-500 to-orange-700",
  },
  {
    name: "Docker",
    description: "Containerization",
    icon: "🐳",
    color: "from-sky-500 to-blue-700",
  },
  {
    name: "Three.js",
    description: "3D graphics",
    icon: "🔮",
    color: "from-violet-500 to-purple-700",
  },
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
  const [highlightsModalOpen, setHighlightsModalOpen] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);
  const touchStartX = useRef<number>(0);
  const touchEndX = useRef<number>(0);

  // Navigate carousel
  const goToSlide = (index: number) => {
    setCurrentSlide((index + PRODUCT_HIGHLIGHTS.length) % PRODUCT_HIGHLIGHTS.length);
  };

  const nextSlide = () => goToSlide(currentSlide + 1);
  const prevSlide = () => goToSlide(currentSlide - 1);

  // Keyboard and escape handlers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!highlightsModalOpen) return;
      if (e.key === "Escape") setHighlightsModalOpen(false);
      if (e.key === "ArrowRight") nextSlide();
      if (e.key === "ArrowLeft") prevSlide();
    };

    if (highlightsModalOpen) {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [highlightsModalOpen, currentSlide]);

  // Body scroll lock when modal open
  useEffect(() => {
    if (highlightsModalOpen) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "auto";
      };
    }
  }, [highlightsModalOpen]);

  // Touch swipe handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.changedTouches[0].screenX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    touchEndX.current = e.changedTouches[0].screenX;
    const diff = touchStartX.current - touchEndX.current;
    if (Math.abs(diff) > 50) {
      if (diff > 0) nextSlide();
      else prevSlide();
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden text-[var(--text-primary)]">
      <div
        className={`absolute inset-0 transition-all duration-300 ${
          isDark
            ? "bg-[radial-gradient(circle_at_15%_15%,rgba(90,124,255,0.34),transparent_34%),radial-gradient(circle_at_80%_8%,rgba(61,232,179,0.24),transparent_34%),linear-gradient(145deg,#050913_0%,#081227_52%,#060d1d_100%)]"
            : "bg-[radial-gradient(circle_at_14%_16%,rgba(103,125,255,0.22),transparent_34%),radial-gradient(circle_at_84%_8%,rgba(43,180,160,0.16),transparent_34%),linear-gradient(145deg,#f7faff_0%,#edf3ff_52%,#e6eeff_100%)]"
        }`}
      />
      <div className="absolute inset-0 pointer-events-none opacity-50 z-0">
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

      <div className="relative z-20 mx-auto flex w-full max-w-7xl flex-col px-5 pb-16 pt-6 md:px-10">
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
              <button onClick={() => setHighlightsModalOpen(true)} className="btn-ghost rounded-xl px-6 py-3 text-sm">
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
                <div key={item} className={`rounded-xl border px-4 py-3 text-sm transition-colors duration-200 ${
                  isDark 
                    ? "border-[var(--panel-border)] bg-[var(--glass-bg)] text-[var(--text-soft)]"
                    : "border-blue-200/60 bg-blue-50/80 text-slate-700 font-medium"
                }`}>
                  {item}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Premium Trust Metrics Section */}
        <section className="mt-14 sm:mt-18 relative">
          {/* Local background to separate from global 3D canvas */}
          <div className={`absolute inset-0 -mx-5 md:-mx-10 rounded-3xl ${isDark ? "bg-gradient-to-b from-slate-900/60 via-slate-800/40 to-slate-900/60" : "bg-gradient-to-b from-white/80 via-slate-50/60 to-white/80"}`} style={{ zIndex: -1 }} />
          
          <div className="py-12 sm:py-16 px-2">
            <div className="mb-12 sm:mb-16 text-center">
              <p className={`text-xs uppercase tracking-[0.2em] font-semibold mb-4 ${isDark ? "text-cyan-300/80" : "text-blue-700/90"}`}>
                Enterprise Reliability
              </p>
              <h2 className={`font-title text-2xl sm:text-3xl md:text-4xl font-semibold leading-snug sm:leading-tight ${isDark ? "text-white" : "text-slate-900"}`}>
                Built for scale and reliability
              </h2>
              <p className={`mt-6 sm:mt-7 text-sm sm:text-base max-w-2xl mx-auto leading-relaxed ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                Trusted by institutional traders and investment firms worldwide
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {TRUST_METRICS.map((metric) => (
                <TrustMetricCard key={metric.label} metric={metric} isDark={isDark} />
              ))}
            </div>
          </div>
        </section>

        <section className="mt-12">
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

      {/* Premium Modal Carousel */}
      {highlightsModalOpen && (
        <div
          className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm transition-opacity duration-300"
          onClick={() => setHighlightsModalOpen(false)}
        >
          <div
            className="modal-content relative w-full max-w-2xl mx-auto px-4 sm:px-6 py-6"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {/* Modal Container */}
            <div
              className={`rounded-3xl border transition-all duration-300 ${
                isDark
                  ? "border-cyan-300/30 bg-gradient-to-br from-slate-900/95 via-slate-800/95 to-slate-900/95 shadow-2xl"
                  : "border-blue-200/40 bg-gradient-to-br from-white/95 via-blue-50/95 to-white/95 shadow-2xl"
              }`}
              style={{ backdropFilter: "blur(12px)" }}
            >
              {/* Close Button */}
              <button
                onClick={() => setHighlightsModalOpen(false)}
                className={`absolute top-5 right-5 z-10 rounded-lg p-2 transition-all duration-200 ${
                  isDark
                    ? "hover:bg-cyan-500/20 text-cyan-300"
                    : "hover:bg-blue-100 text-blue-700"
                }`}
                aria-label="Close modal"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              {/* Modal Header */}
              <div className="px-6 sm:px-8 pt-6 pb-4 border-b border-[var(--panel-border)]">
                <h2 className="font-title text-2xl sm:text-3xl font-semibold">Product Highlights</h2>
                <p className={`text-sm mt-1 ${isDark ? "text-cyan-200/70" : "text-blue-700/70"}`}>
                  Built for performance, clarity, and scale
                </p>
              </div>

              {/* Carousel Container */}
              <div className="relative overflow-hidden">
                {/* Slide Wrapper */}
                <div
                  className="flex transition-transform duration-500 ease-out"
                  style={{
                    transform: `translateX(calc(-${currentSlide} * 100%))`,
                  }}
                >
                  {PRODUCT_HIGHLIGHTS.map((feature, index) => (
                    <div
                      key={feature.title}
                      className="w-full flex-shrink-0 px-6 sm:px-8 py-8 sm:py-10"
                    >
                      {/* Slide Content */}
                      <div className="text-center">
                        {/* Icon/Glyph */}
                        <div className={`inline-flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-2xl bg-gradient-to-br ${feature.accent} text-base sm:text-xl font-bold text-white shadow-lg mb-5 transform transition-transform duration-300 hover:scale-105`}>
                          {feature.glyph}
                        </div>

                        {/* Title */}
                        <h3 className="font-title text-xl sm:text-2xl font-semibold mt-4 leading-tight">
                          {feature.title}
                        </h3>

                        {/* Description */}
                        <p className="mt-4 text-sm sm:text-base text-[var(--text-soft)] max-w-md mx-auto leading-relaxed">
                          {feature.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Navigation Arrows */}
                <button
                  onClick={prevSlide}
                  className={`absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-10 p-2 rounded-lg transition-all duration-200 ${
                    isDark
                      ? "hover:bg-cyan-500/20 text-cyan-300"
                      : "hover:bg-blue-100 text-blue-700"
                  }`}
                  aria-label="Previous slide"
                >
                  <svg className="w-6 h-6 sm:w-7 sm:h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>

                <button
                  onClick={nextSlide}
                  className={`absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-10 p-2 rounded-lg transition-all duration-200 ${
                    isDark
                      ? "hover:bg-cyan-500/20 text-cyan-300"
                      : "hover:bg-blue-100 text-blue-700"
                  }`}
                  aria-label="Next slide"
                >
                  <svg className="w-6 h-6 sm:w-7 sm:h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>

              {/* Pagination Dots */}
              <div className="flex items-center justify-center gap-2 px-6 sm:px-8 pb-6 sm:pb-8">
                {PRODUCT_HIGHLIGHTS.map((_, index) => (
                  <button
                    key={index}
                    onClick={() => goToSlide(index)}
                    className={`rounded-full transition-all duration-300 ${
                      index === currentSlide
                        ? isDark
                          ? "h-2 w-8 bg-cyan-400"
                          : "h-2 w-8 bg-blue-500"
                        : isDark
                        ? "h-2 w-2 bg-cyan-300/40 hover:bg-cyan-300/60"
                        : "h-2 w-2 bg-blue-300/40 hover:bg-blue-300/60"
                    }`}
                    aria-label={`Go to slide ${index + 1}`}
                    aria-current={index === currentSlide ? "true" : "false"}
                  />
                ))}
              </div>

              {/* Slide Counter */}
              <div className={`text-center pb-6 text-xs sm:text-sm font-medium ${isDark ? "text-cyan-300/60" : "text-blue-600/60"}`}>
                {currentSlide + 1} / {PRODUCT_HIGHLIGHTS.length}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
