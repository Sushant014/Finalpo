import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Factory,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  ShieldCheck,
  Truck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { validatePasswordStrength } from '../../utils/authErrors';
import { LoginPortal } from '../../utils/routing';
import { ErrorBanner } from '../common/UiPrimitives';

type AuthMode = 'signin' | 'activate' | 'forgot';

interface PortalMeta {
  id: LoginPortal;
  tabLabel: string;
  title: string;
  subtitle: string;
  rolePolicy: string;
  activationHint: string;
  Icon: React.ComponentType<{ className?: string }>;
  accentBadge: string;
}

const PORTAL_META: Record<LoginPortal, PortalMeta> = {
  buyer: {
    id: 'buyer',
    tabLabel: 'Buyer',
    title: 'Buyer Procurement Sign-In',
    subtitle: 'Create & issue purchase orders, monitor deliveries, record GRNs, and verify vendor invoices.',
    rolePolicy: 'Restricted to authorized corporate buyers activated by a Super Administrator.',
    activationHint:
      'Enter the corporate email address invited by your Super Administrator to set your password and verify your email.',
    Icon: Factory,
    accentBadge: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  vendor: {
    id: 'vendor',
    tabLabel: 'Vendor',
    title: 'Vendor Collaboration Sign-In',
    subtitle: 'Confirm assigned purchase orders, submit dispatch tracking, upload invoices, and request amendments.',
    rolePolicy: 'Strict tenant isolation: vendor users can only view and manage records assigned to their own vendor company.',
    activationHint:
      'Enter the vendor contact email invited by the buying organization to activate your company portal login.',
    Icon: Truck,
    accentBadge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  admin: {
    id: 'admin',
    tabLabel: 'Admin',
    title: 'Super Admin Governance Sign-In',
    subtitle: 'Invite & activate buyer/vendor users, configure companies & plants, inspect audit logs, and manage settings.',
    rolePolicy: 'Restricted strictly to Super Administrator accounts with full security and audit oversight.',
    activationHint:
      'Only pre-invited Super Administrator emails or the authorized bootstrap administrator account can activate admin access.',
    Icon: Shield,
    accentBadge: 'bg-slate-100 text-slate-800 border-slate-300',
  },
};

export function AuthScreen({
  initialPortal = 'buyer',
  initialForgotPassword = false,
  onPortalChange,
  unauthorizedNotice,
}: {
  initialPortal?: LoginPortal;
  initialForgotPassword?: boolean;
  onPortalChange?: (portal: LoginPortal) => void;
  unauthorizedNotice?: string | null;
}) {
  const {
    firebaseUser,
    userProfile,
    authError,
    authBusy,
    verificationRequired,
    verificationNotice,
    clearAuthError,
    signInWithEmail,
    activateInvitedAccount,
    sendPasswordReset,
    resendVerificationEmail,
    refreshVerificationStatus,
    signOut,
  } = useAuth();

  const [portal, setPortal] = useState<LoginPortal>(initialPortal);
  const [mode, setMode] = useState<AuthMode>(initialForgotPassword ? 'forgot' : 'signin');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  useEffect(() => {
    setPortal(initialPortal);
  }, [initialPortal]);

  useEffect(() => {
    if (initialForgotPassword) {
      setMode('forgot');
    }
  }, [initialForgotPassword]);

  const switchPortal = (nextPortal: LoginPortal) => {
    setPortal(nextPortal);
    setLocalError(null);
    setResetSentTo(null);
    clearAuthError();
    if (mode === 'forgot') {
      setMode('signin');
    }
    onPortalChange?.(nextPortal);
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setResetSentTo(null);
    clearAuthError();
  };

  if (firebaseUser && verificationRequired) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-7">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
            <div className="w-10 h-10 rounded-md bg-blue-50 text-blue-700 flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Email Verification Required</h1>
              <p className="text-xs text-slate-500">Verify your inbox before accessing workspace records</p>
            </div>
          </div>

          <div className="mt-5 space-y-3 text-sm text-slate-700">
            <p>
              Signed in as <span className="font-medium text-slate-900">{firebaseUser.email}</span>.
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              For enterprise security, Cloud Firestore rules require a verified email address before claiming invitations or viewing purchase orders. Open the verification email in your inbox and click the confirmation link, then click <strong>Check Verification Status</strong> below.
            </p>

            {verificationNotice && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md px-3.5 py-2.5 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{verificationNotice}</span>
              </div>
            )}

            {authError && <ErrorBanner message={authError} onDismiss={clearAuthError} />}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={authBusy}
              onClick={resendVerificationEmail}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" />
              Resend Verification Email
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={authBusy}
                onClick={signOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={refreshVerificationStatus}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${authBusy ? 'animate-spin' : ''}`} />
                {authBusy ? 'Checking...' : 'Check Verification Status'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (firebaseUser && userProfile && (userProfile.role === 'pending' || userProfile.status !== 'active')) {
    const isDeactivated = userProfile.status === 'inactive';
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-7">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
            <div
              className={`w-10 h-10 rounded-md flex items-center justify-center ${
                isDeactivated ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              {isDeactivated ? <Lock className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                {isDeactivated ? 'Account Deactivated' : 'Account Pending Admin Activation'}
              </h1>
              <p className="text-xs text-slate-500">Enterprise Role & Company Assignment Required</p>
            </div>
          </div>

          <div className="mt-5 space-y-3 text-sm text-slate-700">
            <p>
              Signed in as <span className="font-medium text-slate-900">{userProfile.email}</span>.
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isDeactivated
                ? 'Your account has been deactivated by a Super Administrator. Contact your procurement governance team to restore portal access.'
                : 'Your account is currently awaiting Super Administrator activation and company/vendor assignment. Users cannot self-assign roles or switch portals.'}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-xs text-slate-600 space-y-1">
              <div>
                User ID: <span className="font-mono-tabular text-slate-800">{userProfile.uid}</span>
              </div>
              <div>
                Assigned Role: <span className="font-medium text-slate-800">{userProfile.role}</span> · Status:{' '}
                <span className="font-medium text-slate-800">{userProfile.status}</span>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeMeta = PORTAL_META[portal];
  const PortalIcon = activeMeta.Icon;

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!email.trim() || !password) {
      setLocalError('Please enter both your email address and password.');
      return;
    }

    try {
      await signInWithEmail(portal, email, password);
    } catch {
      // Error surfaced via authError
    }
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!displayName.trim() || !email.trim()) {
      setLocalError('Full name and invited email address are required.');
      return;
    }
    const pwdIssue = validatePasswordStrength(password);
    if (pwdIssue) {
      setLocalError(pwdIssue);
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    try {
      await activateInvitedAccount(portal, email, password, displayName);
    } catch {
      // Error surfaced via authError
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSentTo(null);
    clearAuthError();

    const targetEmail = email.trim().toLowerCase();
    if (!targetEmail) {
      setLocalError('Enter your registered email address to send a password reset link.');
      return;
    }

    try {
      await sendPasswordReset(targetEmail);
      setResetSentTo(targetEmail);
    } catch {
      // Error surfaced via authError
    }
  };

  const activeError = localError || authError;

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
        {/* Left Enterprise Context Panel */}
        <div className="lg:col-span-5 bg-[#0f172a] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-300 tracking-wide">
              <Building2 className="w-4 h-4" />
              <span>Enterprise Procurement Platform</span>
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-white">
              PO Management System
            </h1>
            <p className="mt-3 text-xs text-slate-300 leading-relaxed">
              Centralized purchasing operations connecting corporate buyers, manufacturing plants, and suppliers with real-time fulfillment and invoice verification.
            </p>

            <div className="mt-6 space-y-3">
              {(['buyer', 'vendor', 'admin'] as LoginPortal[]).map((key) => {
                const item = PORTAL_META[key];
                const ItemIcon = item.Icon;
                const selected = key === portal;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => switchPortal(key)}
                    className={`w-full text-left p-3 rounded-md border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-800/90 border-blue-500/70 text-white'
                        : 'bg-slate-900/40 border-slate-800 text-slate-300 hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <ItemIcon className={`w-4 h-4 ${selected ? 'text-blue-400' : 'text-slate-400'}`} />
                      <span>{item.tabLabel} Portal</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">{item.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800 text-[11px] text-slate-400 space-y-1.5">
            <div className="flex items-center gap-1.5 text-slate-200 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
              <span>Role-Enforced Security Controls</span>
            </div>
            <p>
              Roles and company/vendor scopes are strictly assigned by a Super Administrator and validated on every database request.
            </p>
          </div>
        </div>

        {/* Right Dedicated Portal Authentication Form */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          {/* Portal Switcher Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md w-full">
            {(['buyer', 'vendor', 'admin'] as LoginPortal[]).map((key) => {
              const item = PORTAL_META[key];
              const ItemIcon = item.Icon;
              const active = portal === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => switchPortal(key)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ItemIcon className="w-3.5 h-3.5" />
                  <span>{item.tabLabel} Login</span>
                </button>
              );
            })}
          </div>

          <div className="mt-6">
            <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border rounded ${activeMeta.accentBadge}`}>
              <PortalIcon className="w-3.5 h-3.5" />
              <span>{activeMeta.tabLabel} Portal Authentication</span>
            </div>
            <h2 className="mt-2.5 text-xl font-semibold text-slate-900">
              {mode === 'forgot'
                ? 'Reset Portal Password'
                : mode === 'activate'
                ? `Activate ${activeMeta.tabLabel} Account`
                : activeMeta.title}
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              {mode === 'forgot'
                ? 'Enter your registered email address and Firebase Authentication will send a password reset link.'
                : mode === 'activate'
                ? activeMeta.activationHint
                : activeMeta.rolePolicy}
            </p>
          </div>

          {unauthorizedNotice && !activeError && (
            <div className="mt-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-md px-3.5 py-2.5 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{unauthorizedNotice}</span>
            </div>
          )}

          {activeError && (
            <div className="mt-4">
              <ErrorBanner
                message={activeError}
                onDismiss={() => {
                  setLocalError(null);
                  clearAuthError();
                }}
              />
            </div>
          )}

          {resetSentTo && mode === 'forgot' && (
            <div className="mt-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md px-3.5 py-3 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Password reset email sent</div>
                <p className="mt-0.5">
                  Check <span className="font-medium">{resetSentTo}</span> (including spam/junk folders) for instructions to reset your password.
                </p>
              </div>
            </div>
          )}

          {mode === 'signin' && (
            <form onSubmit={handleSignInSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Work Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-3 pr-10 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {authBusy ? 'Authenticating...' : `Sign In to ${activeMeta.tabLabel} Portal`}
              </button>

              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                <span>Received an administrator invitation?</span>
                <button
                  type="button"
                  onClick={() => switchMode('activate')}
                  className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Activate Invited Account
                </button>
              </div>
            </form>
          )}

          {mode === 'activate' && (
            <form onSubmit={handleActivateSubmit} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="activate-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="activate-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  required
                />
              </div>

              <div>
                <label htmlFor="activate-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Invited Email Address
                </label>
                <input
                  id="activate-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="invited.user@company.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="activate-password" className="block text-xs font-medium text-slate-700 mb-1">
                    Create Password
                  </label>
                  <input
                    id="activate-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, letters & numbers"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="activate-confirm" className="block text-xs font-medium text-slate-700 mb-1">
                    Confirm Password
                  </label>
                  <input
                    id="activate-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(e) => setShowPassword(e.target.checked)}
                  />
                  <span>Show passwords</span>
                </label>
                <span>Role & company assigned by Admin invite</span>
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                {authBusy ? 'Creating Account...' : 'Create Account & Send Verification'}
              </button>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to {activeMeta.tabLabel} Sign In
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Registered Email Address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                {authBusy ? 'Sending Link...' : 'Send Password Reset Link'}
              </button>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to {activeMeta.tabLabel} Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
