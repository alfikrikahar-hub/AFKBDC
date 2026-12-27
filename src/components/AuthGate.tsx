import React, { useState } from 'react';
import { ShieldCheck, KeyRound, LogOut, AlertCircle } from 'lucide-react';
import { GENERATED_ASSETS } from '../types/storage';
import { ImageWithFallback } from './ImageWithFallback';

interface AuthGateProps {
  mode: 'signed_out' | 'unauthorized';
  userEmail?: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  authError?: string | null;
}

export function AuthGate({ mode, userEmail, onSignIn, onSignOut, authError }: AuthGateProps) {
  const [busy, setBusy] = useState(false);

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#111315] grid lg:grid-cols-12 items-stretch">
      {/* Left Motorcycle Garage Hero */}
      <div className="relative hidden lg:flex lg:col-span-7 bg-[#0B0D0F] overflow-hidden">
        <ImageWithFallback
          src={GENERATED_ASSETS.loginHero}
          alt="AFK Brothers Garage & Coffee indoor motorcycle storage bays"
          className="w-full h-full object-cover opacity-80"
          fallbackLabel="AFK Brothers Garage & Coffee"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111315] via-[#111315]/45 to-[#111315]/20" />
        <div className="relative z-10 mt-auto p-12 max-w-2xl">
          <p className="font-mono text-xs tracking-widest text-[#E07A2B] mb-3">
            AFK Brothers Garage &amp; Coffee
          </p>
          <h2 className="font-display text-5xl font-bold tracking-tight leading-[1.02] text-[#F3F4F6] mb-5 [text-wrap:balance]">
            Built for Riders. Managed Like a Pit Garage.
          </h2>
          <p className="text-sm text-[#9CA3AF] leading-relaxed mb-6 max-w-lg">
            Indoor motorcycle vaulting, condition photo logs, bay allocations, DuitNow billing, and automated expiry alerts in Malaysian Ringgit.
          </p>
          <div className="pt-5 border-t border-[#2A3038]/80 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#D1D5DB] font-mono tabular-nums">
            <span>Monthly RM 150</span>
            <span aria-hidden="true" className="text-[#4B5563]">·</span>
            <span>Quarterly RM 550</span>
            <span aria-hidden="true" className="text-[#4B5563]">·</span>
            <span>Half-Yearly RM 800</span>
            <span aria-hidden="true" className="text-[#4B5563]">·</span>
            <span>Yearly RM 1,550</span>
            <span aria-hidden="true" className="text-[#4B5563]">·</span>
            <span className="text-[#E07A2B]">Staff 50% Off RM 75</span>
          </div>
        </div>
      </div>

      {/* Right Asphalt Sign-In Panel */}
      <div className="lg:col-span-5 flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-[#181B1F] border-l border-[#2A3038]">
        <div className="flex items-center justify-between gap-3">
          <span className="font-display text-2xl font-bold tracking-wide text-[#F3F4F6] truncate">
            AFK Brothers <span className="text-[#E07A2B]">Garage &amp; Coffee</span>
          </span>
          <span className="text-xs text-[#9CA3AF] font-mono shrink-0">RM</span>
        </div>

        <div className="my-12 max-w-sm w-full mx-auto">
          {mode === 'signed_out' ? (
            <>
              <div className="w-11 h-11 rounded-md bg-[#232830] border border-[#2A3038] flex items-center justify-center mb-6">
                <KeyRound className="w-5 h-5 text-[#E07A2B]" />
              </div>
              <h1 className="font-display text-3xl font-bold tracking-wide text-[#F3F4F6] mb-2">
                Garage Admin Sign In
              </h1>
              <p className="text-sm text-[#9CA3AF] leading-relaxed mb-8">
                Sign in with your authorized Google account to manage rider profiles, parked bikes, bay slots, and storage renewals.
              </p>

              {authError && (
                <div className="mb-5 p-3.5 rounded-md bg-[#2C1618] border border-[#7F1D1D] flex items-start gap-2.5 text-xs text-[#FCA5A5]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction(onSignIn)}
                className="w-full h-11 px-5 rounded-md bg-[#E07A2B] text-[#111315] text-sm font-semibold hover:bg-[#F08C3E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A2B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#181B1F] transition-colors disabled:opacity-60 flex items-center justify-center gap-3"
              >
                <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.6-5.5 3.6-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 2.9 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.8H12z"
                    />
                  </svg>
                </span>
                {busy ? 'Signing in...' : 'Continue with Google'}
              </button>

              <div className="mt-8 pt-6 border-t border-[#2A3038] flex items-start gap-2.5 text-xs text-[#9CA3AF]">
                <ShieldCheck className="w-4 h-4 text-[#E07A2B] shrink-0 mt-0.5" />
                <p>
                  Protected by role-based access control for rider PII, chassis numbers, and payment history.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="w-11 h-11 rounded-md bg-[#2C1618] border border-[#7F1D1D] flex items-center justify-center mb-6">
                <AlertCircle className="w-5 h-5 text-[#F87171]" />
              </div>
              <h1 className="font-display text-3xl font-bold tracking-wide text-[#F3F4F6] mb-2">
                Access Restricted
              </h1>
              <p className="text-sm text-[#9CA3AF] leading-relaxed mb-4">
                Your account <span className="font-mono text-[#F3F4F6]">{userEmail}</span> is signed in, but is not currently authorized as a garage administrator.
              </p>
              <p className="text-xs text-[#9CA3AF] leading-relaxed mb-8">
                Ask the owner to authorize your Google account UID in System Settings, or switch to an authorized account.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction(onSignOut)}
                className="w-full h-11 px-5 rounded-md border border-[#353C45] bg-[#111315] text-[#F3F4F6] text-sm font-medium hover:bg-[#232830] transition-colors flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                {busy ? 'Signing out...' : 'Sign Out & Switch Account'}
              </button>
            </>
          )}
        </div>

        <p className="text-xs text-[#6B7280]">
          AFK Brothers Garage &amp; Coffee · Motorcycle Storage Console
        </p>
      </div>
    </div>
  );
}
