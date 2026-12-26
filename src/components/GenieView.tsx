import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  MapPin,
  Mic,
  MicOff,
  Minus,
  Pencil,
  Plus,
  Send,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../lib/api';
import { dietShortLabel, priceBandLabel, spiceLabel, userDietLabel } from '../lib/media';
import type {
  CartDTO,
  ChatMessage,
  ChatSession,
  DeliveryLocation,
  DishDTO,
  MealCombo,
  OrderDTO,
  OrderPreviewDTO,
  RestaurantDTO,
  UserProfile,
} from '../types';
import { CartQuantityControl, getCartItemQuantity } from './CartQuantityControl';
import { CuisineVisual, DishThumbnail } from './CuisineVisual';
import { OrderPreviewEditor } from './OrderPreviewEditor';

interface GenieViewProps {
  user: UserProfile | null;
  token: string | null;
  location: DeliveryLocation;
  cart: CartDTO | null;
  initialPrompt?: string | null;
  onConsumeInitialPrompt: () => void;
  onUserChange: (user: UserProfile) => void;
  onCartChange: (cart: CartDTO) => void;
  onOrderPlaced: (order: OrderDTO) => void;
  onSelectDish: (dish: DishDTO) => void;
  onSelectRestaurant: (restaurantId: string) => void;
  onOpenCart: () => void;
  onOpenLocation: () => void;
  onRequireAuth: () => void;
}

const STARTER_PROMPTS = [
  'Order me 1 Paneer Biryani',
  'Order lunch for 5 people under ₹1,000',
  'Show me all Paneer Biryani options',
  'Compare Paneer Biryani prices',
  'Suggest some good biryani restaurants',
  'Track my latest order',
];

