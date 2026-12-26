import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bike,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Crown,
  Link2,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { dietShortLabel } from '../lib/media';
import type {
  CartDTO,
  DishDTO,
  GroupCartDTO,
  GroupOrderPreviewDTO,
  OrderDTO,
  OrderStatus,
  RestaurantDTO,
  UserProfile,
} from '../types';
import { CuisineVisual, DishThumbnail } from './CuisineVisual';

interface OrdersViewProps {
  user: UserProfile | null;
  token: string | null;
  city: string;
  orders: OrderDTO[];
  pendingGroupInvite?: { code: string; inviteToken?: string } | null;
  onClearPendingGroupInvite?: () => void;
  onOrdersChange: (orders: OrderDTO[]) => void;
  onCartChange: (cart: CartDTO) => void;
  onOpenCart: () => void;
  onRequireAuth: () => void;
}

const FLOW: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

function statusVisual(status: string) {
  switch (status) {
    case 'PLACED':
      return {
        label: 'Order Placed',
        badge: 'bg-[#FFF2E6] text-[#C2410C] border-[#FCD9BD]',
        bar: 'bg-[#F97316]',
        cardTint: 'border-[#FCD9BD]/70',
        Icon: Clock,
      };
    case 'ACCEPTED':
      return {
        label: 'Accepted',
        badge: 'bg-[#FFF0F2] text-[#DC3C4A] border-[#F9C6CB]',
        bar: 'bg-[#F04E5C]',
        cardTint: 'border-[#F9C6CB]/70',
        Icon: Sparkles,
      };
    case 'PREPARING':
      return {
        label: 'Preparing',
        badge: 'bg-[#FFF9E5] text-[#B45309] border-[#F3D8A8]',
        bar: 'bg-[#F59E0B]',
        cardTint: 'border-[#F3D8A8]/80',
        Icon: ChefHat,
      };
    case 'OUT_FOR_DELIVERY':
      return {
        label: 'Out for Delivery',
        badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
        bar: 'bg-[#2563EB]',
        cardTint: 'border-[#BFDBFE]/80',
        Icon: Bike,
      };
    case 'DELIVERED':
      return {
        label: 'Delivered',
        badge: 'bg-[#ECF9F2] text-[#15803D] border-[#BCE2CB]',
        bar: 'bg-[#15803D]',
        cardTint: 'border-[#BCE2CB]/80',
        Icon: CheckCircle2,
      };
    default:
      if (status.includes('CANCELLED') || status.includes('PARTIAL')) {
        return {
          label: status.replace(/_/g, ' '),
          badge: 'bg-[#FEF2F2] text-[#B42318] border-[#F5C2C7]',
          bar: 'bg-[#DC2626]',
          cardTint: 'border-[#F5C2C7]/80',
          Icon: XCircle,
        };
      }
      return {
        label: status.replace(/_/g, ' '),
        badge: 'bg-[#FFF2E6] text-[#C2410C] border-[#FCD9BD]',
        bar: 'bg-[#F97316]',
        cardTint: 'border-[#EFE3DA]',
        Icon: Clock,
      };
  }
}

const STEP_META: Record<OrderStatus, { short: string; Icon: typeof Clock }> = {
  PLACED: { short: 'Placed', Icon: Clock },
  ACCEPTED: { short: 'Accepted', Icon: Sparkles },
  PREPARING: { short: 'Preparing', Icon: ChefHat },
  OUT_FOR_DELIVERY: { short: 'On the way', Icon: Bike },
  DELIVERED: { short: 'Delivered', Icon: CheckCircle2 },
  CANCELLED: { short: 'Cancelled', Icon: XCircle },
};

