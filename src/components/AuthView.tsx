import React, { useState } from 'react';
import {
  Phone,
  Lock,
  Eye,
  EyeOff,
  Database,
  Languages,
  Loader2,
  AlertCircle,
  ArrowRight,
  Copy,
  Check,
  DatabaseZap,
} from 'lucide-react';
import { Language, SupabaseConfig } from '../types';
import { HISABNEXA_LOGIN_FIX_SQL, LoginDiagnostics } from '../services/supabaseService';

interface AuthViewProps {
  lang: Language;
  onToggleLang: () => void;
  supabaseConfig: SupabaseConfig;
  onLogin: (
    phone: string,
    password: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    needsLoginFixSql?: boolean;
    diagnostics?: LoginDiagnostics;
  }>;
  onDemoAccess: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  lang,
  onToggleLang,
  supabaseConfig,
  onLogin,
  onDemoAccess,
}) => {
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showFixSql, setShowFixSql] = useState(false);
  const [copiedFixSql, setCopiedFixSql] = useState(false);
  const [diagnostics, setDiagnostics] = useState<LoginDiagnostics | null>(null);

  const isSupabaseConnected = supabaseConfig.enabled;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setDiagnostics(null);
    if (!loginPhone.trim() || !loginPassword) {
      setErrorMsg(
        lang === 'bn'
          ? 'ফোন নাম্বার বা আইডি এবং পাসওয়ার্ড দিন।'
          : 'Please enter phone number or ID and password.'
      );
      return;
    }
    setLoading(true);
    const res = await onLogin(loginPhone.trim(), loginPassword);
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error || (lang === 'bn' ? 'লগইন ব্যর্থ হয়েছে।' : 'Login failed.'));
      if (res.diagnostics) setDiagnostics(res.diagnostics);
      if (res.needsLoginFixSql) setShowFixSql(true);
    }
  };

  const handleCopyFixSql = async () => {
    await navigator.clipboard.writeText(HISABNEXA_LOGIN_FIX_SQL);
    setCopiedFixSql(true);
    setTimeout(() => setCopiedFixSql(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F7] flex flex-col">
      {/* Top Bar */}
      <header className="h-16 bg-[#8C0D18] text-white px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-white text-[#8C0D18] font-extrabold text-lg flex items-center justify-center">
            <Phone className="w-4 h-4" />
          </div>
          <span className="font-bold text-base sm:text-lg tracking-tight">
            {lang === 'bn' ? 'অ্যাকাউন্ট লগইন' : 'Account Login'}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleLang}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#1F1214] hover:bg-[#FAF0F0] text-xs font-bold cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5 text-[#8C0D18]" />
            <span>{lang === 'bn' ? 'EN' : 'বাং'}</span>
          </button>

          {isSupabaseConnected && (
            <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-600 text-white">
              <Database className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'লাইভ কানেক্টেড' : 'Live Connected'}</span>
            </div>
          )}
        </div>
      </header>

      {/* Centered Single-Column Phone & Password Login */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md bg-white border border-[#EFE3E4] rounded-3xl overflow-hidden shadow-lg">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-[#52050B] via-[#7A0A14] to-[#99101C] text-white px-6 sm:px-8 py-6">
            <h1 className="text-xl font-extrabold">
              {lang === 'bn' ? 'ফোন নাম্বার ও পাসওয়ার্ড লগইন' : 'Phone & Password Login'}
            </h1>
            <p className="text-xs sm:text-sm text-white/80 mt-1">
              {lang === 'bn'
                ? 'আপনার অ্যাকাউন্টের ফোন নাম্বার/আইডি ও পাসওয়ার্ড দিন — আপনার সব তথ্য অটোমেটিক লোড হবে'
                : 'Sign in with your account phone/ID and password to load all your data automatically'}
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            {!isSupabaseConnected && (
              <div className="p-3.5 rounded-2xl bg-[#FDF0F1] border border-[#EED3D5] text-xs font-medium text-[#6B151D]">
                {lang === 'bn'
                  ? 'ব্যাকএন্ড এখনও Secrets-এ সেট করা হয়নি। AI Studio Secrets-এ SUPABASE_URL এবং SUPABASE_ANON_KEY যোগ করে রিলোড করুন।'
                  : 'Backend is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Secrets to enable live login.'}
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm space-y-2.5">
                <div className="font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{errorMsg}</span>
                </div>

                {diagnostics && (diagnostics.rpcError || typeof diagnostics.rpcRowCount === 'number') && (
                  <div className="text-[11px] text-red-700/90 bg-white/70 border border-red-100 rounded-xl px-2.5 py-1.5 font-mono-num">
                    {diagnostics.rpcError
                      ? `Lookup status: ${diagnostics.rpcError}`
                      : `Lookup active • Matched rows: ${diagnostics.rpcRowCount}`}
                  </div>
                )}

                {isSupabaseConnected && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowFixSql(!showFixSql)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#8C0D18] text-white text-xs font-bold cursor-pointer"
                    >
                      <DatabaseZap className="w-3.5 h-3.5" />
                      <span>
                        {showFixSql
                          ? lang === 'bn'
                            ? 'সেটআপ SQL লুকান'
                            : 'Hide Setup SQL'
                          : lang === 'bn'
                          ? 'ফোন লগইন সেটআপ (SQL)'
                          : 'Phone Login Setup (SQL)'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {showFixSql && isSupabaseConnected && (
              <div className="p-3.5 rounded-2xl bg-[#FCF8F8] border border-[#E7D7D8] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#1F1214]">
                    {lang === 'bn'
                      ? 'Supabase SQL Editor-এ একবার পেস্ট করে Run করুন:'
                      : 'Paste & Run once in Supabase SQL Editor:'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyFixSql}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#8C0D18] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    {copiedFixSql ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedFixSql ? 'Copied!' : 'Copy SQL'}</span>
                  </button>
                </div>
                <pre className="p-2.5 rounded-xl bg-[#1F1214] text-emerald-300 text-[10px] overflow-x-auto max-h-36 font-mono-num">
                  {HISABNEXA_LOGIN_FIX_SQL}
                </pre>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#4B393B] mb-1.5">
                  {lang === 'bn' ? 'ফোন নাম্বার / আইডি *' : 'Phone Number / ID *'}
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#7D6669] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    value={loginPhone}
                    onChange={(e) => setLoginPhone(e.target.value)}
                    placeholder={lang === 'bn' ? '01XXXXXXXXX অথবা ইমেইল আইডি' : '01XXXXXXXXX or Email ID'}
                    className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B393B] mb-1.5">
                  {lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7D6669] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full pl-11 pr-11 py-3.5 rounded-2xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7D6669] p-1 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 px-6 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-70"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                <span>{lang === 'bn' ? 'লগইন করুন' : 'Login'}</span>
              </button>
            </form>

            <div className="pt-2 border-t border-[#F3E9EA] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#7D6669]">
                {lang === 'bn'
                  ? 'নতুন অ্যাকাউন্ট কেবল মোবাইল অ্যাপ থেকেই খোলা যাবে।'
                  : 'Accounts are created in the mobile app.'}
              </span>
              {isSupabaseConnected ? (
                <button
                  type="button"
                  onClick={() => setShowFixSql((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8C0D18] hover:underline cursor-pointer whitespace-nowrap"
                >
                  <DatabaseZap className="w-3.5 h-3.5" />
                  <span>
                    {showFixSql
                      ? lang === 'bn'
                        ? 'SQL লুকান'
                        : 'Hide SQL'
                      : lang === 'bn'
                      ? 'ফোন লগইন সেটআপ (SQL)'
                      : 'Phone Login Setup (SQL)'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onDemoAccess}
                  className="text-xs font-bold text-[#8C0D18] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {lang === 'bn' ? 'ডেমো দেখুন →' : 'Demo Preview →'}
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
