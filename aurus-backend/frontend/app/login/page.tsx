"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const MAX_PASSWORD_BYTES = 72;

type ApiResponse = { 
  status?: string; 
  code?: string; 
  message?: string; 
  error?: string; 
  detail?: string | Array<{ msg: string; loc?: string[] }>; 
  data?: Record<string, unknown> 
};

function getErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const p = payload as Record<string, unknown>;
  
  // Check for message field first (our standard error format)
  if (typeof p.message === "string") return p.message;
  if (typeof p.error === "string") return p.error;
  
  // Handle detail field - could be string or array
  if (p.detail !== undefined) {
    // If detail is string, use it directly
    if (typeof p.detail === "string") return p.detail;
    
    // If detail is array (Pydantic validation error), extract first error message
    if (Array.isArray(p.detail)) {
      for (const err of p.detail) {
        if (typeof err === "object" && err !== null) {
          const errObj = err as Record<string, unknown>;
          // Try to get the msg field from error object
          if (typeof errObj.msg === "string") return errObj.msg;
        }
      }
      // If we couldn't extract a specific error, join all messages
      const messages = p.detail
        .map(err => typeof err === "object" && err !== null && "msg" in err 
          ? (err as Record<string, unknown>).msg 
          : String(err))
        .filter((msg): msg is string => typeof msg === "string" && (msg as string).length > 0);
      if (messages.length > 0) return messages[0];
    }
  }
  
  return fallback;
}

function getUtf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function truncateToMaxBytes(str: string, maxBytes: number): string {
  let result = "";
  for (const char of str) {
    const test = result + char;
    if (getUtf8ByteLength(test) <= maxBytes) {
      result = test;
    } else {
      break;
    }
  }
  return result;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function isValidEmail(e: string): boolean {
    const trimmed = e.trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= 254;
  }

  function isValidPassword(p: string): boolean {
    return p.length >= 8 && getUtf8ByteLength(p) <= MAX_PASSWORD_BYTES;
  }

  function handlePasswordChange(value: string) {
    const truncated = truncateToMaxBytes(value, MAX_PASSWORD_BYTES);
    setPassword(truncated);
  }

  const formValid = isValidEmail(email) && isValidPassword(password) && !loading;

  async function submit() {
    if (!formValid) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      let data: ApiResponse;
      try {
        data = (await response.json()) as ApiResponse;
      } catch {
        throw new Error("Server error. Please try again.");
      }

      if (!response.ok) {
        throw new Error(getErrorMessage(data, "Login failed. Please check your credentials."));
      }

      const dataObj = data.data ?? {};
      const accessToken = typeof dataObj.access_token === "string" ? dataObj.access_token : "";

      if (!accessToken) {
        throw new Error("Login failed. Please try again.");
      }

      localStorage.setItem("aurus_token", accessToken);
      router.replace("/dashboard");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0a1018] p-6">
      <div className="w-full max-w-md rounded-2xl border border-cyan-200/20 bg-white/10 p-7 backdrop-blur-xl">
        <h1 className="text-2xl font-semibold text-white">Sign In</h1>
        <p className="mt-1 text-sm text-slate-300">Access your intelligence workspace.</p>

        <div className="mt-6 space-y-4">
          {/* Email Input */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              maxLength={254}
              className="w-full rounded-lg border border-slate-400/40 bg-slate-900/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-1 focus:ring-cyan-400/30 transition"
            />
          </div>

          {/* Password Input */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => handlePasswordChange(e.target.value)}
              onInput={(e) => handlePasswordChange(e.currentTarget.value)}
              placeholder="Enter password"
              className="w-full rounded-lg border border-slate-400/40 bg-slate-900/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-1 focus:ring-cyan-400/30 transition"
            />
          </div>

          {/* Error Message */}
          {error && <p className="text-sm text-rose-400 bg-rose-900/20 rounded-lg p-3 border border-rose-900/40">{error}</p>}

          {/* Sign In Button */}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!formValid}
            className="w-full mt-6 rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>

          {/* Register Link */}
          <p className="text-center text-sm text-slate-400">
            Don't have an account?{" "}
            <Link href="/register" className="text-cyan-300 hover:text-cyan-200 underline font-medium">
              Sign up
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