export function OrdersView({
  user,
  token,
  city,
  orders,
  pendingGroupInvite,
  onClearPendingGroupInvite,
  onOrdersChange,
  onCartChange: _onCartChange,
  onOpenCart: _onOpenCart,
  onRequireAuth,
}: OrdersViewProps) {
  const [tab, setTab] = useState<'orders' | 'groups'>(pendingGroupInvite ? 'groups' : 'orders');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Group ordering state
  const [groups, setGroups] = useState<GroupCartDTO[]>([]);
  const [groupTitle, setGroupTitle] = useState('Friday Team Lunch');
  const [joinCode, setJoinCode] = useState('');
  const [activeGroup, setActiveGroup] = useState<GroupCartDTO | null>(null);
  const [qtyInput, setQtyInput] = useState(1);
  const [groupBusy, setGroupBusy] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'link' | 'code' | null>(null);

  // Organiser review & explicit confirmation state
  const [groupPreview, setGroupPreview] = useState<GroupOrderPreviewDTO | null>(null);
  const [groupDeliveryAddr, setGroupDeliveryAddr] = useState('');
  const [confirmHighValue, setConfirmHighValue] = useState(false);

  const [cityRestaurants, setCityRestaurants] = useState<RestaurantDTO[]>([]);
  const [selectedRestId, setSelectedRestId] = useState<string>('');
  const [menuDishes, setMenuDishes] = useState<DishDTO[]>([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [loadingMenu, setLoadingMenu] = useState(false);
  const handledInviteRef = useRef<string | null>(null);

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }

  function upsertGroup(updated: GroupCartDTO) {
    setActiveGroup(updated);
    setGroups((prev) => {
      const exists = prev.some((g) => g.code === updated.code);
      return exists ? prev.map((g) => (g.code === updated.code ? updated : g)) : [updated, ...prev];
    });
    if (updated.restaurant_id) setSelectedRestId(updated.restaurant_id);
  }

  useEffect(() => {
    if (user?.address && !groupDeliveryAddr) {
      setGroupDeliveryAddr(user.address);
    }
  }, [user?.address, groupDeliveryAddr]);

  useEffect(() => {
    if (pendingGroupInvite) {
      setTab('groups');
      setJoinCode(pendingGroupInvite.code);
    }
  }, [pendingGroupInvite]);

  useEffect(() => {
    if (!token) {
      setGroups([]);
      setActiveGroup(null);
      setGroupPreview(null);
      return;
    }
    api
      .getOrders(token)
      .then((res) => onOrdersChange(res.orders))
      .catch(() => {});
    api
      .getGroups(token)
      .then((res) => setGroups(res.groups))
      .catch(() => {});
  }, [token]);

  // Auto-join when signed in with an invite link query param (?group=CODE&invite=TOKEN)
  useEffect(() => {
    if (!pendingGroupInvite || !token) return;
    const key = `${pendingGroupInvite.code}:${pendingGroupInvite.inviteToken ?? ''}`;
    if (handledInviteRef.current === key) return;
    handledInviteRef.current = key;
    setError(null);
    setGroupBusy('join');
    api
      .joinGroup(token, pendingGroupInvite.code, pendingGroupInvite.inviteToken)
      .then((res) => {
        upsertGroup(res.group);
        showNotice(res.newly_joined ? `Joined "${res.group.title}".` : `Opened "${res.group.title}".`);
        onClearPendingGroupInvite?.();
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not join this group invite link.');
      })
      .finally(() => {
        setGroupBusy(null);
      });
  }, [pendingGroupInvite, token]);

  // Live SSE sync subscription for the active group
  useEffect(() => {
    if (tab !== 'groups' || !token || !activeGroup?.code) {
      setLiveConnected(false);
      return;
    }
    const unsubscribe = api.subscribeGroupEvents(
      activeGroup.code,
      token,
      ({ event, actor_user_id, group }) => {
        upsertGroup(group);
        // Any cart change invalidates a stale organiser preview
        if (event === 'item:added' || event === 'item:updated' || event === 'item:removed' || event === 'group:cancelled' || event === 'group:ordered') {
          setGroupPreview((prev) => (prev && prev.group_version !== group.version ? null : prev));
        }
        if (actor_user_id && actor_user_id !== user?.id) {
          if (event === 'user:joined') showNotice('A member just joined the group.');
          else if (event === 'item:added') showNotice('A member added an item to the shared cart.');
          else if (event === 'item:updated') showNotice('A member updated an item quantity.');
          else if (event === 'item:removed') showNotice('A member removed an item.');
          else if (event === 'group:ordered') {
            showNotice('The organiser placed this group order.');
            api.getOrders(token).then((r) => onOrdersChange(r.orders)).catch(() => {});
          } else if (event === 'group:cancelled') {
            showNotice('This group order was cancelled by the organiser.');
          }
        }
      },
      (connected) => setLiveConnected(connected)
    );
    return unsubscribe;
  }, [tab, token, activeGroup?.code, user?.id]);

  useEffect(() => {
    if (tab !== 'groups') return;
    api
      .getRestaurants({ city, open_only: true, sort: 'rating', limit: 25 }, token)
      .then((res) => {
        setCityRestaurants(res.restaurants);
        if (!activeGroup?.restaurant_id && res.restaurants.length > 0 && !selectedRestId) {
          setSelectedRestId(res.restaurants[0].id);
        }
      })
      .catch(() => {});
  }, [tab, city, token]);

  useEffect(() => {
    const rid = activeGroup?.restaurant_id || selectedRestId;
    if (tab !== 'groups' || !rid) return;
    setLoadingMenu(true);
    api
      .getMenu(rid, { query: menuSearch.trim() || undefined }, token)
      .then((res) => setMenuDishes(res.dishes))
      .catch(() => setMenuDishes([]))
      .finally(() => setLoadingMenu(false));
  }, [tab, activeGroup?.restaurant_id, selectedRestId, menuSearch, token]);

  async function refreshOrders() {
    if (!token) return;
    const res = await api.getOrders(token);
    onOrdersChange(res.orders);
  }

  async function handleAdvance(orderId: string) {
    if (!token) return;
    setBusyId(orderId);
    setError(null);
    try {
      await api.advanceOrder(token, orderId);
      await refreshOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not advance order status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(orderId: string) {
    if (!token) return;
    setBusyId(orderId);
    setError(null);
    try {
      await api.cancelOrder(token, orderId, 'Cancelled from order tracker');
      await refreshOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (!token) return onRequireAuth();
    if (groupBusy === 'create') return;
    setError(null);
    setGroupBusy('create');
    try {
      const idempotencyKey = `grp_create_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await api.createGroup(token, groupTitle.trim() || 'Group Order', selectedRestId || undefined, {
        idempotency_key: idempotencyKey,
      });
      upsertGroup(res.group);
      setGroupPreview(null);
      showNotice(`Created group "${res.group.title}" — share the link to invite friends.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group cart.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleLoadGroup(e: FormEvent) {
    e.preventDefault();
    if (!token) return onRequireAuth();
    const raw = joinCode.trim();
    if (!raw) return;
    setError(null);
    setGroupBusy('join');
    try {
      // Allow pasting either a full invite URL or a 6-letter code
      let code = raw.toUpperCase();
      let inviteToken: string | undefined;
      if (raw.includes('group=')) {
        try {
          const parsedUrl = new URL(raw, window.location.origin);
          code = (parsedUrl.searchParams.get('group') ?? '').trim().toUpperCase();
          inviteToken = parsedUrl.searchParams.get('invite')?.trim() || undefined;
        } catch {
          // Fall back to raw code
        }
      }
      const res = await api.joinGroup(token, code, inviteToken);
      upsertGroup(res.group);
      setGroupPreview(null);
      showNotice(res.newly_joined ? `Joined "${res.group.title}".` : `Opened "${res.group.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join that group.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleCopyInvite(kind: 'link' | 'code') {
    if (!activeGroup) return;
    const text =
      kind === 'link'
        ? `${window.location.origin}${activeGroup.invite_path}`
        : activeGroup.code;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setError('Could not copy to clipboard — please select and copy manually.');
    }
  }

  async function handleRegenerateInvite() {
    if (!token || !activeGroup) return;
    setError(null);
    setGroupBusy('regen');
    try {
      const res = await api.regenerateGroupInvite(token, activeGroup.code);
      upsertGroup(res.group);
      showNotice('Fresh invite link generated. Previous link is now revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not regenerate invite link.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleLeaveGroup() {
    if (!token || !activeGroup) return;
    setError(null);
    setGroupBusy('leave');
    try {
      await api.leaveGroup(token, activeGroup.code);
      setGroups((prev) => prev.filter((g) => g.code !== activeGroup.code));
      setActiveGroup(null);
      setGroupPreview(null);
      showNotice('You left the group order.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not leave group.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleCancelGroup() {
    if (!token || !activeGroup) return;
    setError(null);
    setGroupBusy('cancel');
    try {
      const res = await api.cancelGroup(token, activeGroup.code);
      upsertGroup(res.group);
      setGroupPreview(null);
      showNotice('Group order cancelled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel group.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleAddDishToGroup(dish: DishDTO) {
    if (!activeGroup || !token) return onRequireAuth();
    setError(null);
    setGroupBusy(`add:${dish.id}`);
    try {
      const res = await api.addGroupItem(
        activeGroup.code,
        {
          dish_id: dish.id,
          quantity: Math.max(1, Math.min(20, Math.floor(qtyInput) || 1)),
          expected_version: activeGroup.version,
          idempotency_key: `gi_${activeGroup.code}_${dish.id}_${activeGroup.version}_${Date.now()}`,
        },
        token
      );
      upsertGroup(res.group);
      setGroupPreview(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
        const refreshed = await api.getGroup(activeGroup.code, token).catch(() => null);
        if (refreshed) upsertGroup(refreshed.group);
      }
      setError(err instanceof Error ? err.message : 'Could not add item to group cart.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleUpdateGroupItemQty(itemId: string, nextQty: number) {
    if (!activeGroup || !token) return;
    setError(null);
    setGroupBusy(`item:${itemId}`);
    try {
      const res = await api.updateGroupItem(
        activeGroup.code,
        itemId,
        { quantity: Math.max(0, Math.min(20, nextQty)), expected_version: activeGroup.version },
        token
      );
      upsertGroup(res.group);
      setGroupPreview(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
        const refreshed = await api.getGroup(activeGroup.code, token).catch(() => null);
        if (refreshed) upsertGroup(refreshed.group);
      }
      setError(err instanceof Error ? err.message : 'Could not update item.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleRemoveGroupItem(itemId: string) {
    if (!activeGroup || !token) return;
    setError(null);
    setGroupBusy(`item:${itemId}`);
    try {
      const res = await api.deleteGroupItem(activeGroup.code, itemId, token, activeGroup.version);
      upsertGroup(res.group);
      setGroupPreview(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
        const refreshed = await api.getGroup(activeGroup.code, token).catch(() => null);
        if (refreshed) upsertGroup(refreshed.group);
      }
      setError(err instanceof Error ? err.message : 'Could not remove item.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handlePreviewGroupOrder() {
    if (!token || !activeGroup) return onRequireAuth();
    setError(null);
    setConfirmHighValue(false);
    setGroupBusy('preview');
    try {
      const res = await api.previewGroupOrder(token, activeGroup.code, groupDeliveryAddr.trim() || undefined);
      setGroupPreview(res.preview);
      upsertGroup(res.preview.group);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare group order preview.');
    } finally {
      setGroupBusy(null);
    }
  }

  async function handleConfirmPlaceGroupOrder() {
    if (!token || !activeGroup || !groupPreview) return;
    if (groupPreview.requires_high_value_confirm && !confirmHighValue) {
      setError(`Please check the confirmation box because total ₹${groupPreview.group.total} exceeds ₹${groupPreview.high_value_threshold}.`);
      return;
    }
    setError(null);
    setGroupBusy('place');
    try {
      const res = await api.placeGroupOrder(token, activeGroup.code, {
        confirmation_id: groupPreview.confirmation_id,
        confirm_high_value: confirmHighValue,
        idempotency_key: `gplace_${groupPreview.confirmation_id}`,
      });
      upsertGroup(res.group);
      setGroupPreview(null);
      await refreshOrders();
      showNotice(`Group order ${res.order.id} placed!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place group order.');
    } finally {
      setGroupBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE3DA] pb-6">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1F1D1B]">
            Orders &amp; group carts
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Track orders live with full status history, or coordinate a shared group order directly from restaurant menus.
          </p>
        </div>

        <div className="flex rounded-xl border border-[#EFE3DA] bg-[#F9F2EC] p-1">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'orders' ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
            }`}
          >
            My orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('groups')}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'groups' ? 'bg-white text-[#F04E5C] shadow-xs' : 'text-[#5C534E] hover:text-[#1F1D1B]'
            }`}
          >
            Group ordering
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-xl border border-[#F5C2C7] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#B42318]">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-[#BCE2CB] bg-[#ECF9F2] px-4 py-2.5 text-xs font-semibold text-[#15803D]">
          {notice}
        </div>
      )}

      {tab === 'orders' && (
        <div className="mt-6 space-y-5">
          {!user ? (
            <div className="rounded-2xl border border-[#EFE3DA] bg-white p-10 text-center shadow-xs">
              <p className="text-sm font-semibold text-[#1F1D1B]">Sign in to view your orders</p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="mt-4 rounded-xl bg-[#F04E5C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A]"
              >
                Sign in or continue as guest
              </button>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-[#EFE3DA] bg-white p-10 text-center shadow-xs">
              <p className="text-sm font-semibold text-[#1F1D1B]">No orders placed yet</p>
              <p className="mt-1 text-xs text-[#7A6F69]">
                Once you preview and confirm a cart, your live delivery tracker appears here.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              if (order.is_multi_restaurant && order.child_orders) {
                const overall = order.overall_status ?? order.status;
                const activeChildren = order.child_orders.filter(
                  (c) => c.status !== 'CANCELLED' && c.status !== 'DELIVERED'
                );
                const anyCancellable = order.child_orders.some(
                  (c) => c.status === 'PLACED' || c.status === 'ACCEPTED' || c.status === 'PREPARING'
                );
                const overallVis = statusVisual(overall);
                const OverallIcon = overallVis.Icon;
                return (
                  <article key={order.id} className={`twiggy-card rounded-2xl p-6 ${overallVis.cardTint}`}>
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFE3DA] pb-4">
                      <div>
                        <p className="text-xs text-[#7A6F69]">
                          <span className="font-mono font-medium text-[#1F1D1B]">{order.id}</span> ·{' '}
                          {new Date(order.created_at).toLocaleString()}
                        </p>
                        <h2 className="mt-1 font-display text-xl font-semibold text-[#1F1D1B]">
                          Combined order · {order.child_orders.length} restaurant
                          {order.child_orders.length > 1 ? 's' : ''}
                        </h2>
                        <p className="mt-0.5 text-xs text-[#5C534E]">
                          {order.delivery_address}, {order.city}
                          {activeChildren.length > 0 && (order.max_eta_minutes ?? 0) > 0
                            ? ` · ETA ${order.min_eta_minutes}–${order.max_eta_minutes} min`
                            : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold tabular-nums text-[#1F1D1B]">₹{order.total}</p>
                        <span
                          className={`mt-1 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${overallVis.badge}`}
                        >
                          <OverallIcon className="h-3.5 w-3.5" />
                          {overallVis.label}
                        </span>
                      </div>
                    </div>

                    {order.partial_failure && order.failed_groups && order.failed_groups.length > 0 && (
                      <div className="mt-4 rounded-xl border border-[#F3D8A8] bg-[#FFF9E5] p-3 text-xs text-[#8A4B08]">
                        <p className="font-semibold">Some restaurant orders could not be placed (kept in cart):</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {order.failed_groups.map((fg) => (
                            <li key={fg.restaurant_id}>
                              <strong>{fg.restaurant_name}</strong>: {fg.error_message}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Independent child restaurant order cards */}
                    <div className="mt-4 space-y-3">
                      {order.child_orders.map((child) => {
                        const cIdx = FLOW.indexOf(child.status);
                        const cVis = statusVisual(child.status);
                        const ChildIcon = cVis.Icon;
                        const cCanCancel =
                          child.status === 'PLACED' ||
                          child.status === 'ACCEPTED' ||
                          child.status === 'PREPARING';
                        const cCanAdvance = child.status !== 'DELIVERED' && child.status !== 'CANCELLED';
                        return (
                          <div
                            key={child.id}
                            className={`rounded-xl border bg-[#FFFBF7] p-4 ${cVis.cardTint}`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <CuisineVisual
                                  cuisine={child.restaurant_cuisine ?? 'North Indian'}
                                  alt={child.restaurant_name}
                                  restaurantId={child.restaurant_id}
                                  className="h-11 w-12 shrink-0 rounded-xl"
                                />
                                <div>
                                  <p className="font-mono text-[10px] text-[#7A6F69]">{child.id}</p>
                                  <h3 className="text-sm font-semibold text-[#1F1D1B]">
                                    {child.restaurant_name}
                                  </h3>
                                  <p className="text-[11px] text-[#5C534E]">
                                    {child.distance_km} km · Delivery ₹{child.delivery_fee} · Subtotal ₹{child.subtotal}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right">
                                <p className="text-sm font-bold tabular-nums text-[#1F1D1B]">₹{child.total}</p>
                                <span
                                  className={`mt-1 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${cVis.badge}`}
                                >
                                  <ChildIcon className="h-3 w-3" />
                                  {cVis.label}
                                  {child.eta_minutes > 0 && child.status !== 'CANCELLED'
                                    ? ` · ${child.eta_minutes}m`
                                    : ''}
                                </span>
                              </div>
                            </div>

                            {child.status !== 'CANCELLED' && (
                              <div className="mt-3.5 grid grid-cols-5 gap-1.5">
                                {FLOW.map((step, idx) => {
                                  const done = idx <= cIdx;
                                  const meta = STEP_META[step];
                                  const SIcon = meta.Icon;
                                  return (
                                    <div key={step}>
                                      <div
                                        className={`h-1.5 rounded-full transition-colors ${
                                          done ? cVis.bar : 'bg-[#EFE3DA]'
                                        }`}
                                      />
                                      <p
                                        className={`mt-1 flex items-center gap-1 truncate text-[10px] font-medium ${
                                          done ? 'text-[#1F1D1B]' : 'text-[#7A6F69]'
                                        }`}
                                      >
                                        <SIcon className="h-2.5 w-2.5 shrink-0" />
                                        <span className="truncate">{meta.short}</span>
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <div className="mt-3 flex flex-col gap-2 border-t border-[#EFE3DA] pt-2.5 text-xs text-[#5C534E]">
                              {child.items.map((it) => {
                                const unit = it.unit_price ?? it.price;
                                return (
                                  <div key={it.dish_id} className="flex items-center justify-between gap-2.5 tabular-nums">
                                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                      <DishThumbnail
                                        dishName={it.name}
                                        dishId={it.dish_id}
                                        cuisine={child.restaurant_cuisine}
                                        className="h-10 w-10 shrink-0 rounded-lg"
                                      />
                                      <span className="min-w-0 flex-1">
                                        {it.quantity}×{' '}
                                        <span className="font-semibold text-[#1F1D1B]">
                                          {it.name}
                                        </span>
                                        {it.variant_label && !/\b\d+m prep\b|\d\.\d★|#D\d{4}/i.test(it.variant_label) && (
                                          <span className="ml-1.5 text-[11px] text-[#5C534E]">
                                            ({it.variant_label})
                                          </span>
                                        )}
                                        <span className="block text-[11px] text-[#7A6F69]">
                                          {it.quantity > 1 ? `₹${unit} each` : `₹${unit}`}
                                          {it.prep_minutes > 0 ? ` · ${it.prep_minutes} min prep` : ''}
                                        </span>
                                      </span>
                                    </div>
                                    <span className="shrink-0 font-semibold text-[#1F1D1B]">₹{it.line_total}</span>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                              {cCanCancel && (
                                <button
                                  type="button"
                                  disabled={busyId === child.id}
                                  onClick={() => void handleCancel(child.id)}
                                  className="rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-[11px] font-medium text-[#5C534E] transition-colors hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B42318]"
                                >
                                  Cancel {child.restaurant_name}
                                </button>
                              )}
                              {cCanAdvance && (
                                <button
                                  type="button"
                                  disabled={busyId === child.id}
                                  onClick={() => void handleAdvance(child.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#1F1D1B] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#3A3532] disabled:opacity-45"
                                >
                                  Advance
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE3DA] pt-3">
                      <span className="text-xs text-[#7A6F69]">
                        Confirmation <span className="font-mono">{order.confirmation_id}</span>
                      </span>
                      {anyCancellable && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleCancel(order.id)}
                          className="rounded-lg border border-[#EFE3DA] px-3 py-1.5 text-xs font-medium text-[#5C534E] transition-colors hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B42318]"
                        >
                          Cancel all active orders
                        </button>
                      )}
                    </div>
                  </article>
                );
              }

              const currentIdx = FLOW.indexOf(order.status);
              const oVis = statusVisual(order.status);
              const OIcon = oVis.Icon;
              const canCancel =
                order.status === 'PLACED' || order.status === 'ACCEPTED' || order.status === 'PREPARING';
              const canAdvance = order.status !== 'DELIVERED' && order.status !== 'CANCELLED';
              return (
                <article key={order.id} className={`twiggy-card rounded-2xl p-6 ${oVis.cardTint}`}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#7A6F69]">
                        <span className="font-mono font-medium text-[#1F1D1B]">{order.id}</span> ·{' '}
                        {new Date(order.created_at).toLocaleString()}
                      </p>
                      <h2 className="mt-1 font-display text-xl font-semibold text-[#1F1D1B]">
                        {order.restaurant_name}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#5C534E]">
                        {order.delivery_address}, {order.city} · {order.distance_km} km
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold tabular-nums text-[#1F1D1B]">₹{order.total}</p>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${oVis.badge}`}
                      >
                        <OIcon className="h-3.5 w-3.5" />
                        {oVis.label}
                        {order.eta_minutes > 0 && order.status !== 'CANCELLED' ? ` · ${order.eta_minutes} min` : ''}
                      </span>
                    </div>
                  </div>

                  {/* Engaging Lifecycle Stepper */}
                  {order.status !== 'CANCELLED' && (
                    <div className="mt-5 grid grid-cols-5 gap-2">
                      {FLOW.map((step, idx) => {
                        const done = idx <= currentIdx;
                        const active = idx === currentIdx;
                        const meta = STEP_META[step];
                        const StepIcon = meta.Icon;
                        return (
                          <div key={step} className="space-y-1.5">
                            <div className={`h-2 rounded-full transition-colors ${done ? oVis.bar : 'bg-[#EFE3DA]'}`} />
                            <p
                              className={`flex items-center gap-1 truncate text-[11px] font-medium ${
                                active ? 'text-[#1F1D1B] font-semibold' : done ? 'text-[#5C534E]' : 'text-[#7A6F69]'
                              }`}
                            >
                              <StepIcon className={`h-3 w-3 shrink-0 ${active ? 'text-[#F04E5C]' : ''}`} />
                              <span className="truncate">{meta.short}</span>
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Items */}
                  <div className="mt-5 flex flex-col gap-2 border-t border-[#EFE3DA] pt-4 text-xs text-[#5C534E]">
                    {order.items.map((it) => {
                      const unit = it.unit_price ?? it.price;
                      return (
                        <div key={it.dish_id} className="flex items-center justify-between gap-2.5 tabular-nums">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <DishThumbnail
                              dishName={it.name}
                              dishId={it.dish_id}
                              cuisine={order.restaurant_cuisine}
                              className="h-11 w-11 shrink-0 rounded-lg"
                            />
                            <span className="min-w-0 flex-1">
                              {it.quantity}×{' '}
                              <span className="font-semibold text-[#1F1D1B]">
                                {it.name}
                              </span>
                              {it.variant_label && !/\b\d+m prep\b|\d\.\d★|#D\d{4}/i.test(it.variant_label) && (
                                <span className="ml-1.5 text-[11px] text-[#5C534E]">
                                  ({it.variant_label})
                                </span>
                              )}
                              <span className="block text-[11px] text-[#7A6F69]">
                                {it.quantity > 1 ? `₹${unit} each` : `₹${unit}`}
                                {it.prep_minutes > 0 ? ` · ${it.prep_minutes} min prep` : ''}
                              </span>
                            </span>
                          </div>
                          <span className="shrink-0 font-semibold text-[#1F1D1B]">₹{it.line_total}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Timeline history */}
                  {order.timeline && order.timeline.length > 0 && (
                    <div className="mt-4 space-y-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] p-3 text-[11px] text-[#5C534E]">
                      {order.timeline.map((t, i) => (
                        <p key={`${t.status}-${i}`} className="flex items-baseline justify-between gap-2">
                          <span>
                            <strong className="font-semibold text-[#1F1D1B]">{t.status.replace(/_/g, ' ')}</strong> —{' '}
                            {t.note}
                          </span>
                          <span className="shrink-0 tabular-nums text-[#7A6F69]">
                            {new Date(t.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-[#7A6F69]">
                      Confirmation <span className="font-mono">{order.confirmation_id}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      {canCancel && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleCancel(order.id)}
                          className="rounded-xl border border-[#EFE3DA] px-3 py-1.5 text-xs font-medium text-[#5C534E] transition-colors hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B42318]"
                        >
                          Cancel order
                        </button>
                      )}
                      {canAdvance && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleAdvance(order.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#F04E5C] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-45"
                        >
                          Advance status
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'groups' && (
        <div className="mt-6">
          {!user ? (
            <div className="rounded-2xl border border-[#EFE3DA] bg-white p-10 text-center shadow-xs">
              <Users className="mx-auto h-8 w-8 text-[#F04E5C]" />
              <p className="mt-3 text-sm font-semibold text-[#1F1D1B]">
                {pendingGroupInvite
                  ? `Sign in to join group order ${pendingGroupInvite.code}`
                  : 'Sign in to create or join a group order'}
              </p>
              <p className="mt-1 text-xs text-[#7A6F69]">
                Every item is attributed to your verified account so everyone can edit their own dishes securely.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="mt-4 rounded-xl bg-[#F04E5C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A]"
              >
                Sign in or continue as guest
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-4">
                <form onSubmit={handleCreateGroup} className="rounded-2xl border border-[#EFE3DA] bg-white p-5 shadow-xs">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1D1B]">
                    <Users className="h-4 w-4 text-[#F04E5C]" />
                    Start a group order
                  </div>
                  <label className="mt-3 block text-xs font-medium text-[#5C534E]">Group title</label>
                  <input
                    type="text"
                    value={groupTitle}
                    onChange={(e) => setGroupTitle(e.target.value)}
                    placeholder="e.g. Friday Team Lunch"
                    className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                  />
                  <label className="mt-3 block text-xs font-medium text-[#5C534E]">
                    Restaurant ({city})
                  </label>
                  <select
                    value={selectedRestId}
                    onChange={(e) => setSelectedRestId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                  >
                    <option value="">Choose later on first item</option>
                    {cityRestaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.cuisine})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={groupBusy === 'create'}
                    className="mt-4 w-full rounded-xl bg-[#F04E5C] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-50"
                  >
                    {groupBusy === 'create' ? 'Creating...' : 'Create shareable group'}
                  </button>
                </form>

                <form onSubmit={handleLoadGroup} className="rounded-2xl border border-[#EFE3DA] bg-white p-5 shadow-xs">
                  <label className="block text-sm font-semibold text-[#1F1D1B]">Join by code or invite link</label>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      placeholder="ABC123 or invite URL"
                      className="flex-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 font-mono text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={groupBusy === 'join'}
                      className="rounded-xl border border-[#DFCDC0] bg-white px-4 py-2 text-sm font-semibold text-[#1F1D1B] transition-colors hover:border-[#F04E5C] hover:bg-[#FFF0F2] hover:text-[#DC3C4A] disabled:opacity-50"
                    >
                      {groupBusy === 'join' ? '...' : 'Join'}
                    </button>
                  </div>
                </form>

                {groups.length > 0 && (
                  <div className="divide-y divide-[#EFE3DA] overflow-hidden rounded-2xl border border-[#EFE3DA] bg-white shadow-xs">
                    <div className="bg-[#FFF9F2] px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#7A6F69]">
                      Your groups ({groups.length})
                    </div>
                    {groups.map((g) => (
                      <button
                        key={g.code}
                        type="button"
                        onClick={() => {
                          setActiveGroup(g);
                          setGroupPreview(null);
                          if (g.restaurant_id) setSelectedRestId(g.restaurant_id);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs transition-colors hover:bg-[#FFF0F2]/60 ${
                          activeGroup?.code === g.code ? 'bg-[#FFF0F2] text-[#DC3C4A]' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-[#1F1D1B]">{g.title}</p>
                          <p className="mt-0.5 text-[10px] text-[#7A6F69]">
                            {g.members.length} member{g.members.length !== 1 ? 's' : ''} · {g.status}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-[#7A6F69]">{g.code}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-8">
                {activeGroup ? (
                  (() => {
                    const isOrganiser = activeGroup.host_user_id === user.id;
                    const isMutable = activeGroup.status === 'OPEN' && !activeGroup.is_expired;
                    const inviteUrl = `${window.location.origin}${activeGroup.invite_path}`;
                    const statusBadgeClass =
                      activeGroup.status === 'ORDERED'
                        ? 'bg-[#ECF9F2] text-[#15803D] border-[#BCE2CB]'
                        : activeGroup.status === 'OPEN' && !activeGroup.is_expired
                          ? 'bg-[#FFF2E6] text-[#C2410C] border-[#FCD9BD]'
                          : 'bg-[#FEF2F2] text-[#B42318] border-[#F5C2C7]';

                    return (
                      <div className="space-y-5 rounded-2xl border border-[#EFE3DA] bg-white p-6 shadow-xs">
                        {/* Header */}
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFE3DA] pb-4">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}>
                                {activeGroup.status}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF0F2] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#DC3C4A]">
                                {activeGroup.code}
                              </span>
                              {isMutable && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-semibold ${
                                    liveConnected ? 'bg-[#ECF9F2] text-[#15803D]' : 'bg-[#F9F2EC] text-[#7A6F69]'
                                  }`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${liveConnected ? 'bg-[#15803D]' : 'bg-[#9A8E86]'}`} />
                                  {liveConnected ? 'Live synced' : 'Reconnecting'}
                                </span>
                              )}
                              <span className="text-[10px] text-[#7A6F69]">
                                v{activeGroup.version} · Expires{' '}
                                {new Date(activeGroup.expires_at).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <h2 className="mt-1.5 font-display text-2xl font-semibold text-[#1F1D1B]">{activeGroup.title}</h2>
                            {activeGroup.restaurant_name && (
                              <p className="text-xs text-[#5C534E]">
                                Restaurant: <strong className="font-semibold text-[#1F1D1B]">{activeGroup.restaurant_name}</strong>
                                {activeGroup.eta_minutes > 0 ? ` · ~${activeGroup.eta_minutes} min ETA` : ''}
                              </p>
                            )}
                          </div>
                          <div className="text-right">
                            <p className="text-xl font-bold tabular-nums text-[#1F1D1B]">₹{activeGroup.total}</p>
                            <p className="text-[11px] text-[#7A6F69]">
                              {activeGroup.item_count} item{activeGroup.item_count !== 1 ? 's' : ''} · Consolidated total
                            </p>
                          </div>
                        </div>

                        {/* Shareable Invitation Link */}
                        <div className="rounded-xl border border-[#EFE3DA] bg-[#FFF9F2] p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F1D1B]">
                              <Link2 className="h-3.5 w-3.5 text-[#F04E5C]" />
                              Shareable invitation link
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleCopyInvite('code')}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5C534E] hover:border-[#F04E5C] hover:text-[#DC3C4A]"
                              >
                                {copiedKey === 'code' ? <Check className="h-3 w-3 text-[#15803D]" /> : <Copy className="h-3 w-3" />}
                                Copy code
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopyInvite('link')}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#F04E5C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#DC3C4A]"
                              >
                                {copiedKey === 'link' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                {copiedKey === 'link' ? 'Copied!' : 'Copy invite link'}
                              </button>
                              {isOrganiser && isMutable && (
                                <button
                                  type="button"
                                  disabled={groupBusy === 'regen'}
                                  onClick={() => void handleRegenerateInvite()}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5C534E] hover:border-[#F04E5C] hover:text-[#DC3C4A]"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  New link
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="mt-2 truncate rounded-lg border border-[#EFE3DA] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#5C534E]">
                            {inviteUrl}
                          </p>
                        </div>

                        {/* Members roster */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#7A6F69]">
                              Members ({activeGroup.members.length})
                            </h3>
                            <div className="flex items-center gap-2">
                              {!isOrganiser && isMutable && (
                                <button
                                  type="button"
                                  disabled={groupBusy === 'leave'}
                                  onClick={() => void handleLeaveGroup()}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#EFE3DA] px-2.5 py-1 text-[11px] font-medium text-[#5C534E] hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B42318]"
                                >
                                  <LogOut className="h-3 w-3" /> Leave group
                                </button>
                              )}
                              {isOrganiser && isMutable && (
                                <button
                                  type="button"
                                  disabled={groupBusy === 'cancel'}
                                  onClick={() => void handleCancelGroup()}
                                  className="rounded-lg border border-[#EFE3DA] px-2.5 py-1 text-[11px] font-medium text-[#5C534E] hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B42318]"
                                >
                                  Cancel group
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {activeGroup.members.map((m) => (
                              <span
                                key={m.user_id}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                                  m.role === 'organiser'
                                    ? 'border-[#FCD9BD] bg-[#FFF2E6] text-[#C2410C]'
                                    : 'border-[#EFE3DA] bg-[#FFFBF7] text-[#1F1D1B]'
                                }`}
                              >
                                {m.role === 'organiser' && <Crown className="h-3 w-3" />}
                                {m.display_name}
                                {m.user_id === user.id ? ' (you)' : ''}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Ordered / Closed Banner */}
                        {activeGroup.status === 'ORDERED' && activeGroup.order_id && (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BCE2CB] bg-[#ECF9F2] p-4">
                            <div>
                              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D]">
                                <CheckCircle2 className="h-4 w-4" />
                                Group order placed!
                              </p>
                              <p className="mt-0.5 text-xs text-[#15803D]">
                                Order ID: <span className="font-mono font-semibold">{activeGroup.order_id}</span>
                              </p>
                            </div>
                            {isOrganiser && (
                              <button
                                type="button"
                                onClick={() => setTab('orders')}
                                className="rounded-xl bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#116932]"
                              >
                                Track in My orders
                              </button>
                            )}
                          </div>
                        )}

                        {/* Menu browser (only when OPEN & unexpired) */}
                        {isMutable && (
                          <div className="space-y-3 border-t border-[#EFE3DA] pt-4">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                              <div className="rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2">
                                <p className="text-[10px] font-medium uppercase tracking-wide text-[#7A6F69]">Adding as</p>
                                <p className="truncate text-xs font-semibold text-[#1F1D1B]">{user.name}</p>
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-[#5C534E]">Quantity per add</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={qtyInput}
                                  onChange={(e) => setQtyInput(Number(e.target.value))}
                                  className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-1.5 text-xs tabular-nums text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-[#5C534E]">Menu</label>
                                <select
                                  value={activeGroup.restaurant_id ?? selectedRestId}
                                  disabled={Boolean(activeGroup.restaurant_id)}
                                  onChange={(e) => setSelectedRestId(e.target.value)}
                                  className="mt-1 w-full rounded-xl border border-[#EFE3DA] bg-white px-3 py-1.5 text-xs disabled:bg-[#F9F2EC]"
                                >
                                  {cityRestaurants.map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="relative">
                              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A6F69]" />
                              <input
                                type="text"
                                value={menuSearch}
                                onChange={(e) => setMenuSearch(e.target.value)}
                                placeholder="Search dishes on this menu..."
                                className="w-full rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] py-2 pl-9 pr-3 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                              />
                            </div>

                            <div className="thin-scroll max-h-60 divide-y divide-[#EFE3DA] overflow-y-auto rounded-xl border border-[#EFE3DA]">
                              {loadingMenu ? (
                                <p className="p-4 text-center text-xs text-[#7A6F69]">Loading restaurant menu...</p>
                              ) : menuDishes.length === 0 ? (
                                <p className="p-4 text-center text-xs text-[#7A6F69]">
                                  Select a restaurant to browse dishes.
                                </p>
                              ) : (
                                menuDishes.slice(0, 20).map((d) => (
                                  <div key={d.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-[#FFFBF7]">
                                    <DishThumbnail
                                      dishName={d.name}
                                      dishId={d.id}
                                      cuisine={activeGroup.restaurant_cuisine ?? d.restaurant_cuisine}
                                      className="h-11 w-11 rounded-lg"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-[#1F1D1B]">{d.name}</p>
                                      <p className="text-[11px] text-[#7A6F69]">
                                        <span className={d.veg_type === 'veg' ? 'font-medium text-[#15803D]' : ''}>
                                          {dietShortLabel(d.veg_type, d.jain_friendly)}
                                        </span>{' '}
                                        · ₹{d.price}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={groupBusy === `add:${d.id}`}
                                      onClick={() => void handleAddDishToGroup(d)}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#F04E5C] bg-[#FFF0F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#DC3C4A] transition-colors hover:bg-[#F04E5C] hover:text-white disabled:opacity-50"
                                    >
                                      <Plus className="h-3 w-3" /> Add ×{Math.max(1, Math.min(20, Math.floor(qtyInput) || 1))}
                                    </button>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        )}

                        {/* Current group cart items with ownership controls */}
                        <div className="border-t border-[#EFE3DA] pt-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#7A6F69]">
                            Shared cart ({activeGroup.items.length} line{activeGroup.items.length !== 1 ? 's' : ''})
                          </h3>
                          <div className="mt-2 divide-y divide-[#EFE3DA]">
                            {activeGroup.items.length === 0 ? (
                              <p className="py-5 text-center text-xs text-[#7A6F69]">
                                No items added yet. Pick dishes from the menu above.
                              </p>
                            ) : (
                              activeGroup.items.map((it) => {
                                const canEdit = isMutable && (isOrganiser || it.user_id === user.id);
                                return (
                                  <div key={it.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                      <DishThumbnail
                                        dishName={it.dish_name}
                                        dishId={it.dish_id}
                                        cuisine={it.restaurant_cuisine ?? activeGroup.restaurant_cuisine}
                                        className="h-10 w-10 rounded-lg"
                                      />
                                      <div className="min-w-0">
                                        <p className="truncate font-semibold text-[#1F1D1B]">
                                          {it.display_name ?? it.dish_name}
                                        </p>
                                        <p className="text-xs text-[#7A6F69]">
                                          Added by{' '}
                                          <strong className="font-semibold text-[#5C534E]">
                                            {it.contributor_name}
                                            {it.user_id === user.id ? ' (you)' : ''}
                                          </strong>{' '}
                                          · ₹{it.price} each
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      {canEdit ? (
                                        <div className="inline-flex items-center rounded-lg bg-[#F04E5C] text-white shadow-xs">
                                          <button
                                            type="button"
                                            disabled={groupBusy === `item:${it.id}`}
                                            onClick={() => void handleUpdateGroupItemQty(it.id, it.quantity - 1)}
                                            aria-label={`Decrease quantity of ${it.dish_name}`}
                                            className="px-2 py-1 hover:bg-[#DC3C4A] rounded-l-lg disabled:opacity-50"
                                          >
                                            <Minus className="h-3 w-3" />
                                          </button>
                                          <span className="min-w-[24px] text-center text-xs font-bold tabular-nums">
                                            {it.quantity}
                                          </span>
                                          <button
                                            type="button"
                                            disabled={groupBusy === `item:${it.id}` || it.quantity >= 20}
                                            onClick={() => void handleUpdateGroupItemQty(it.id, it.quantity + 1)}
                                            aria-label={`Increase quantity of ${it.dish_name}`}
                                            className="px-2 py-1 hover:bg-[#DC3C4A] rounded-r-lg disabled:opacity-50"
                                          >
                                            <Plus className="h-3 w-3" />
                                          </button>
                                        </div>
                                      ) : (
                                        <span className="rounded-lg bg-[#F9F2EC] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#5C534E]">
                                          ×{it.quantity}
                                        </span>
                                      )}
                                      <span className="w-16 text-right tabular-nums font-semibold text-[#1F1D1B]">
                                        ₹{it.line_total}
                                      </span>
                                      {canEdit && (
                                        <button
                                          type="button"
                                          disabled={groupBusy === `item:${it.id}`}
                                          onClick={() => void handleRemoveGroupItem(it.id)}
                                          aria-label={`Remove ${it.dish_name}`}
                                          className="rounded-lg p-1 text-[#7A6F69] transition-colors hover:bg-[#FEF2F2] hover:text-[#B42318]"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>

                        {/* Individual contributions & consolidated totals */}
                        {activeGroup.items.length > 0 && (
                          <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#EFE3DA] bg-[#FFF2E6]/50 p-4 md:grid-cols-2">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-[#7A6F69]">
                                Individual contributions (fair split)
                              </p>
                              <div className="mt-2 space-y-1.5 text-xs">
                                {activeGroup.member_contributions
                                  .filter((c) => c.item_count > 0)
                                  .map((c) => (
                                    <div key={c.user_id} className="rounded-lg border border-[#EFE3DA] bg-white px-3 py-2">
                                      <div className="flex items-center justify-between font-semibold text-[#1F1D1B]">
                                        <span>
                                          {c.display_name}
                                          {c.user_id === user.id ? ' (you)' : ''}
                                        </span>
                                        <span className="tabular-nums text-[#DC3C4A]">₹{c.total_due}</span>
                                      </div>
                                      <p className="mt-0.5 text-[11px] tabular-nums text-[#7A6F69]">
                                        Items ₹{c.subtotal} · Pkg ₹{c.packaging_share} · Del ₹{c.delivery_share} · GST ₹{c.tax_share}
                                      </p>
                                    </div>
                                  ))}
                              </div>
                            </div>
                            <div className="flex flex-col justify-between rounded-lg border border-[#EFE3DA] bg-white p-3 text-xs">
                              <div className="space-y-1.5 text-[#5C534E]">
                                <div className="flex justify-between tabular-nums">
                                  <span>Items subtotal</span>
                                  <span>₹{activeGroup.subtotal}</span>
                                </div>
                                <div className="flex justify-between tabular-nums">
                                  <span>Packaging fee</span>
                                  <span>₹{activeGroup.packaging_fee}</span>
                                </div>
                                <div className="flex justify-between tabular-nums">
                                  <span>Delivery fee</span>
                                  <span>₹{activeGroup.delivery_fee}</span>
                                </div>
                                <div className="flex justify-between tabular-nums">
                                  <span>Taxes (GST 5%)</span>
                                  <span>₹{activeGroup.taxes}</span>
                                </div>
                              </div>
                              <div className="mt-3 flex items-center justify-between rounded-lg bg-[#FFF0F2] px-3 py-2 text-sm font-bold text-[#DC3C4A] tabular-nums">
                                <span>Consolidated Total</span>
                                <span>₹{activeGroup.total}</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Organiser Review & Explicit Confirmation */}
                        {isMutable && activeGroup.items.length > 0 && (
                          <div className="space-y-3 border-t border-[#EFE3DA] pt-4">
                            {isOrganiser ? (
                              <>
                                {!groupPreview ? (
                                  <div className="flex flex-col gap-2 sm:flex-row">
                                    <input
                                      type="text"
                                      value={groupDeliveryAddr}
                                      onChange={(e) => setGroupDeliveryAddr(e.target.value)}
                                      placeholder={`Delivery address in ${city}`}
                                      className="flex-1 rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-3 py-2 text-xs text-[#1F1D1B] focus:border-[#F04E5C] focus:bg-white focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={groupBusy === 'preview'}
                                      onClick={() => void handlePreviewGroupOrder()}
                                      className="rounded-xl bg-[#F04E5C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#DC3C4A] disabled:opacity-50"
                                    >
                                      {groupBusy === 'preview' ? 'Preparing review...' : 'Review complete order'}
                                    </button>
                                  </div>
                                ) : (
                                  <div className="space-y-3 rounded-2xl border border-[#BCE2CB] bg-[#ECF9F2] p-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D]">
                                        <ShieldCheck className="h-4 w-4" />
                                        Final organiser review ready
                                      </p>
                                      <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
                                        {groupPreview.confirmation_id}
                                      </span>
                                    </div>
                                    <p className="text-xs text-[#15803D]">
                                      Delivering to <strong>{groupPreview.delivery_address}</strong> ({groupPreview.city}) ·{' '}
                                      {groupPreview.group.item_count} item(s) across{' '}
                                      {groupPreview.group.member_contributions.filter((c) => c.item_count > 0).length} contributor(s) ·{' '}
                                      Grand total <strong>₹{groupPreview.group.total}</strong>
                                    </p>
                                    {groupPreview.requires_high_value_confirm && (
                                      <label className="flex items-start gap-2 rounded-lg border border-[#F3D8A8] bg-[#FFF9E5] p-2.5 text-xs text-[#8A4B08]">
                                        <input
                                          type="checkbox"
                                          checked={confirmHighValue}
                                          onChange={(e) => setConfirmHighValue(e.target.checked)}
                                          className="mt-0.5 accent-[#C2410C]"
                                        />
                                        <span>
                                          I explicitly confirm placing this high-value group order above ₹{groupPreview.high_value_threshold} (₹{groupPreview.group.total}).
                                        </span>
                                      </label>
                                    )}
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={groupBusy === 'place'}
                                        onClick={() => void handleConfirmPlaceGroupOrder()}
                                        className="flex-1 rounded-xl bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#116932] disabled:opacity-50"
                                      >
                                        {groupBusy === 'place'
                                          ? 'Placing group order...'
                                          : `Confirm & Place Group Order · ₹${groupPreview.group.total}`}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setGroupPreview(null)}
                                        className="rounded-xl border border-[#BCE2CB] bg-white px-4 py-2.5 text-xs font-semibold text-[#15803D] hover:bg-[#FFFBF7]"
                                      >
                                        Back
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : (
                              <p className="rounded-xl border border-[#EFE3DA] bg-[#FFFBF7] px-4 py-3 text-center text-xs text-[#5C534E]">
                                Waiting for organiser <strong>{activeGroup.organiser_name}</strong> to review and confirm the final group order.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div className="rounded-2xl border border-[#EFE3DA] bg-white p-10 text-center text-sm text-[#7A6F69] shadow-xs">
                    Create a group order or paste a shareable invitation link/code to order together in real time.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
