"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/Button";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginFlow />
    </Suspense>
  );
}

function LoginFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function requestCode(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/request-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => null);
    setLoading(false);
    if (res.ok) {
      setStep("code");
    } else {
      setError(data?.error ?? "Couldn't send a code. Try again.");
    }
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
    const data = await res.json().catch(() => null);
    setLoading(false);
    if (res.ok) {
      router.push(params.get("next") || "/lessons");
    } else {
      setError(data?.error ?? "That code didn't work.");
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={step === "email" ? requestCode : verifyCode}>
        <div className="sidebar-brand-mark" aria-hidden="true" style={{ margin: "0 auto var(--space-3)" }}>
          A
        </div>
        <div className="text-brand" style={{ textAlign: "center", marginBottom: "var(--space-6)" }}>
          Anchor
        </div>

        {step === "email" ? (
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoFocus
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        ) : (
          <>
            <p className="text-description" style={{ marginBottom: "var(--space-4)" }}>
              We sent a 6-digit code to <strong>{email}</strong>.
            </p>
            <div className="field">
              <label htmlFor="code">Code</label>
              <input
                id="code"
                type="text"
                inputMode="numeric"
                autoFocus
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </>
        )}

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          block
          disabled={loading || (step === "email" ? !email : code.length !== 6)}
        >
          {loading ? "Working…" : step === "email" ? "Send code" : "Verify"}
        </Button>

        {step === "code" && (
          <button
            type="button"
            className="page-back"
            style={{ margin: "var(--space-4) auto 0", justifyContent: "center" }}
            onClick={() => {
              setStep("email");
              setCode("");
              setError(null);
            }}
          >
            Use a different email
          </button>
        )}
      </form>
    </div>
  );
}