export function GenieView({
  user,
  token,
  location,
  cart,
  initialPrompt,
  onConsumeInitialPrompt,
  onUserChange,
  onCartChange,
  onOrderPlaced,
  onSelectDish,
  onSelectRestaurant,
  onOpenCart,
  onOpenLocation,
  onRequireAuth,
}: GenieViewProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [developerView, setDeveloperView] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [highValueAckMap, setHighValueAckMap] = useState<Record<string, boolean>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [editingPreviewMsgId, setEditingPreviewMsgId] = useState<string | null>(null);
  const [updatingPreviewMsgId, setUpdatingPreviewMsgId] = useState<string | null>(null);

  // Voice ordering state
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  // Meal Composer panel
  const [showComposer, setShowComposer] = useState(false);
  const [people, setPeople] = useState(4);
  const [composerBudget, setComposerBudget] = useState(1000);
  const [composerSpice, setComposerSpice] = useState('any');
  const [composerDiet, setComposerDiet] = useState<string>('');
  const [composerEta, setComposerEta] = useState(45);
  const [combo, setCombo] = useState<MealCombo | null>(null);
  const [composing, setComposing] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setComposerDiet(user?.diet ?? '');
  }, [user?.diet]);

  useEffect(() => {
    if (!token) {
      setSessions([]);
      setMessages([]);
      setActiveSessionId(null);
      return;
    }
    api
      .getChatSessions(token)
      .then((res) => {
        setSessions(res.sessions);
        if (res.sessions.length > 0 && !activeSessionId) {
          setActiveSessionId(res.sessions[0].id);
        }
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token || !activeSessionId) {
      setMessages([]);
      return;
    }
    api
      .getChatMessages(token, activeSessionId)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [token, activeSessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  useEffect(() => {
    if (initialPrompt && token && !sending) {
      const p = initialPrompt;
      onConsumeInitialPrompt();
      void sendPrompt(p);
    } else if (initialPrompt && !token) {
      setInput(initialPrompt);
      onConsumeInitialPrompt();
    }
  }, [initialPrompt, token]);

  async function handleNewChat() {
    if (!token) return onRequireAuth();
    const res = await api.createChatSession(token, 'New order chat');
    setSessions((prev) => [res.session, ...prev]);
    setActiveSessionId(res.session.id);
    setMessages([]);
    setError(null);
  }

  async function handleDeleteSession(id: string) {
    if (!token) return;
    try {
      await api.deleteChatSession(token, id);
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (activeSessionId === id) {
          setActiveSessionId(next[0]?.id ?? null);
          if (!next[0]) setMessages([]);
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete chat.');
    }
  }

  async function handleClearAllChats() {
    if (!token) return;
    try {
      await api.clearChatSessions(token);
      setSessions([]);
      setActiveSessionId(null);
      setMessages([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear chat history.');
    }
  }

  function speakText(text: string) {
    if (!speakReplies || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.replace(/[*_`#]/g, '').slice(0, 320));
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore unsupported browsers
    }
  }

  function toggleVoiceInput() {
    if (typeof window === 'undefined') return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognitionRef.current = rec;
    rec.start();
  }

  async function sendPrompt(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed) return;
    if (!token) {
      onRequireAuth();
      return;
    }
    setError(null);
    setSending(true);
    setInput('');

    const optimisticUser: ChatMessage = {
      id: `tmp_${Date.now()}`,
      role: 'user',
      content: trimmed,
      tool_calls: [],
      metadata: null,
      created_at: Date.now(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await api.sendGenieMessage(token, trimmed, activeSessionId);
      setActiveSessionId(res.session_id);
      onCartChange(res.cart);
      if (res.user) {
        onUserChange(res.user);
      }

      const assistantMsg: ChatMessage = {
        id: res.message_id,
        role: 'assistant',
        content: res.reply,
        tool_calls: res.tool_calls,
        metadata: {
          intent: res.intent,
          recommended_dishes: res.recommended_dishes,
          recommended_restaurants: res.recommended_restaurants ?? [],
          preview: res.preview,
          preview_status: res.preview ? 'active' : undefined,
          order: res.order,
          safety_notices: res.safety_notices,
          workflow_stages: res.workflow_stages ?? [],
        },
        created_at: Date.now(),
      };
      setMessages((prev) => {
        const updated = prev.map((m) => {
          if (!m.metadata?.preview) return m;
          if (res.order && m.metadata.preview.confirmation_id === res.order.confirmation_id) {
            return {
              ...m,
              metadata: {
                ...m.metadata,
                preview_status: 'placed' as const,
                placed_order_id: res.order.id,
                placed_order_status: res.order.overall_status ?? res.order.status,
              },
            };
          }
          if ((res.preview || res.order) && m.metadata.preview_status !== 'placed') {
            return {
              ...m,
              metadata: {
                ...m.metadata,
                preview_status: 'superseded' as const,
              },
            };
          }
          return m;
        });
        return [...updated, assistantMsg];
      });
      if (res.preview || res.order) {
        setEditingPreviewMsgId(null);
      }
      speakText(res.reply);

      if (res.order) {
        onOrderPlaced(res.order);
      }

      api
        .getChatSessions(token)
        .then((s) => setSessions(s.sessions))
        .catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Genie could not respond right now.');
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPrompt(input);
  }

  async function applyCartEditAndRefreshPreview(
    msgId: string,
    mutateCart: () => Promise<{ cart: CartDTO }>
  ) {
    if (!token) {
      onRequireAuth();
      return;
    }
    setUpdatingPreviewMsgId(msgId);
    setError(null);
    try {
      const cartRes = await mutateCart();
      onCartChange(cartRes.cart);
      if (cartRes.cart.item_count === 0) {
        setEditingPreviewMsgId(null);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  content:
                    "All cleared! Drop a craving whenever you want to build a fresh food lineup. 😋",
                  metadata: {
                    ...m.metadata,
                    preview: null,
                    preview_status: 'expired',
                  },
                }
              : m
          )
        );
        return;
      }
      const prevRes = await api.previewOrder(token);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id === msgId) {
            return {
              ...m,
              metadata: {
                ...m.metadata,
                preview: prevRes.preview,
                preview_status: 'active',
              },
            };
          }
          if (m.metadata?.preview && m.metadata.preview_status !== 'placed') {
            return {
              ...m,
              metadata: {
                ...m.metadata,
                preview_status: 'superseded',
              },
            };
          }
          return m;
        })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update your order preview.';
      setError(msg);
      throw err;
    } finally {
      setUpdatingPreviewMsgId(null);
    }
  }

  async function handleConfirmPreview(msgId: string, preview: OrderPreviewDTO) {
    if (!token) return onRequireAuth();
    setConfirmingId(preview.confirmation_id);
    setError(null);
    try {
      const ack = Boolean(highValueAckMap[preview.confirmation_id]);
      const res = await api.placeOrder(token, preview.confirmation_id, ack);
      const updatedCart = await api.getCart(token);
      onCartChange(updatedCart.cart);
      onOrderPlaced(res.order);
      setEditingPreviewMsgId(null);
      const o = res.order;
      let confirmContent = `Order locked in! 🎉\nOrder ID: ${o.id}\nStatus: ${o.status}\nRestaurant: ${o.restaurant_name}\nTotal: ₹${o.total} · ETA ~${o.eta_minutes} min\nTrack anytime by asking "Track ${o.id}".`;
      if (o.is_multi_restaurant && o.child_orders && o.child_orders.length > 0) {
        const lines = o.child_orders.map(
          (c) => `• ${c.restaurant_name} (${c.id}) — ${c.status} · ₹${c.total} · ETA ~${c.eta_minutes} min`
        );
        if (o.partial_failure && o.failed_groups && o.failed_groups.length > 0) {
          const failedLines = o.failed_groups.map(
            (f) => `• ${f.restaurant_name} — ${f.error_message} (kept safe in your cart)`
          );
          confirmContent = `Heads up—order ${o.id} went through partially (${o.child_orders.length} placed, ${o.failed_groups.length} didn't go through).\n\nPlaced orders (₹${o.total}):\n${lines.join('\n')}\n\nNot placed:\n${failedLines.join('\n')}\n\nTrack anytime by asking "Track ${o.id}".`;
        } else {
          confirmContent = `Order locked in! 🎉\nParent Order ID: ${o.id}\nStatus: ${o.status} · Total: ₹${o.total} · ETAs ~${o.min_eta_minutes}–${o.max_eta_minutes} min\n${lines.join('\n')}\nTrack anytime by asking "Track ${o.id}".`;
        }
      }
      setMessages((prev) => {
        const marked = prev.map((m) =>
          m.id === msgId || m.metadata?.preview?.confirmation_id === preview.confirmation_id
            ? {
                ...m,
                metadata: {
                  ...m.metadata,
                  preview_status: 'placed' as const,
                  placed_order_id: o.id,
                  placed_order_status: o.overall_status ?? o.status,
                },
              }
            : m
        );
        return [
          ...marked,
          {
            id: `conf_${Date.now()}`,
            role: 'assistant',
            content: confirmContent,
            tool_calls: [
              {
                name: 'place_order',
                arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: ack },
                ok: true,
                result_summary: `Order ${res.order.id} placed · ₹${res.order.total}`,
                duration_ms: 0,
              },
            ],
            metadata: { order: res.order },
            created_at: Date.now(),
          },
        ];
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order confirmation failed.');
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleQuickAddFromChat(dishId: string) {
    if (!token) {
      onRequireAuth();
      return;
    }
    setError(null);
    try {
      const res = await api.addToCart(token, dishId, 1, false);
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add dish.');
      throw err;
    }
  }

  async function handleUpdateQtyFromChat(dishId: string, nextQuantity: number) {
    if (!token) {
      onRequireAuth();
      return;
    }
    setError(null);
    try {
      const res =
        nextQuantity <= 0
          ? await api.removeCartItem(token, dishId)
          : await api.updateCartItem(token, dishId, nextQuantity);
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update quantity.');
      throw err;
    }
  }

  async function handleCompose() {
    if (!token) return onRequireAuth();
    setComposing(true);
    setError(null);
    try {
      const res = await api.composeMeal(token, {
        people,
        budget: composerBudget,
        spice_pref: composerSpice,
        max_eta_minutes: composerEta,
        diet: composerDiet ? composerDiet : null,
      });
      setCombo(res.combo);
      if (!res.combo) {
        setError('No meal combo matched those constraints. Try increasing budget or ETA.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Meal composer failed.');
    } finally {
      setComposing(false);
    }
  }

  async function handleAddCombo() {
    if (!token || !combo) return;
    setError(null);
    try {
      await api.clearCart(token);
      let latest: CartDTO | null = null;
      for (const it of combo.items) {
        const res = await api.addToCart(token, it.dish.id, it.quantity, false);
        latest = res.cart;
      }
      if (latest) onCartChange(latest);
      setShowComposer(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `cmb_${Date.now()}`,
          role: 'assistant',
          content: `Added your ${people}-person meal combo from ${combo.restaurant.name} to the cart (₹${combo.totals.total} total). Say "preview order" whenever you are ready to confirm.`,
          tool_calls: [],
          metadata: null,
          created_at: Date.now(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add combo to cart.');
    }
  }

  const activePrefsLine = user
    ? [
        user.city,
        user.diet ? userDietLabel(user.diet) : 'No diet filter',
        user.allergens.length > 0 ? `No ${user.allergens.join(', ')}` : null,
        user.budget != null ? `Budget ₹${user.budget}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : `${location.city} · Sign in to sync cart & preferences`;

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE3DA] pb-5">
        <div>
          <h1 className="flex items-center gap-2 font-display text-3xl font-semibold tracking-tight text-[#1F1D1B]">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F04E5C] to-[#F97316] text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </span>
            Genie assistant
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C534E]">
            <button
              type="button"
              onClick={onOpenLocation}
              className="inline-flex items-center gap-1 rounded-lg bg-[#FFF2E6] px-2.5 py-1 font-medium text-[#1F1D1B] transition-colors hover:bg-[#FFE6CE]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#F04E5C]" />
              {activePrefsLine}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowComposer((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              showComposer
                ? 'border-[#F04E5C] bg-[#F04E5C] text-white shadow-xs'
                : 'border-[#EFE3DA] bg-white text-[#1F1D1B] hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A]'
            }`}
          >
            <Utensils className="h-3.5 w-3.5" />
            Meal composer
          </button>
          <button
            type="button"
            onClick={() => setDeveloperView((d) => !d)}
            title="Show or hide technical tool call traces"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              developerView
                ? 'border-[#1F1D1B] bg-[#1F1D1B] text-white'
                : 'border-[#EFE3DA] bg-white text-[#5C534E] hover:border-[#DFCDC0] hover:text-[#1F1D1B]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Developer view
          </button>
          <button
            type="button"
            onClick={() => setSpeakReplies((s) => !s)}
            aria-label={speakReplies ? 'Mute spoken replies' : 'Speak replies aloud'}
            className="rounded-xl border border-[#EFE3DA] bg-white p-2 text-[#5C534E] transition-colors hover:border-[#DFCDC0] hover:text-[#1F1D1B]"
          >
            {speakReplies ? <Volume2 className="h-4 w-4 text-[#F04E5C]" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Intelligent Meal Composer Panel */}
      {showComposer && (
        <div className="mt-6 rounded-2xl border border-[#EFE3DA] bg-gradient-to-br from-[#FFF9E5]/60 via-white to-[#FFF2E6]/60 p-5 shadow-xs">
          <h2 className="font-display text-lg font-semibold text-[#1F1D1B]">Meal Composer</h2>
          <p className="mt-0.5 text-xs text-[#5C534E]">
            Build a single-restaurant combo for 1–20 people within your budget, spice level, and delivery window.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-6">
            <div>
              <label className="block text-xs font-medium text-[#5C534E]">People</label>
              <input
                type="number"
                min={1}
                max={20}
                value={people}
                onChange={(e) => setPeople(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#F04E5C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C534E]">Budget (₹)</label>
              <input
                type="number"
                min={150}
                step={50}
                value={composerBudget}
                onChange={(e) => setComposerBudget(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#F04E5C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C534E]">Diet</label>
              <select
                value={composerDiet}
                onChange={(e) => setComposerDiet(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-white px-2.5 py-2 text-sm focus:border-[#F04E5C] focus:outline-none"
              >
                <option value="">Any diet</option>
                <option value="veg">Veg</option>
                <option value="jain">Jain</option>
                <option value="egg">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C534E]">Spice</label>
              <select
                value={composerSpice}
                onChange={(e) => setComposerSpice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-white px-2.5 py-2 text-sm focus:border-[#F04E5C] focus:outline-none"
              >
                <option value="any">Any</option>
                <option value="mild">Mild (1–2)</option>
                <option value="medium">Medium (2–3)</option>
                <option value="spicy">Spicy (4–5)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C534E]">Max ETA (m)</label>
              <input
                type="number"
                min={15}
                max={90}
                value={composerEta}
                onChange={(e) => setComposerEta(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#F04E5C] focus:outline-none"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={composing}
                onClick={handleCompose}
                className="w-full rounded-xl bg-[#F04E5C] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-50"
              >
                {composing ? 'Building...' : 'Build combo'}
              </button>
            </div>
          </div>

          {combo && (
            <div className="mt-5 space-y-3 border-t border-[#EFE3DA] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#1F1D1B]">
                    {combo.restaurant.name} · ₹{combo.totals.total} total ·{' '}
                    <span className="text-[#C2410C]">{combo.restaurant.eta_minutes} min ETA</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#5C534E]">{combo.explanation}</p>
                </div>
                <button
                  type="button"
                  onClick={handleAddCombo}
                  className="rounded-xl bg-[#15803D] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#166534]"
                >
                  Add combo to cart
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {combo.items.map((it) => (
                  <div
                    key={it.dish.id}
                    className="flex items-center gap-2.5 rounded-xl border border-[#EFE3DA] bg-white p-2.5"
                  >
                    <DishThumbnail
                      dishName={it.dish.name}
                      dishId={it.dish.id}
                      cuisine={combo.restaurant.cuisine}
                      className="h-11 w-11 rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#1F1D1B]">
                        {it.quantity}× {it.dish.name}
                      </p>
                      <p className="text-[11px] text-[#7A6F69]">₹{it.dish.price} each</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Session sidebar */}
        <aside className="space-y-3 lg:col-span-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleNewChat}
              className="flex-1 rounded-xl border border-[#F04E5C] bg-[#FFF0F2] px-3 py-2 text-xs font-semibold text-[#DC3C4A] transition-colors hover:bg-[#F04E5C] hover:text-white"
            >
              + New chat
            </button>
            {sessions.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearAllChats()}
                title="Clear all conversations"
                aria-label="Clear all conversations"
                className="rounded-xl border border-[#EFE3DA] bg-white px-2.5 py-2 text-[#7A6F69] transition-colors hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B42318]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="divide-y divide-[#EFE3DA] overflow-hidden rounded-2xl border border-[#EFE3DA] bg-white shadow-xs">
            {sessions.length === 0 ? (
              <p className="p-4 text-xs text-[#7A6F69]">No saved conversations yet.</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between gap-1 px-3 py-2.5 transition-colors ${
                    s.id === activeSessionId ? 'bg-[#FFF0F2]' : 'hover:bg-[#FFFBF7]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSessionId(s.id)}
                    className={`min-w-0 flex-1 truncate text-left text-xs font-medium ${
                      s.id === activeSessionId ? 'font-semibold text-[#DC3C4A]' : 'text-[#5C534E]'
                    }`}
                  >
                    {s.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSession(s.id)}
                    aria-label={`Delete conversation ${s.title}`}
                    className="shrink-0 rounded-md p-1 text-[#7A6F69] hover:text-[#B42318]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Chat main panel */}
        <section className="flex min-h-[560px] flex-col overflow-hidden rounded-3xl border border-[#EFE3DA] bg-white shadow-xs lg:col-span-9">
          <div className="thin-scroll flex-1 space-y-5 overflow-y-auto bg-gradient-to-b from-[#FFFBF7]/60 to-white p-5 sm:p-6">
            {!user && (
              <div className="rounded-2xl border border-[#EFE3DA] bg-gradient-to-br from-[#FFF0F2] via-white to-[#FFF2E6] p-8 text-center">
                <p className="font-display text-2xl font-semibold text-[#1F1D1B]">Order faster with Genie</p>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#5C534E]">
                  Sign in or start a guest session so Genie can search menus, update your cart, set delivery locations, and compose group meals.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="mt-5 rounded-xl bg-[#F04E5C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A]"
                >
                  Sign in or continue as guest
                </button>
              </div>
            )}

            {user && messages.length === 0 && (
              <div className="py-4">
                <h2 className="font-display text-2xl font-semibold text-[#1F1D1B] sm:text-3xl">
                  Hey {user.name.split(' ')[0] || 'bestie'}, what are we eating today?
                </h2>
                <p className="mt-1.5 max-w-xl text-sm text-[#5C534E]">
                  Your food-ordering bestie—chat in English or Hinglish. Stack dishes from multiple spots, ask for something cheaper, switch addresses, or start a group order.
                </p>
                <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((p, idx) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void sendPrompt(p)}
                      className={`rounded-2xl border border-[#EFE3DA] px-4 py-3 text-left text-xs font-semibold text-[#1F1D1B] transition-all hover:-translate-y-0.5 hover:border-[#F04E5C] hover:shadow-xs ${
                        idx % 3 === 0
                          ? 'bg-[#FFF0F2]/65'
                          : idx % 3 === 1
                            ? 'bg-[#FFF2E6]/65'
                            : 'bg-[#FFF9E5]/65'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const toolsOpen = Boolean(expandedTools[msg.id]);
              const intent = msg.metadata?.intent;
              const preview = msg.metadata?.preview;
              const placedOrder = msg.metadata?.order;
              const notices = msg.metadata?.safety_notices ?? [];
              const dishes = msg.metadata?.recommended_dishes ?? [];
              const restaurants: RestaurantDTO[] = msg.metadata?.recommended_restaurants ?? [];
              const isExploreOrReadOnly =
                intent === 'DISCOVER_ITEMS' ||
                intent === 'COMPARE_ITEMS' ||
                intent === 'VIEW_CART' ||
                intent === 'TRACK_ORDER' ||
                intent === 'CANCEL_ORDER' ||
                intent === 'CLARIFY';
              const showPreviewCard = Boolean(preview) && !isExploreOrReadOnly && !placedOrder;
              const showComparisonTable =
                intent === 'COMPARE_ITEMS' && !showPreviewCard && !placedOrder && dishes.length >= 2;
              const showRestaurantGrid =
                !showPreviewCard &&
                !showComparisonTable &&
                !placedOrder &&
                restaurants.length > 0 &&
                (intent === 'DISCOVER_ITEMS' || intent === 'CLARIFY' || !preview);
              const showDishGrid =
                !showPreviewCard &&
                !showComparisonTable &&
                !placedOrder &&
                dishes.length > 0 &&
                (intent === 'DISCOVER_ITEMS' || intent === 'CLARIFY' || !preview);

              const showLegacyLeadIn =
                !isUser &&
                showPreviewCard &&
                preview &&
                (/₹|\brs\.?\s*\d|gst|packaging\s*fee|delivery\s*fee|sub[\s-]*total|grand\s*total|item\s*total|\beta\b|\bmins?\b|\bminutes?\b|cnf_[a-z0-9]+/i.test(
                  msg.content
                ) ||
                  /\n\s*[-•*]\s+/m.test(msg.content) ||
                  msg.content.includes('\n\n'));
              const displayContent = showLegacyLeadIn
                ? preview.requires_high_value_confirm
                  ? 'Your food lineup is looking good! 🔥 Quick heads-up—this is a high-value order, so tick the confirmation box in your order preview below before locking it in.'
                  : preview.is_multi_restaurant
                    ? 'Say less—your multi-restaurant lineup is looking good! 🔥 Check out your order preview below.'
                    : 'Your food lineup is looking good! 🔥 Check out your order preview below.'
                : msg.content;

              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap shadow-xs ${
                      isUser
                        ? 'rounded-br-md bg-[#F04E5C] text-white'
                        : 'rounded-bl-md border border-[#F5D6D9] bg-[#FFF0F2]/80 text-[#1F1D1B]'
                    }`}
                  >
                    {displayContent}
                  </div>

                  {/* Workflow pipeline + intent + tool calls trace — hidden unless Developer view is enabled */}
                  {developerView && !isUser && (intent || (msg.metadata?.workflow_stages?.length ?? 0) > 0 || (msg.tool_calls?.length ?? 0) > 0) && (
                    <div className="mt-2 w-full max-w-[88%] space-y-1.5">
                      {(intent || (msg.metadata?.workflow_stages && msg.metadata.workflow_stages.length > 0)) && (
                        <p className="font-mono text-[10px] tracking-wide text-[#5C534E]">
                          {intent ? `INTENT: ${intent}` : ''}
                          {intent && msg.metadata?.workflow_stages?.length ? ' · ' : ''}
                          {msg.metadata?.workflow_stages?.join(' → ') ?? ''}
                        </p>
                      )}
                      {msg.tool_calls && msg.tool_calls.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTools((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#7A6F69] hover:text-[#1F1D1B]"
                          >
                            {toolsOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                            {msg.tool_calls.length} tool call{msg.tool_calls.length > 1 ? 's' : ''}
                          </button>
                          {toolsOpen && (
                            <div className="mt-1 divide-y divide-[#EFE3DA] rounded-xl border border-[#EFE3DA] bg-white">
                              {msg.tool_calls.map((t, idx) => (
                                <div key={idx} className="px-3 py-2 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono font-medium text-[#1F1D1B]">{t.name}</span>
                                    <span className={t.ok ? 'font-medium text-[#15803D]' : 'font-medium text-[#B42318]'}>
                                      {t.ok ? 'OK' : 'Blocked'} · {t.duration_ms}ms
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[#5C534E]">{t.result_summary}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Safety notices */}
                  {!isUser && notices.length > 0 && (
                    <div className="mt-2 w-full max-w-[88%] space-y-1 rounded-xl border border-[#F3D8A8] bg-[#FFF9E5] px-3.5 py-2.5 text-xs text-[#8A4B08]">
                      {notices.map((n, i) => (
                        <p key={i} className="flex items-start gap-2">
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{n}</span>
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Side-by-side Comparison Table for COMPARE_ITEMS intent */}
                  {!isUser && showComparisonTable && (
                    <div className="mt-3 w-full max-w-[96%] overflow-x-auto rounded-2xl border border-[#EFE3DA] bg-white shadow-xs">
                      <table className="w-full min-w-[540px] text-left text-xs">
                        <thead className="border-b border-[#EFE3DA] bg-[#FFF2E6]/60 text-[11px] font-semibold text-[#5C534E]">
                          <tr>
                            <th className="px-3 py-2.5">Dish</th>
                            <th className="px-3 py-2.5">Restaurant</th>
                            <th className="px-3 py-2.5 text-right">Price</th>
                            <th className="px-3 py-2.5 text-right">Delivery</th>
                            <th className="px-3 py-2.5 text-right">Est. Total</th>
                            <th className="px-3 py-2.5 text-right">Rating</th>
                            <th className="px-3 py-2.5 text-right">ETA</th>
                            <th className="px-3 py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFE3DA]">
                          {dishes.slice(0, 8).map((d) => {
                            const delFee = d.delivery_fee ?? 30;
                            const estTotal = Math.round(d.price + 15 + delFee + d.price * 0.05);
                            return (
                              <tr key={d.id} className="hover:bg-[#FFFBF7]">
                                <td className="px-3 py-2.5">
                                  <button
                                    type="button"
                                    onClick={() => onSelectDish(d)}
                                    className="flex items-center gap-2 text-left font-semibold text-[#1F1D1B] hover:text-[#F04E5C]"
                                  >
                                    <DishThumbnail
                                      dishName={d.name}
                                      dishId={d.id}
                                      cuisine={d.restaurant_cuisine}
                                      className="h-9 w-9 shrink-0 rounded-lg"
                                    />
                                    <span className="max-w-[160px] truncate">
                                      {d.name}
                                      {d.variant_label && (
                                        <span className="block truncate text-[10px] font-normal text-[#7A6F69]">
                                          {d.variant_label}
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                </td>
                                <td className="px-3 py-2.5 text-[#5C534E]">
                                  {d.restaurant_name ?? d.restaurant_id}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-[#1F1D1B]">
                                  ₹{d.price}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-[#5C534E]">
                                  ₹{delFee}
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#1F1D1B]">
                                  ₹{estTotal}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums">
                                  <span className="rounded bg-[#ECF9F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#15803D]">
                                    {d.rating.toFixed(1)}★
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-[#C2410C] font-medium">
                                  {d.eta_minutes ?? '—'}m
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <CartQuantityControl
                                    dishId={d.id}
                                    dishName={d.name}
                                    quantity={getCartItemQuantity(cart, d.id)}
                                    onAdd={handleQuickAddFromChat}
                                    onUpdateQuantity={handleUpdateQtyFromChat}
                                    disabled={d.safety ? !d.safety.safe : d.restaurant_is_open === false}
                                    size="sm"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Recommended Restaurants strip — discovery/explore only */}
                  {!isUser && showRestaurantGrid && (
                    <div className="mt-3 grid w-full max-w-[94%] grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {restaurants.slice(0, 4).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onSelectRestaurant(r.id)}
                          className="group twiggy-card flex items-center gap-3 rounded-2xl p-2.5 text-left"
                        >
                          <CuisineVisual
                            cuisine={r.cuisine}
                            alt={r.name}
                            restaurantId={r.id}
                            className="h-14 w-16 shrink-0 rounded-xl"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#1F1D1B] transition-colors group-hover:text-[#F04E5C]">
                              {r.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#7A6F69]">
                              {r.cuisine} · {priceBandLabel(r.price_band)}
                            </p>
                            <p className="mt-1 flex items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="inline-flex items-center gap-0.5 rounded bg-[#15803D] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                <Star className="h-2.5 w-2.5 fill-white text-white" />
                                {r.rating.toFixed(1)}
                              </span>
                              <span className="font-medium text-[#C2410C]">{r.eta_minutes}m</span>
                              <span className="text-[#5C534E]">· From ₹{r.min_price}</span>
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Recommended Dishes strip — discovery/explore only (never shown with Confirm Order) */}
                  {!isUser && showDishGrid && (
                    <div className="mt-3 grid w-full max-w-[94%] grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {dishes.slice(0, 6).map((d) => (
                        <div
                          key={d.id}
                          className="group twiggy-card flex items-center gap-3 rounded-2xl p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectDish(d)}
                            className="shrink-0 overflow-hidden rounded-xl"
                          >
                            <DishThumbnail
                              dishName={d.name}
                              dishId={d.id}
                              cuisine={d.restaurant_cuisine}
                              className="h-14 w-14 rounded-xl"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectDish(d)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate text-xs font-semibold text-[#1F1D1B] transition-colors group-hover:text-[#F04E5C]">
                              {d.name}
                            </p>
                            {d.variant_label && (
                              <p className="truncate text-[10px] font-medium text-[#5C534E]">
                                Variant: {d.variant_label}
                              </p>
                            )}
                            <p className="truncate text-[11px] text-[#7A6F69]">
                              {d.restaurant_name ?? d.restaurant_id}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#5C534E] tabular-nums">
                              <span className={d.veg_type === 'veg' ? 'font-semibold text-[#15803D]' : ''}>
                                {dietShortLabel(d.veg_type, d.jain_friendly)}
                              </span>{' '}
                              · <span className="font-semibold text-[#1F1D1B]">₹{d.price}</span> · {d.prep_minutes}m · {d.rating.toFixed(1)}★
                            </p>
                          </button>
                          <CartQuantityControl
                            dishId={d.id}
                            dishName={d.name}
                            quantity={getCartItemQuantity(cart, d.id)}
                            onAdd={handleQuickAddFromChat}
                            onUpdateQuantity={handleUpdateQtyFromChat}
                            disabled={d.safety ? !d.safety.safe : d.restaurant_is_open === false}
                            size="sm"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Final autonomous order preview confirmation card — ONLY for order/modify flows */}
                  {!isUser && showPreviewCard && preview && (() => {
                    const placedOrderForConf = messages.find(
                      (m) => m.metadata?.order?.confirmation_id === preview.confirmation_id
                    )?.metadata?.order;
                    const latestPreviewMsg = [...messages]
                      .reverse()
                      .find((m) => m.role === 'assistant' && m.metadata?.preview && !m.metadata?.order);
                    const isPlaced =
                      msg.metadata?.preview_status === 'placed' || Boolean(placedOrderForConf);
                    const placedOrderId =
                      msg.metadata?.placed_order_id ?? placedOrderForConf?.id ?? null;
                    const placedOrderStatus =
                      msg.metadata?.placed_order_status ??
                      placedOrderForConf?.overall_status ??
                      placedOrderForConf?.status ??
                      'PLACED';
                    const isSuperseded =
                      !isPlaced &&
                      (msg.metadata?.preview_status === 'superseded' ||
                        msg.metadata?.preview_status === 'expired' ||
                        (latestPreviewMsg != null && latestPreviewMsg.id !== msg.id));
                    const isActivePreview = !isPlaced && !isSuperseded;
                    const isEditingThis = isActivePreview && editingPreviewMsgId === msg.id;
                    const isUpdatingThis = updatingPreviewMsgId === msg.id;

                    const previewGroups =
                      preview.cart.groups && preview.cart.groups.length > 0
                        ? preview.cart.groups
                        : preview.cart.restaurant
                          ? [
                              {
                                restaurant: preview.cart.restaurant,
                                items: preview.cart.items,
                                item_count: preview.cart.item_count,
                                subtotal: preview.cart.subtotal,
                                packaging_fee: preview.cart.packaging_fee,
                                delivery_fee: preview.cart.delivery_fee,
                                taxes: preview.cart.taxes,
                                total: preview.cart.total,
                                warnings: [],
                              },
                            ]
                          : [];

                    return (
                      <div
                        className={`mt-3 w-full max-w-[92%] rounded-2xl border p-4 shadow-xs transition-colors ${
                          isPlaced
                            ? 'border-[#BCE2CB] bg-[#ECF9F2]'
                            : isSuperseded
                              ? 'border-[#EFE3DA] bg-[#F9F2EC]/70 opacity-80'
                              : 'border-[#F5C7CC] bg-gradient-to-br from-[#FFF9F2] via-white to-[#FFF0F2]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {isPlaced ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D]">
                              <CheckCircle2 className="h-4 w-4" />
                              Order placed{placedOrderId ? ` · ${placedOrderId}` : ''}
                            </span>
                          ) : isSuperseded ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5C534E]">
                              Preview updated
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D]">
                              <CheckCircle2 className="h-4 w-4" />
                              Your order preview is ready!
                            </span>
                          )}
                          <div className="flex items-center gap-2">
                            {isUpdatingThis && (
                              <span className="text-[11px] font-medium text-[#5C534E]">
                                Updating...
                              </span>
                            )}
                            {isPlaced ? (
                              <span className="rounded-lg bg-[#D1F2DF] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
                                {placedOrderStatus.replace(/_/g, ' ')}
                              </span>
                            ) : isSuperseded ? (
                              <span className="font-mono text-[10px] text-[#7A6F69]">Superseded</span>
                            ) : (
                              <span className="rounded-md bg-white/90 px-2 py-0.5 font-mono text-[10px] font-medium text-[#5C534E] border border-[#EFE3DA]">
                                {preview.confirmation_id}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 space-y-2.5 border-t border-[#EFE3DA] pt-3 text-xs text-[#5C534E]">
                          {previewGroups.map((g) => (
                            <div
                              key={g.restaurant.id}
                              className="rounded-xl border border-[#EFE3DA] bg-white p-3"
                            >
                              <div className="flex items-center justify-between gap-2 pb-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <CuisineVisual
                                    cuisine={g.restaurant.cuisine}
                                    alt={g.restaurant.name}
                                    restaurantId={g.restaurant.id}
                                    className="h-8 w-8 shrink-0 rounded-lg"
                                  />
                                  <span className="truncate font-semibold text-[#1F1D1B]">{g.restaurant.name}</span>
                                </div>
                                <span className="shrink-0 rounded bg-[#FFF2E6] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#C2410C]">
                                  {g.restaurant.eta_minutes} min ETA
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                {g.items.map((it) => {
                                  const unit = it.unit_price ?? it.price;
                                  return (
                                    <div
                                      key={it.dish_id}
                                      className="flex flex-wrap items-center justify-between gap-2 tabular-nums"
                                    >
                                      <div className="flex min-w-0 flex-1 items-center gap-2">
                                        <DishThumbnail
                                          dishName={it.name}
                                          dishId={it.dish_id}
                                          cuisine={g.restaurant.cuisine}
                                          className="h-10 w-10 shrink-0 rounded-lg"
                                        />
                                        <div className="min-w-0 flex-1">
                                          <span className="text-[#1F1D1B]">
                                            {!isActivePreview && `${it.quantity}× `}
                                            <span className="font-semibold">{it.name}</span>
                                          </span>
                                          {it.variant_label && !/\b\d+m prep\b|\d\.\d★|#D\d{4}/i.test(it.variant_label) && (
                                            <span className="ml-1.5 text-[10px] text-[#5C534E]">
                                              ({it.variant_label})
                                            </span>
                                          )}
                                          <span className="block text-[10px] text-[#7A6F69]">
                                            ₹{unit} each{it.prep_minutes > 0 ? ` · ${it.prep_minutes} min prep` : ''}{it.rating > 0 ? ` · ${it.rating.toFixed(1)}★` : ''}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2">
                                        {isActivePreview && token && (
                                          <>
                                            <div className="inline-flex items-center rounded-lg bg-[#F04E5C] text-white shadow-xs">
                                              <button
                                                type="button"
                                                disabled={isUpdatingThis || confirmingId === preview.confirmation_id}
                                                aria-label={
                                                  it.quantity === 1
                                                    ? `Remove ${it.name}`
                                                    : `Decrease quantity of ${it.name}`
                                                }
                                                onClick={() =>
                                                  void applyCartEditAndRefreshPreview(msg.id, () =>
                                                    it.quantity <= 1
                                                      ? api.removeCartItem(token, it.dish_id)
                                                      : api.updateCartItem(token, it.dish_id, it.quantity - 1)
                                                  )
                                                }
                                                className="flex h-6 w-6 items-center justify-center rounded-l-lg hover:bg-[#DC3C4A] disabled:opacity-45"
                                              >
                                                <Minus className="h-3 w-3" />
                                              </button>
                                              <span
                                                key={it.quantity}
                                                className="qty-pop min-w-[20px] text-center text-[11px] font-bold tabular-nums"
                                              >
                                                {it.quantity}
                                              </span>
                                              <button
                                                type="button"
                                                disabled={
                                                  isUpdatingThis ||
                                                  confirmingId === preview.confirmation_id ||
                                                  it.quantity >= 50
                                                }
                                                aria-label={`Increase quantity of ${it.name}`}
                                                onClick={() =>
                                                  void applyCartEditAndRefreshPreview(msg.id, () =>
                                                    api.updateCartItem(token, it.dish_id, it.quantity + 1)
                                                  )
                                                }
                                                className="flex h-6 w-6 items-center justify-center rounded-r-lg hover:bg-[#DC3C4A] disabled:opacity-45"
                                              >
                                                <Plus className="h-3 w-3" />
                                              </button>
                                            </div>
                                            <button
                                              type="button"
                                              disabled={isUpdatingThis || confirmingId === preview.confirmation_id}
                                              aria-label={`Remove ${it.name} from preview`}
                                              onClick={() =>
                                                void applyCartEditAndRefreshPreview(msg.id, () =>
                                                  api.removeCartItem(token, it.dish_id)
                                                )
                                              }
                                              className="rounded-lg p-1 text-[#7A6F69] hover:bg-[#FEF2F2] hover:text-[#B42318] disabled:opacity-45"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </>
                                        )}
                                        <span className="min-w-[44px] text-right font-bold text-[#1F1D1B]">
                                          ₹{it.line_total}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              {preview.is_multi_restaurant && (
                                <div className="mt-2 flex justify-between border-t border-[#EFE3DA] pt-1.5 text-[11px] tabular-nums text-[#5C534E]">
                                  <span>
                                    Subtotal ₹{g.subtotal} · Delivery ₹{g.delivery_fee}
                                  </span>
                                  <span className="font-semibold text-[#1F1D1B]">₹{g.total}</span>
                                </div>
                              )}
                            </div>
                          ))}

                          <div className="mt-2 space-y-1.5 border-t border-[#EFE3DA] pt-2.5 tabular-nums">
                            <div className="flex justify-between">
                              <span>Item total</span>
                              <span className="font-medium text-[#1F1D1B]">₹{preview.cart.subtotal}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Packaging fee</span>
                              <span className="font-medium text-[#1F1D1B]">₹{preview.cart.packaging_fee}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>
                                Delivery fee
                                {preview.is_multi_restaurant ? ` (${preview.restaurant_count} deliveries)` : ''}
                              </span>
                              <span className="font-medium text-[#1F1D1B]">₹{preview.cart.delivery_fee}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>GST (5%)</span>
                              <span className="font-medium text-[#1F1D1B]">₹{preview.cart.taxes}</span>
                            </div>
                            <div className="mt-1 flex items-center justify-between rounded-xl bg-[#FFF0F2] px-3 py-2 text-sm font-bold text-[#1F1D1B]">
                              <span>{preview.is_multi_restaurant ? 'Combined grand total' : 'Grand total'}</span>
                              <span className="text-[#DC3C4A]">₹{preview.cart.total}</span>
                            </div>
                          </div>
                          <p className="pt-1">
                            <span className="font-semibold text-[#1F1D1B]">Delivery address:</span>{' '}
                            {preview.delivery_address}
                          </p>
                          <p>
                            <span className="font-semibold text-[#1F1D1B]">Estimated delivery:</span>{' '}
                            <span className="font-medium text-[#C2410C]">
                              {preview.is_multi_restaurant
                                ? `${preview.cart.min_eta_minutes}–${preview.cart.max_eta_minutes} min (separate deliveries)`
                                : `${preview.cart.restaurant?.eta_minutes} min`}
                            </span>
                          </p>
                        </div>

                        {/* Inline Edit Order panel (only on active preview) */}
                        {isEditingThis && token && (
                          <OrderPreviewEditor
                            preview={preview}
                            token={token}
                            city={user?.city || location.city}
                            busy={isUpdatingThis || confirmingId === preview.confirmation_id}
                            onUpdateQuantity={(dishId, qty) =>
                              applyCartEditAndRefreshPreview(msg.id, () =>
                                qty <= 0
                                  ? api.removeCartItem(token, dishId)
                                  : api.updateCartItem(token, dishId, qty)
                              )
                            }
                            onRemoveItem={(dishId) =>
                              applyCartEditAndRefreshPreview(msg.id, () =>
                                api.removeCartItem(token, dishId)
                              )
                            }
                            onAddDish={(dishId, qty = 1) =>
                              applyCartEditAndRefreshPreview(msg.id, () =>
                                api.addToCart(token, dishId, qty, false)
                              )
                            }
                            onReplaceDish={(oldId, newId, qty) =>
                              applyCartEditAndRefreshPreview(msg.id, () =>
                                api.replaceCartItem(token, oldId, newId, qty)
                              )
                            }
                            onDone={() => setEditingPreviewMsgId(null)}
                          />
                        )}

                        {isActivePreview && preview.requires_high_value_confirm && (
                          <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl border border-[#F3D8A8] bg-[#FFF9E5] p-2.5 text-xs text-[#8A4B08]">
                            <input
                              type="checkbox"
                              checked={Boolean(highValueAckMap[preview.confirmation_id])}
                              onChange={(e) =>
                                setHighValueAckMap((prev) => ({
                                  ...prev,
                                  [preview.confirmation_id]: e.target.checked,
                                }))
                              }
                              className="mt-0.5 accent-[#F04E5C]"
                            />
                            <span>
                              I explicitly confirm this high-value order of{' '}
                              <strong className="tabular-nums">₹{preview.cart.total}</strong> (exceeds ₹
                              {preview.high_value_threshold}).
                            </span>
                          </label>
                        )}

                        {isActivePreview && (
                          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#5C534E]">
                              Happy with this lineup?
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={isUpdatingThis || confirmingId === preview.confirmation_id}
                                onClick={() =>
                                  setEditingPreviewMsgId((cur) => (cur === msg.id ? null : msg.id))
                                }
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-45 ${
                                  isEditingThis
                                    ? 'border-[#1F1D1B] bg-[#1F1D1B] text-white'
                                    : 'border-[#DFCDC0] bg-white text-[#1F1D1B] hover:border-[#F04E5C] hover:text-[#DC3C4A]'
                                }`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                {isEditingThis ? 'Close Editor' : 'Edit Order'}
                              </button>
                              <button
                                type="button"
                                disabled={
                                  isUpdatingThis ||
                                  confirmingId === preview.confirmation_id ||
                                  (preview.requires_high_value_confirm &&
                                    !highValueAckMap[preview.confirmation_id])
                                }
                                onClick={() => void handleConfirmPreview(msg.id, preview)}
                                className="rounded-xl bg-[#F04E5C] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#DC3C4A] disabled:opacity-45"
                              >
                                {confirmingId === preview.confirmation_id
                                  ? 'Placing order...'
                                  : `Confirm Order · ₹${preview.cart.total}`}
                              </button>
                            </div>
                          </div>
                        )}

                        {isPlaced && (
                          <p className="mt-3 border-t border-[#BCE2CB] pt-2 text-[11px] font-medium text-[#15803D]">
                            This order has already been placed{placedOrderId ? ` (${placedOrderId})` : ''}. Ask Genie to track it anytime!
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}

            {sending && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-[#F5D6D9] bg-[#FFF0F2]/80 px-3.5 py-2 text-xs font-medium text-[#DC3C4A]">
                <span className="h-2 w-2 rounded-full bg-[#F04E5C] animate-pulse" />
                Genie is cooking up your answer...
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Live synced cart summary strip */}
          {user && cart && cart.item_count > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE3DA] bg-[#FFF2E6]/70 px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-[#1F1D1B]">
                <ShoppingBag className="h-3.5 w-3.5 text-[#F04E5C]" />
                {cart.item_count} item{cart.item_count > 1 ? 's' : ''} from{' '}
                {cart.is_multi_restaurant
                  ? `${cart.restaurant_count} restaurants`
                  : cart.restaurant?.name}{' '}
                · <strong className="tabular-nums text-[#DC3C4A]">₹{cart.total}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void sendPrompt('preview my order')}
                  className="font-semibold text-[#15803D] hover:underline"
                >
                  Preview order
                </button>
                <span className="text-[#DFCDC0]">·</span>
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="font-semibold text-[#1F1D1B] hover:text-[#F04E5C]"
                >
                  Open cart
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-[#EFE3DA] bg-white p-4">
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`rounded-xl border p-2.5 transition-colors ${
                listening
                  ? 'border-[#F04E5C] bg-[#F04E5C] text-white'
                  : 'border-[#EFE3DA] bg-[#FFFBF7] text-[#5C534E] hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                user
                  ? 'Craving something? Say "order 1 biryani", "add a cheap dessert", "something cheaper"...'
                  : 'Sign in first to vibe with Genie...'
              }
              disabled={sending}
              className="flex-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3.5 py-2.5 text-sm text-[#1F1D1B] placeholder:text-[#7A6F69] focus:border-[#F04E5C] focus:bg-white focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F04E5C] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-45 whitespace-nowrap"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
