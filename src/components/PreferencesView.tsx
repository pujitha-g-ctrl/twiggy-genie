import { FormEvent, useEffect, useState } from 'react';
import { Check, Copy, LogOut, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { ALLERGENS, CITIES, DIETS, userDietLabel } from '../lib/media';
import type { EvalIntent, EvalReport, SavedAddress, UserProfile } from '../types';

interface PreferencesViewProps {
  user: UserProfile | null;
  token: string | null;
  onUserChange: (user: UserProfile) => void;
  onLogout: () => Promise<void>;
  onRequireAuth: () => void;
}

const MCP_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

export function PreferencesView({
  user,
  token,
  onUserChange,
  onLogout,
  onRequireAuth,
}: PreferencesViewProps) {
  const [name, setName] = useState(user?.name ?? '');
  const [city, setCity] = useState(user?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user?.address ?? '');
  const [officeAddress, setOfficeAddress] = useState(user?.office_address ?? '');
  const [diet, setDiet] = useState<string>(user?.diet ?? '');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [avoidIngredients, setAvoidIngredients] = useState<string[]>(user?.avoid_ingredients ?? []);
  const [avoidInput, setAvoidInput] = useState('');
  const [budget, setBudget] = useState<string>(user?.budget != null ? String(user.budget) : '');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>(user?.saved_addresses ?? []);
  const [newAddrLabel, setNewAddrLabel] = useState('Home');
  const [newAddrText, setNewAddrText] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [intents, setIntents] = useState<EvalIntent[]>([]);
  const [report, setReport] = useState<EvalReport | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setCity(user.city);
      setAddress(user.address);
      setOfficeAddress(user.office_address ?? '');
      setDiet(user.diet ?? '');
      setAllergens(user.allergens ?? []);
      setAvoidIngredients(user.avoid_ingredients ?? []);
      setBudget(user.budget != null ? String(user.budget) : '');
      setSavedAddresses(user.saved_addresses ?? []);
    }
  }, [user]);

  useEffect(() => {
    api
      .getIntents()
      .then((res) => {
        setIntents(res.intents);
        setReport(res.latest_report);
      })
      .catch(() => {});
  }, []);

  function toggleAllergen(id: string) {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  }

  function addAvoidIngredient() {
    const val = avoidInput.trim().toLowerCase();
    if (!val) return;
    if (!avoidIngredients.includes(val)) {
      setAvoidIngredients((prev) => [...prev, val]);
    }
    setAvoidInput('');
  }

  function removeAvoidIngredient(val: string) {
    setAvoidIngredients((prev) => prev.filter((x) => x !== val));
  }

  function addSavedAddress() {
    if (!newAddrText.trim()) return;
    setSavedAddresses((prev) => [
      ...prev,
      {
        id: `addr_${Date.now()}`,
        label: newAddrLabel.trim() || 'Saved',
        address: newAddrText.trim(),
        city,
      },
    ]);
    if (newAddrLabel.toLowerCase() === 'office' && !officeAddress.trim()) {
      setOfficeAddress(newAddrText.trim());
    }
    setNewAddrText('');
  }

  function removeSavedAddress(id: string) {
    setSavedAddresses((prev) => prev.filter((a) => a.id !== id));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!token) return onRequireAuth();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    const trimmedBudget = budget.trim();
    const parsedBudget = trimmedBudget ? Number(trimmedBudget) : null;
    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 50)) {
      setError('Budget must be blank (no limit) or at least ₹50.');
      setSaving(false);
      return;
    }

    try {
      const res = await api.updateProfile(token, {
        name,
        city,
        address,
        office_address: officeAddress.trim() || null,
        saved_addresses: savedAddresses,
        diet: diet ? diet : null,
        allergens,
        avoid_ingredients: avoidIngredients,
        budget: parsedBudget,
      });
      onUserChange(res.user);
      setSavedMsg('Preferences saved. Storefront, Genie, Commerce API, and MCP server updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  }

  function copy(key: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  const mcpUrl = typeof window !== 'undefined' ? `${window.location.origin}/mcp` : '/mcp';

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-5 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE3DA] pb-6">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1F1D1B]">
            Profile &amp; preferences
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Nothing is assumed by default. Any restriction or budget you explicitly choose here is strictly enforced across the storefront, Genie, and MCP server.
          </p>
        </div>

        {user ? (
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EFE3DA] bg-white px-4 py-2 text-xs font-semibold text-[#5C534E] transition-colors hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-xl bg-[#F04E5C] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A]"
          >
            Sign in / Sign up
          </button>
        )}
      </div>

      {/* Preferences Form */}
      <form onSubmit={handleSave} className="space-y-6 rounded-3xl border border-[#EFE3DA] bg-white p-6 shadow-xs">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">Display name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!user}
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:bg-[#F9F2EC]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">Default city</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={!user}
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:bg-[#F9F2EC]"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">Primary delivery address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              disabled={!user}
              placeholder="Optional — enter your home or primary address"
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:bg-[#F9F2EC]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5C534E]">Office delivery address (optional)</label>
            <input
              type="text"
              value={officeAddress}
              onChange={(e) => setOfficeAddress(e.target.value)}
              disabled={!user}
              placeholder="Used when you ask Genie to deliver to the office"
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:bg-[#F9F2EC]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-[#5C534E]">Food budget limit (₹, optional)</label>
              {budget && (
                <button
                  type="button"
                  onClick={() => setBudget('')}
                  className="text-[11px] font-medium text-[#7A6F69] hover:text-[#DC3C4A]"
                >
                  Clear limit
                </button>
              )}
            </div>
            <input
              type="number"
              min={50}
              max={50000}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              disabled={!user}
              placeholder="No budget limit set"
              className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm tabular-nums text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:bg-[#F9F2EC]"
            />
          </div>
        </div>

        {/* Dietary Preference */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label className="block text-xs font-semibold text-[#5C534E]">Dietary preference (optional)</label>
            {user && (
              <span className="text-xs text-[#5C534E]">
                Active:{' '}
                <strong className="font-semibold text-[#1F1D1B]">{userDietLabel(user.diet)}</strong>
                {user.diet ? ' (enforced server-side)' : ' (showing all cuisines and dishes)'}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!user}
              onClick={() => setDiet('')}
              className={`rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                diet === ''
                  ? 'border-[#1F1D1B] bg-[#1F1D1B] text-white'
                  : 'border-[#EFE3DA] bg-white text-[#5C534E] hover:border-[#DFCDC0] hover:text-[#1F1D1B]'
              } disabled:opacity-50`}
            >
              Not selected (show all)
            </button>
            {DIETS.map((d) => (
              <button
                key={d.id}
                type="button"
                disabled={!user}
                onClick={() => setDiet(d.id)}
                className={`rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  diet === d.id
                    ? 'border-[#15803D] bg-[#15803D] text-white'
                    : 'border-[#EFE3DA] bg-white text-[#5C534E] hover:border-[#15803D] hover:text-[#15803D]'
                } disabled:opacity-50`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Allergens */}
        <div>
          <label className="block text-xs font-semibold text-[#5C534E]">
            Allergens to strictly exclude (optional — backend blocks conflicting dishes)
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {ALLERGENS.map((a) => {
              const active = allergens.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={!user}
                  onClick={() => toggleAllergen(a.id)}
                  className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#F04E5C] bg-[#F04E5C] text-white'
                      : 'border-[#EFE3DA] bg-white text-[#5C534E] hover:border-[#F04E5C] hover:text-[#DC3C4A]'
                  } disabled:opacity-50`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Ingredients to avoid */}
        <div>
          <label className="block text-xs font-semibold text-[#5C534E]">
            Ingredients to avoid (optional — e.g. mushroom, onion, garlic, coriander)
          </label>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={avoidInput}
              disabled={!user}
              onChange={(e) => setAvoidInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addAvoidIngredient();
                }
              }}
              placeholder="Type an ingredient and press Add"
              className="flex-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:bg-[#F9F2EC]"
            />
            <button
              type="button"
              disabled={!user || !avoidInput.trim()}
              onClick={addAvoidIngredient}
              className="rounded-xl border border-[#DFCDC0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1F1D1B] hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A] disabled:opacity-40"
            >
              Add
            </button>
          </div>
          {avoidIngredients.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {avoidIngredients.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#EFE3DA] bg-[#FFF2E6] px-2.5 py-1 text-xs font-medium text-[#1F1D1B]"
                >
                  {item}
                  <button
                    type="button"
                    onClick={() => removeAvoidIngredient(item)}
                    aria-label={`Remove ${item}`}
                    className="text-[#7A6F69] hover:text-[#B42318]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Saved Addresses */}
        <div className="border-t border-[#EFE3DA] pt-5">
          <p className="text-xs font-semibold text-[#5C534E]">Saved addresses</p>
          {savedAddresses.length > 0 && (
            <div className="mt-2 space-y-2">
              {savedAddresses.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-xs"
                >
                  <span className="truncate text-[#1F1D1B]">
                    <strong>{s.label}</strong> ({s.city}) — {s.address}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeSavedAddress(s.id)}
                    aria-label={`Delete ${s.label} address`}
                    className="text-[#7A6F69] hover:text-[#B42318]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <select
              value={newAddrLabel}
              disabled={!user}
              onChange={(e) => setNewAddrLabel(e.target.value)}
              className="rounded-xl border border-[#EFE3DA] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="Home">Home</option>
              <option value="Office">Office</option>
              <option value="Other">Other</option>
            </select>
            <input
              type="text"
              value={newAddrText}
              disabled={!user}
              onChange={(e) => setNewAddrText(e.target.value)}
              placeholder={`Add address in ${city}...`}
              className="min-w-[180px] flex-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-1.5 text-xs focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:bg-[#F9F2EC]"
            />
            <button
              type="button"
              disabled={!user || !newAddrText.trim()}
              onClick={addSavedAddress}
              className="inline-flex items-center gap-1 rounded-xl border border-[#DFCDC0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F1D1B] hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Add address
            </button>
          </div>
        </div>

        {savedMsg && (
          <p className="rounded-xl border border-[#BCE2CB] bg-[#ECF9F2] px-3.5 py-2 text-xs font-medium text-[#15803D]">
            {savedMsg}
          </p>
        )}
        {error && (
          <p className="rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#B42318]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE3DA] pt-4">
          <span className="text-xs text-[#7A6F69]">
            {user ? `Signed in as ${user.email ?? 'Guest session'} · ${user.id}` : 'Not signed in'}
          </span>
          <button
            type="submit"
            disabled={!user || saving}
            className="rounded-xl bg-[#F04E5C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-45"
          >
            {saving ? 'Saving...' : 'Save preferences'}
          </button>
        </div>
      </form>

      {/* Remote MCP Server Connection */}
      <section className="rounded-3xl border border-[#EFE3DA] bg-white p-6 shadow-xs">
        <h2 className="font-display text-2xl font-semibold text-[#1F1D1B]">Remote MCP Server</h2>
        <p className="mt-1 text-sm text-[#5C534E]">
          Streamable HTTP transport powered by the official MCP SDK, isolated per bearer token.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <p className="text-xs font-semibold text-[#5C534E]">Endpoint URL</p>
            <div className="mt-1 flex items-center justify-between rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2">
              <code className="truncate font-mono text-xs text-[#1F1D1B]">{mcpUrl}</code>
              <button
                type="button"
                onClick={() => copy('mcp', mcpUrl)}
                className="ml-2 text-[#5C534E] hover:text-[#F04E5C]"
                aria-label="Copy MCP endpoint URL"
              >
                {copiedKey === 'mcp' ? <Check className="h-4 w-4 text-[#15803D]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#5C534E]">Session bearer token</p>
            <div className="mt-1 flex items-center justify-between rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2">
              <code className="truncate font-mono text-xs text-[#1F1D1B]">
                {token ? `${token.slice(0, 18)}…` : 'Sign in to issue a token'}
              </code>
              {token && (
                <button
                  type="button"
                  onClick={() => copy('token', token)}
                  className="ml-2 text-[#5C534E] hover:text-[#F04E5C]"
                  aria-label="Copy bearer token"
                >
                  {copiedKey === 'token' ? <Check className="h-4 w-4 text-[#15803D]" /> : <Copy className="h-4 w-4" />}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5">
          <p className="text-xs font-semibold text-[#5C534E]">Exposed MCP tools (8)</p>
          <p className="mt-1.5 font-mono text-xs leading-relaxed text-[#1F1D1B]">
            {MCP_TOOLS.join(' · ')}
          </p>
        </div>

        <p className="mt-4 text-xs text-[#7A6F69]">
          Automated evaluation token endpoint: <code className="font-mono text-[#1F1D1B]">POST /api/eval/token</code>
        </p>
      </section>

      {/* Evaluation Suite & Dataset Verification */}
      <section className="rounded-3xl border border-[#EFE3DA] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1F1D1B]">Official evaluation intents</h2>
            <p className="mt-1 text-sm text-[#5C534E]">
              {intents.length} official sample intents loaded from <span className="font-mono text-xs">twiggy_genie_v1</span>.
            </p>
          </div>
          {report && (
            <div className="rounded-xl border border-[#BCE2CB] bg-[#ECF9F2] px-3 py-2 text-right text-xs text-[#15803D]">
              <p className="font-bold tabular-nums">
                {report.passed}/{report.total_intents} passed ({report.success_rate}%)
              </p>
              <p className="tabular-nums text-[#1E4F33]">
                {report.constraint_violations} violations · avg {report.avg_tool_calls} tools · {report.avg_latency_ms}ms
              </p>
            </div>
          )}
        </div>

        <div className="thin-scroll mt-4 max-h-64 divide-y divide-[#EFE3DA] overflow-y-auto border-t border-[#EFE3DA]">
          {intents.slice(0, 12).map((it) => (
            <div key={it.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-xs">
              <p className="text-[#1F1D1B]">
                <span className="font-mono text-[#7A6F69]">#{it.id}</span> {it.text}
              </p>
              <p className="text-[#7A6F69]">
                {it.profile.city} · {it.profile.diet}
                {it.profile.allergens.length > 0 ? ` · no ${it.profile.allergens.join('/')}` : ''}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
