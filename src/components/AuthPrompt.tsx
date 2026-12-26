import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../lib/api';
import { CITIES, DIETS } from '../lib/media';
import type { UserProfile } from '../types';

interface AuthPromptProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  defaultCity?: string;
  onClose: () => void;
  onSuccess: (user: UserProfile, token: string) => void;
}

export function AuthPrompt({
  open,
  initialMode = 'login',
  defaultCity = 'Bengaluru',
  onClose,
  onSuccess,
}: AuthPromptProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState(defaultCity);
  // No default dietary preference — empty string means "Not selected"
  const [diet, setDiet] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setCity(defaultCity);
      setError(null);
    }
  }, [open, initialMode, defaultCity]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({
              email,
              password,
              name,
              city,
              diet: diet ? diet : null,
            });
      onSuccess(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGuest() {
    setError(null);
    setLoading(true);
    try {
      const res = await api.guestSession({ city });
      onSuccess(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start guest session.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D1B]/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'login' ? 'Sign in to Twiggy Genie' : 'Create a Twiggy Genie account'}
        className="w-full max-w-md rounded-3xl border border-[#EFE3DA] bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1F1D1B]">
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </h2>
            <p className="mt-1 text-sm text-[#5C534E]">
              Your dietary preferences, saved addresses, cart, and orders stay isolated to your session.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-xl p-1.5 text-[#5C534E] transition-colors hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex rounded-xl border border-[#EFE3DA] bg-[#F9F2EC] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 rounded-lg py-1.5 text-sm font-semibold transition-colors whitespace-nowrap ${
              mode === 'login' ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`flex-1 rounded-lg py-1.5 text-sm font-semibold transition-colors whitespace-nowrap ${
              mode === 'signup' ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-[#5C534E]">Full name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="Aarav Mehta"
                className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">Email address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              placeholder="At least 6 characters"
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
            />
          </div>

          {mode === 'signup' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5C534E]">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5C534E]">Diet (optional)</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                >
                  <option value="">Not selected</option>
                  {DIETS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] px-3 py-2 text-sm font-medium text-[#B42318]" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#F04E5C] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="mt-4 border-t border-[#EFE3DA] pt-4">
          <button
            type="button"
            disabled={loading}
            onClick={handleGuest}
            className="w-full rounded-xl border border-[#DFCDC0] bg-white px-4 py-2 text-sm font-semibold text-[#1F1D1B] transition-colors hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
          >
            Continue as guest session
          </button>
          <p className="mt-2 text-center text-xs text-[#7A6F69]">
            No default dietary restriction or budget is applied until you choose one.
          </p>
        </div>
      </div>
    </div>
  );
}
