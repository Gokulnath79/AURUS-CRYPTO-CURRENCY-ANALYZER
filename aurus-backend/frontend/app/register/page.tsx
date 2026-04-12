"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const MAX_PASSWORD_BYTES = 71;
const MIN_PASSWORD_CHARS = 8;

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
          // Fallback: try to build message from loc and msg
          if (typeof errObj.msg === "string") {
            return errObj.msg;
          }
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
  // Use Intl.Segmenter to prevent truncating wide multi-byte characters and creating corrupt UTF-8 sequences
  const segments = typeof Intl !== 'undefined' && Intl.Segmenter
    ? Array.from(new Intl.Segmenter().segment(str)).map(x => x.segment)
    : Array.from(str);
  
  for (const char of segments) {
    const test = result + char;
    if (getUtf8ByteLength(test) <= maxBytes) {
      result = test;
    } else {
      break;
    }
  }
  return result;
}

function getPasswordErrorMessage(password: string): string {
  if (!password) return "";
  
  const charLength = password.length;
  const byteLength = getUtf8ByteLength(password);
  
  // Check for minimum length (by character count, since frontend truncates bytes)
  if (charLength < MIN_PASSWORD_CHARS) {
    return "Password must be at least 8 characters.";
  }
  
  // Check for maximum byte length (shouldn't happen due to truncation, but show if it does)
  if (byteLength > MAX_PASSWORD_BYTES) {
    return `Password is too long (${byteLength} bytes / max 71 bytes).`;
  }
  
  return "";
}

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordTruncatedMessage, setPasswordTruncatedMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function isValidName(n: string): boolean {
    const trimmed = n.trim();
    return trimmed.length >= 3 && trimmed.length <= 80;
  }

  function isValidEmail(e: string): boolean {
    const trimmed = e.trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= 254;
  }

  function isValidPassword(p: string): boolean {
    const bytes = getUtf8ByteLength(p);
    return p.length >= MIN_PASSWORD_CHARS && bytes <= MAX_PASSWORD_BYTES;
  }

  function handlePasswordChange(value: string) {
    const byteLength = getUtf8ByteLength(value);
    const truncated = truncateToMaxBytes(value, MAX_PASSWORD_BYTES);
    
    // Show message if truncation occurred
    if (getUtf8ByteLength(truncated) < getUtf8ByteLength(value)) {
      setPasswordTruncatedMessage("Password truncated to 71 bytes maximum.");
    } else {
      setPasswordTruncatedMessage("");
    }
    
    setPassword(truncated);
  }

  function handleConfirmPasswordChange(value: string) {
    const truncated = truncateToMaxBytes(value, MAX_PASSWORD_BYTES);
    setConfirmPassword(truncated);
  }

  const formValid = isValidName(name) && isValidEmail(email) && isValidPassword(password) && password === confirmPassword && !loading;

  async function submit() {
    if (!formValid) return;

    setLoading(true);
    setError("");

    try {
      const registerResponse = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      let registerData: ApiResponse;
      try {
        registerData = (await registerResponse.json()) as ApiResponse;
      } catch {
        throw new Error("Server error. Please try again.");
      }

      if (!registerResponse.ok) {
        throw new Error(getErrorMessage(registerData, "Registration failed. Please try again."));
      }

      const loginResponse = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      let loginData: ApiResponse;
      try {
        loginData = (await loginResponse.json()) as ApiResponse;
      } catch {
        throw new Error("Server error. Please try again.");
      }

      const loginDataObj = loginData.data ?? {};
      const accessToken = typeof loginDataObj.access_token === "string" ? loginDataObj.access_token : "";

      if (!loginResponse.ok || !accessToken) {
        setError("Account created! Please log in.");
        return;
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
        <h1 className="text-2xl font-semibold text-white">Create Account</h1>
        <p className="mt-1 text-sm text-slate-300">Join our intelligence workspace.</p>

        <div className="mt-6 space-y-4">
          {/* Name Input */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="John Doe"
              maxLength={80}
              className="w-full rounded-lg border border-slate-400/40 bg-slate-900/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-1 focus:ring-cyan-400/30 transition"
            />
            {name && !isValidName(name) && (
              <p className="mt-1 text-xs text-amber-400">Name must be at least 3 characters.</p>
            )}
          </div>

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
            {email && !isValidEmail(email) && (
              <p className="mt-1 text-xs text-amber-400">Please enter a valid email address.</p>
            )}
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
            {password && getPasswordErrorMessage(password) && (
              <p className="mt-1 text-xs text-amber-400">{getPasswordErrorMessage(password)}</p>
            )}
            {passwordTruncatedMessage && (
              <p className="mt-1 text-xs text-blue-400">{passwordTruncatedMessage}</p>
            )}
          </div>

          {/* Confirm Password Input */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Confirm Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => handleConfirmPasswordChange(e.target.value)}
              placeholder="Confirm password"
              className="w-full rounded-lg border border-slate-400/40 bg-slate-900/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-1 focus:ring-cyan-400/30 transition"
            />
            {confirmPassword && password !== confirmPassword && (
              <p className="mt-1 text-xs text-amber-400">Passwords do not match.</p>
            )}
          </div>

          {/* Error Message */}
          {error && <p className="text-sm text-rose-400 bg-rose-900/20 rounded-lg p-3 border border-rose-900/40">{error}</p>}

          {/* Register Button */}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!formValid}
            className="w-full mt-6 rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {loading ? "Creating account..." : "Create Account"}
          </button>

          {/* Login Link */}
          <p className="text-center text-sm text-slate-400">
            Already have an account?{" "}
            <Link href="/login" className="text-cyan-300 hover:text-cyan-200 underline font-medium">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
