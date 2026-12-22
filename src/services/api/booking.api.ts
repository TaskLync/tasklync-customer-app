import { createMMKV } from 'react-native-mmkv';
import { apiClient } from './client';
import { workerApi } from './worker.api';
import { localStorage } from '../storage/local.storage';
import { useAuthStore } from '../../store/auth.store';
import { useCartStore } from '../../store/cart.store';
import { formatCategoryName } from '../../utils/formatters';
import { isValidUUID } from '../../utils/uuid';
import { isValidCoordinate } from '../../utils/locationUtils';

/** Booking job site from any response shape; undefined (not a guessed point) when absent/invalid. */
function normalizeJobSite(b: any): { lat: number; lng: number } | undefined {
  const src = b?.job_site_location ?? b?.jobSiteLocation;
  const latRaw = src?.lat ?? src?.latitude ?? src?.y ?? b?.latitude ?? b?.lat;
  const lngRaw = src?.lng ?? src?.longitude ?? src?.x ?? b?.longitude ?? b?.lng;
  const point = { lat: Number(latRaw), lng: Number(lngRaw) };
  return isValidCoordinate(point) ? point : undefined;
}
import { normalizeDiscountFields, toNumber } from '../../utils/offers';
import { normalizeFeeFields } from '../../utils/feeDisplay';

import {
  BookingStatus,
  CreateBookingPayload,
  BookingDetails,
  ListBookingsParams,
  ListBookingsResponse,
  BookingTrackData,
  CancelBookingData,
  ConfirmCompletionData,
  DisputeDetails,
  OpenDisputePayload,
  ApiEnvelope,
  VerificationOtpData,
  VerificationQrData,
} from '../../types/booking.types';

/**
 * Validates whether a worker name is a generic placeholder rather than a real name
 */
export function isGenericWorkerName(name?: string | null): boolean {
  if (!name || !name.trim()) return true;
  const lower = name.trim().toLowerCase();
  return (
    lower === 'assigned professional' ||
    lower === 'service professional' ||
    lower === 'worker' ||
    lower === 'assigned worker' ||
    lower === 'unknown worker' ||
    lower === 'professional' ||
    lower === 'selected professional' ||
    lower === 'service worker' ||
    lower === 'selected worker' ||
    lower === 'new worker'
  );
}

/**
 * Exhaustively extracts worker details from any backend response shape
 */
export function extractWorkerDetailsFromPayload(raw: any, local?: Partial<BookingDetails>, cartWorker?: any) {
  const worker_id =
    raw.worker_id ||
    raw.workerId ||
    raw.worker?.id ||
    raw.worker?._id ||
    raw.provider?.id ||
    raw.provider_id ||
    raw.assigned_worker?.id ||
    raw.assigned_worker_id ||
    raw.assignedWorkerId ||
    raw.assignedWorker?.id ||
    local?.worker_id ||
    '';

  const candidateNames = [
    raw.worker_name,
    raw.workerName,
    raw.worker_full_name,
    raw.workerFullName,
    raw.worker?.name,
    raw.worker?.full_name,
    raw.worker?.fullName,
    raw.worker?.user?.name,
    raw.worker?.user?.full_name,
    raw.worker?.user?.fullName,
    raw.worker?.profile?.name,
    raw.worker?.profile?.full_name,
    raw.provider?.name,
    raw.provider?.full_name,
    raw.provider?.user?.name,
    raw.assigned_worker?.name,
    raw.assigned_worker?.full_name,
    raw.assignedWorker?.name,
    raw.assignedWorker?.full_name,
    raw.professional?.name,
    cartWorker?.id === worker_id ? cartWorker?.name : undefined,
    local?.worker_name,
  ];

  let worker_name: string | undefined = candidateNames.find((n) => typeof n === 'string' && !isGenericWorkerName(n));
  if (!worker_name) {
    worker_name = candidateNames.find((n) => typeof n === 'string' && Boolean(n.trim()));
  }

  const candidateAvatars = [
    raw.worker_avatar_url,
    raw.workerAvatarUrl,
    raw.worker_avatar,
    raw.workerAvatar,
    raw.worker_photo,
    raw.worker_photo_url,
    raw.workerPhotoUrl,
    raw.worker_image,
    raw.worker?.avatar_url,
    raw.worker?.avatarUrl,
    raw.worker?.avatar,
    raw.worker?.photo_url,
    raw.worker?.photoUrl,
    raw.worker?.profile_picture,
    raw.worker?.profilePicture,
    raw.worker?.image,
    raw.worker?.user?.avatar_url,
    raw.worker?.user?.avatarUrl,
    raw.worker?.user?.avatar,
    raw.worker?.profile?.avatar_url,
    raw.worker?.profile?.avatarUrl,
    raw.provider?.avatar_url,
    raw.provider?.avatarUrl,
    raw.provider?.avatar,
    raw.provider?.photo_url,
    raw.assigned_worker?.avatar_url,
    raw.assigned_worker?.avatar,
    raw.assignedWorker?.avatar_url,
    cartWorker?.id === worker_id ? (cartWorker as any)?.avatarUrl || (cartWorker as any)?.avatar : undefined,
    local?.worker_avatar_url,
  ];

  const worker_avatar_url: string | undefined = candidateAvatars.find((a) => typeof a === 'string' && a.trim().length > 0);

  const candidatePhones = [
    raw.worker_phone,
    raw.workerPhone,
    raw.worker_phone_number,
    raw.worker?.phone,
    raw.worker?.phone_number,
    raw.worker?.phoneNumber,
    raw.worker?.user?.phone,
    raw.provider?.phone,
    raw.provider?.phoneNumber,
    local?.worker_phone,
  ];
  const worker_phone: string | undefined = candidatePhones.find((p) => typeof p === 'string' && p.trim().length > 0);

  const candidateCategories = [
    raw.category_name,
    raw.categoryName,
    raw.worker?.category,
    raw.worker?.category_name,
    raw.worker?.skills?.[0]?.categoryName,
    raw.provider?.category,
    cartWorker?.id === worker_id ? cartWorker?.category : undefined,
    local?.category_name,
  ];
  const category_name: string | undefined = candidateCategories.find((c) => typeof c === 'string' && c.trim().length > 0);

  // ── Company / Agency & Technician Extraction ──
  const is_company = Boolean(
    raw.is_company ||
    raw.isCompany ||
    raw.provider_type === 'COMPANY' ||
    raw.providerType === 'COMPANY' ||
    raw.provider?.type === 'COMPANY' ||
    raw.worker?.provider_type === 'COMPANY' ||
    raw.worker?.isCompany ||
    (cartWorker?.id === worker_id && (cartWorker as any)?.isCompany) ||
    local?.is_company
  );

  const provider_type: 'INDIVIDUAL' | 'COMPANY' = is_company ? 'COMPANY' : 'INDIVIDUAL';

  const candidateProviderNames = [
    raw.provider_name,
    raw.providerName,
    raw.business_name,
    raw.businessName,
    raw.provider?.name,
    raw.provider?.business_name,
    raw.worker?.business_name,
    raw.worker?.businessName,
    (cartWorker?.id === worker_id && (cartWorker as any)?.businessName) ? (cartWorker as any).businessName : undefined,
    local?.provider_name,
  ];
  const provider_name: string | undefined = candidateProviderNames.find((n) => typeof n === 'string' && Boolean(n.trim()));

  const candidateProviderAvatars = [
    raw.provider_avatar_url,
    raw.providerAvatarUrl,
    raw.provider?.avatar_url,
    raw.provider?.avatarUrl,
    raw.worker?.cover_image_url,
    raw.worker?.coverImageUrl,
    local?.provider_avatar_url,
  ];
  const provider_avatar_url: string | undefined = candidateProviderAvatars.find((a) => typeof a === 'string' && Boolean(a.trim()));

  const candidateAssigneeNames = [
    typeof raw.assigned_worker_name === 'string' ? raw.assigned_worker_name : undefined,
    typeof raw.assignedWorkerName === 'string' ? raw.assignedWorkerName : undefined,
    typeof raw.assignee === 'string' ? raw.assignee : undefined,
    typeof raw.assignee?.name === 'string' ? raw.assignee.name : undefined,
    typeof raw.assignee?.full_name === 'string' ? raw.assignee.full_name : undefined,
    typeof raw.assignee?.user?.name === 'string' ? raw.assignee.user.name : undefined,
    typeof raw.assigned_worker === 'string' ? raw.assigned_worker : undefined,
    typeof raw.assigned_worker?.name === 'string' ? raw.assigned_worker.name : undefined,
    typeof raw.assigned_worker?.full_name === 'string' ? raw.assigned_worker.full_name : undefined,
    typeof raw.assignedWorker?.name === 'string' ? raw.assignedWorker.name : undefined,
    typeof raw.assigned_technician?.name === 'string' ? raw.assigned_technician.name : undefined,
    typeof raw.technician?.name === 'string' ? raw.technician.name : undefined,
    typeof raw.assignee_name === 'string' ? raw.assignee_name : undefined,
    typeof raw.assigneeName === 'string' ? raw.assigneeName : undefined,
    local?.assigned_worker_name,
  ];
  const assigned_worker_name: string | undefined = candidateAssigneeNames.find(
    (n) => typeof n === 'string' && Boolean(n.trim()) && !isGenericWorkerName(n)
  );

  const candidateAssigneePhones = [
    typeof raw.assigned_worker_phone === 'string' ? raw.assigned_worker_phone : undefined,
    typeof raw.assignedWorkerPhone === 'string' ? raw.assignedWorkerPhone : undefined,
    typeof raw.assignee?.phone === 'string' ? raw.assignee.phone : undefined,
    typeof raw.assignee?.phone_number === 'string' ? raw.assignee.phone_number : undefined,
    typeof raw.assignee?.phoneNumber === 'string' ? raw.assignee.phoneNumber : undefined,
    typeof raw.assigned_worker?.phone === 'string' ? raw.assigned_worker.phone : undefined,
    typeof raw.assignedWorker?.phone === 'string' ? raw.assignedWorker.phone : undefined,
    typeof raw.assigned_technician?.phone === 'string' ? raw.assigned_technician.phone : undefined,
    typeof raw.technician?.phone === 'string' ? raw.technician.phone : undefined,
    typeof raw.assignee_phone === 'string' ? raw.assignee_phone : undefined,
    typeof raw.assigneePhone === 'string' ? raw.assigneePhone : undefined,
    local?.assigned_worker_phone,
  ];
  const assigned_worker_phone: string | undefined = candidateAssigneePhones.find(
    (p) => typeof p === 'string' && Boolean(p.trim())
  );

  const assignee = raw.assignee || (assigned_worker_name ? { name: assigned_worker_name, phone: assigned_worker_phone ?? null } : local?.assignee);

  return {
    worker_id,
    worker_name,
    worker_avatar_url,
    worker_phone,
    category_name,
    provider_type,
    provider_name,
    provider_avatar_url,
    is_company,
    assigned_worker_name,
    assigned_worker_phone,
    assignee,
  };
}

// Persistent MMKV storage for offline resilience and local booking caching
const bookingsStorage = createMMKV({ id: 'tasklync_bookings_storage' });
const BOOKINGS_KEY = 'user_bookings_list';
const DISPUTES_KEY = 'user_disputes_map';

/**
 * Retrieves a locally saved genuine dispute record for a booking (if one was opened)
 */
export function getPersistedDispute(bookingId: string): DisputeDetails | null {
  try {
    const raw = bookingsStorage.getString(DISPUTES_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const dispute = map[bookingId];
    if (dispute && dispute.id && dispute.status) {
      return dispute;
    }
    return null;
  } catch (_e) {
    return null;
  }
}

/**
 * Saves a genuine dispute record in MMKV persistent storage
 */
export function savePersistedDispute(dispute: DisputeDetails): void {
  try {
    if (!dispute || !dispute.booking_id) return;
    const raw = bookingsStorage.getString(DISPUTES_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[dispute.booking_id] = dispute;
    bookingsStorage.set(DISPUTES_KEY, JSON.stringify(map));
  } catch (_e) {
    // MMKV fallback safe
  }
}

/**
 * Removes a dispute record from persistent storage (e.g. if server confirmed 404)
 */
export function removePersistedDispute(bookingId: string): void {
  try {
    const raw = bookingsStorage.getString(DISPUTES_KEY);
    if (!raw) return;
    const map = JSON.parse(raw);
    if (map[bookingId]) {
      delete map[bookingId];
      bookingsStorage.set(DISPUTES_KEY, JSON.stringify(map));
    }
  } catch (_e) {
    // MMKV safe
  }
}

/**
 * Purges any fake / locally generated phantom bookings from MMKV persistent storage
 */
export function purgeFakeBookings(): void {
  try {
    const raw = bookingsStorage.getString(BOOKINGS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      bookingsStorage.remove(BOOKINGS_KEY);
      return;
    }
    const realOnly = parsed.filter((b: any) => {
      if (!b || !b.id) return false;
      if (typeof b.id === 'string' && (b.id.startsWith('b-') || b.id.startsWith('TL-'))) {
        return false;
      }
      return true;
    });
    bookingsStorage.set(BOOKINGS_KEY, JSON.stringify(realOnly));
  } catch (_e) {
    bookingsStorage.remove(BOOKINGS_KEY);
  }
}

// Automatically clean any legacy fake bookings on module load
purgeFakeBookings();

/**
 * Reads all stored bookings from MMKV persistent storage (real bookings only)
 */
export function getPersistedBookings(): BookingDetails[] {
  try {
    const raw = bookingsStorage.getString(BOOKINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Strict guard: Never return fake bookings with local generator IDs
    return parsed.filter((b) => b && b.id && !b.id.startsWith('b-') && !b.id.startsWith('TL-'));
  } catch (_e) {
    return [];
  }
}

/**
 * Saves/upserts a single confirmed server booking in MMKV persistent storage
 */
export function savePersistedBooking(booking: BookingDetails): void {
  if (!booking || !booking.id) return;
  // Guard: Never save fake / unconfirmed bookings to persistent storage
  if (booking.id.startsWith('b-') || booking.id.startsWith('TL-')) {
    return;
  }
  try {
    const existing = getPersistedBookings();
    const index = existing.findIndex((b) => b.id === booking.id);
    if (index >= 0) {
      existing[index] = { ...existing[index], ...booking };
    } else {
      existing.unshift(booking);
    }
    bookingsStorage.set(BOOKINGS_KEY, JSON.stringify(existing));
  } catch (_e) {
    // MMKV fallback safe
  }
}

/**
 * Syncs and saves an array of real remote bookings into MMKV persistent storage.
 * The server is the authoritative source of truth.
 */
export function syncPersistedBookings(remoteBookings: BookingDetails[]): BookingDetails[] {
  try {
    // Retain only valid remote bookings returned from the server
    const validRemote = remoteBookings.filter(
      (b) => b && b.id && !b.id.startsWith('b-') && !b.id.startsWith('TL-')
    );
    bookingsStorage.set(BOOKINGS_KEY, JSON.stringify(validRemote));
    return validRemote;
  } catch (_e) {
    return remoteBookings;
  }
}


function getLocalList(params?: ListBookingsParams): ListBookingsResponse {
  let filtered = getPersistedBookings();
  if (params?.status && params.status !== 'ALL') {
    filtered = filtered.filter((b) => b.status === params.status);
  }

  const page = params?.page || 1;
  const limit = params?.limit || 20;

  return {
    status: 'success',
    data: filtered,
    meta: {
      total: filtered.length,
      page,
      limit,
      total_pages: Math.ceil(filtered.length / limit) || 1,
      has_next: false,
      has_prev: false,
    },
  };
}

/**
 * TaskLync Booking Service Client
 * Implements Customer API Specification v2.0.0 (Port 3004 / Gateway /api/v1/bookings)
 */
export const bookingApi = {

  /**
   * GET /api/v1/bookings/stats — the signed-in customer's own statistics (server scopes it by the auth token).
   * Throws on any failure so callers never mistake an error for a real "0".
   */
  getCustomerStats: async (): Promise<{ completed_bookings: number }> => {
    const response = await apiClient.get<any>('/bookings/stats');
    const raw = response.data?.data ?? response.data;
    const n = Number(raw?.completed_bookings ?? raw?.completedBookings);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error('Invalid booking stats response');
    }
    return { completed_bookings: n };
  },

  /**
   * 6.2 Create Booking
   * POST /api/v1/bookings
   */
  createBooking: async (payload: CreateBookingPayload): Promise<BookingDetails> => {
    const token = useAuthStore.getState().accessToken;
    if (!token) {
      throw new Error('Authentication required: Please sign in to create and confirm your booking.');
    }

    const cartWorker = useCartStore.getState().worker;

    if (!isValidUUID(payload.worker_id)) {
      throw new Error('Selected worker is not valid. Please choose an active verified worker.');
    }

    // Never substitute a shared placeholder address either: the job site would be someone else's /
    // nobody's, and the worker would be routed to the wrong place (audit LOC-007).
    if (!isValidUUID(payload.address_id)) {
      throw new Error('Please confirm your address on the map before booking.');
    }

    const sanitizedPayload: CreateBookingPayload = {
      ...payload,
      // Never substitute a shared placeholder worker: it would book (and block) the wrong worker's calendar.
      worker_id: payload.worker_id,
      ...(isValidUUID(payload.service_id) ? { service_id: payload.service_id } : {}),
      address_id: payload.address_id,
    };

    // Cache cart worker profile in MMKV if present
    if (cartWorker && cartWorker.id) {
      localStorage.cacheWorkerProfile(cartWorker.id, {
        id: cartWorker.id,
        name: cartWorker.name,
        avatarUrl: cartWorker.avatarUrl,
        avgRating: cartWorker.avgRating,
        category: cartWorker.category,
      });
    }

    // Direct backend server creation - the server database is the authoritative source of truth.
    // Errors will not be swallowed into fake offline bookings.
    // Idempotency-Key = the persisted attempt id: a retry of the same booking returns the booking the server
    // already created (same id) instead of creating a second one. attempt_id stays in the body for older servers.
    const response = await apiClient.post<ApiEnvelope<BookingDetails>>(
      '/bookings',
      sanitizedPayload,
      payload.attempt_id ? { headers: { 'Idempotency-Key': payload.attempt_id } } : undefined,
    );
    const serverBooking = response.data?.data || (response.data as any);

    if (!serverBooking || !serverBooking.id || typeof serverBooking.id !== 'string' || serverBooking.id.startsWith('b-') || serverBooking.id.startsWith('TL-')) {
      throw new Error('The server did not return a valid confirmed booking.');
    }

    const workerInfo = extractWorkerDetailsFromPayload(serverBooking, undefined, cartWorker);
    let finalWorkerName = workerInfo.worker_name || (cartWorker?.id === sanitizedPayload.worker_id ? cartWorker?.name : undefined);
    let finalWorkerAvatar = workerInfo.worker_avatar_url || (cartWorker?.id === sanitizedPayload.worker_id ? cartWorker?.avatarUrl : undefined);
    let finalCategory = workerInfo.category_name || (cartWorker?.category ? formatCategoryName(cartWorker.category, 'Service', 'title') : formatCategoryName(sanitizedPayload.category_id, 'Service', 'title'));
    let finalPhone = workerInfo.worker_phone;

    const targetWorkerId = workerInfo.worker_id || sanitizedPayload.worker_id;
    if (targetWorkerId && (isGenericWorkerName(finalWorkerName) || !finalWorkerAvatar)) {
      const cached = localStorage.getCachedWorkerProfile<any>(targetWorkerId)?.data;
      if (cached?.name && !isGenericWorkerName(cached.name)) {
        finalWorkerName = cached.name;
        finalWorkerAvatar = cached.avatarUrl || cached.avatar_url || finalWorkerAvatar;
      } else {
        try {
          const profile = await workerApi.getWorkerProfile(targetWorkerId);
          if (profile?.name && !isGenericWorkerName(profile.name)) {
            finalWorkerName = profile.name;
          }
          if (profile?.avatarUrl) {
            finalWorkerAvatar = profile.avatarUrl;
          }
          if ((profile as any)?.phone || (profile as any)?.phone_number) {
            finalPhone = (profile as any).phone || (profile as any).phone_number || finalPhone;
          }
          localStorage.cacheWorkerProfile(targetWorkerId, profile);
        } catch {
          // Graceful fallback
        }
      }
    }

    const confirmedBooking: BookingDetails = {
      ...serverBooking,
      worker_id: targetWorkerId,
      worker_name: finalWorkerName,
      category_name: finalCategory,
      worker_avatar_url: finalWorkerAvatar || undefined,
      worker_phone: finalPhone || serverBooking.worker_phone,
      provider_type: workerInfo.provider_type || serverBooking.provider_type,
      provider_name: workerInfo.provider_name || serverBooking.provider_name,
      provider_avatar_url: workerInfo.provider_avatar_url || serverBooking.provider_avatar_url,
      is_company: Boolean(workerInfo.is_company ?? serverBooking.is_company),
      assigned_worker_name: workerInfo.assigned_worker_name || serverBooking.assigned_worker_name,
      assigned_worker_phone: workerInfo.assigned_worker_phone || serverBooking.assigned_worker_phone,
      assignee: workerInfo.assignee || serverBooking.assignee,
      // NUMERIC columns can arrive as strings (spec B17): the totals shown and paid must be numbers.
      ...(serverBooking.estimated_total != null ? { estimated_total: toNumber(serverBooking.estimated_total) } : {}),
      ...(serverBooking.platform_fee != null ? { platform_fee: toNumber(serverBooking.platform_fee) } : {}),
      ...normalizeDiscountFields(serverBooking),
      ...normalizeFeeFields(serverBooking),
    };

    savePersistedBooking(confirmedBooking);
    return confirmedBooking;
  },

  /**
   * 6.3 List Customer Bookings
   * GET /api/v1/bookings
   */
  listBookings: async (params?: ListBookingsParams): Promise<ListBookingsResponse> => {
    const token = useAuthStore.getState().accessToken;
    if (!token) {
      return {
        status: 'success',
        data: [],
        meta: {
          total: 0,
          page: params?.page || 1,
          limit: params?.limit || 20,
          total_pages: 0,
          has_next: false,
          has_prev: false,
        },
      };
    }

    try {
      const response = await apiClient.get<any>('/bookings', { params });
      const body = response.data;

      let rawList: any[] = [];
      if (Array.isArray(body?.data)) {
        rawList = body.data;
      } else if (Array.isArray(body?.data?.bookings)) {
        rawList = body.data.bookings;
      } else if (Array.isArray(body?.data?.items)) {
        rawList = body.data.items;
      } else if (Array.isArray(body?.bookings)) {
        rawList = body.bookings;
      } else if (Array.isArray(body)) {
        rawList = body;
      }

      // Filter strictly for valid, non-fake bookings returned from server
      const validItems = rawList.filter(
        (b) => b && b.id && typeof b.id === 'string' && !b.id.startsWith('b-') && !b.id.startsWith('TL-')
      );

      const normalizedList: BookingDetails[] = validItems.map((b: any) => {
        const workerInfo = extractWorkerDetailsFromPayload(b);
        let workerName = workerInfo.worker_name;
        let workerAvatar = workerInfo.worker_avatar_url;

        // Check local profile cache if name or avatar is missing/generic
        if (workerInfo.worker_id && (isGenericWorkerName(workerName) || !workerAvatar)) {
          const cached = localStorage.getCachedWorkerProfile<any>(workerInfo.worker_id)?.data;
          if (cached?.name && !isGenericWorkerName(cached.name)) {
            workerName = cached.name;
            workerAvatar = cached.avatarUrl || cached.avatar_url || workerAvatar;
          }
        }

        return {
          id: b.id,
          user_id: b.user_id || b.customerId || '',
          worker_id: workerInfo.worker_id,
          category_id: b.category_id || b.categoryId || 'service',
          service_id: b.service_id || b.serviceId || '',
          service_type: b.service_type || 'ONE_TIME',
          status: ((b.status || 'PENDING') as string).toUpperCase() as BookingStatus,
          scheduled_at: b.scheduled_at || b.scheduledAt || new Date().toISOString(),
          duration_hours: Number(b.duration_hours || b.durationHours || 2),
          expires_at: b.expires_at || b.expiresAt || new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          address_id: b.address_id || b.addressId || '',
          address_text: b.address_text || b.addressText || b.address || '',
          // Missing coordinates stay missing — never a fabricated city-centre point on the map.
          job_site_location: normalizeJobSite(b),
          address_instructions: b.address_instructions ?? null,
          base_price: Number(b.base_price ?? b.basePrice ?? b.estimated_total ?? 0),
          demand_multiplier: Number(b.demand_multiplier || 1),
          time_of_day_multiplier: Number(b.time_of_day_multiplier || 1),
          estimated_total: Number(b.estimated_total ?? b.total_amount ?? b.totalAmount ?? b.price ?? b.base_price ?? 0),
          platform_fee: Number(b.platform_fee || b.platformFee || 0),
          worker_amount: Number(b.worker_amount || b.workerAmount || 0),
          currency: b.currency || 'PKR',
          price_type: b.price_type || 'fixed',
          is_payment_confirmed: Boolean(b.is_payment_confirmed ?? b.isPaymentConfirmed),
          description: b.description || b.notes || '',
          created_at: b.created_at || b.createdAt || new Date().toISOString(),
          worker_name: workerName,
          category_name: workerInfo.category_name || (b.category_id ? formatCategoryName(b.category_id, 'Service', 'title') : undefined),
          service_name: b.service_name || b.serviceName || null,
          worker_avatar_url: workerAvatar,
          worker_phone: workerInfo.worker_phone,
          provider_type: workerInfo.provider_type || b.provider_type,
          provider_name: workerInfo.provider_name || b.provider_name,
          provider_avatar_url: workerInfo.provider_avatar_url || b.provider_avatar_url,
          is_company: Boolean(workerInfo.is_company ?? b.is_company),
          assigned_worker_name: workerInfo.assigned_worker_name || b.assigned_worker_name,
          assigned_worker_phone: workerInfo.assigned_worker_phone || b.assigned_worker_phone,
          assignee: workerInfo.assignee || b.assignee,
          ...normalizeDiscountFields(b),
          ...normalizeFeeFields(b),
        };
      });

      // Remote server list is the authoritative truth: overwrite cache with valid items
      const synced = syncPersistedBookings(normalizedList);
      const filtered = params?.status && params.status !== 'ALL'
        ? synced.filter((b) => b.status === params.status)
        : synced;

      return {
        status: 'success',
        data: filtered,
        meta: {
          total: filtered.length,
          page: params?.page || 1,
          limit: params?.limit || 50,
          total_pages: Math.ceil(filtered.length / (params?.limit || 50)) || 1,
          has_next: false,
          has_prev: false,
        },
      };
    } catch (_error) {
      // Offline fallback: Return only confirmed real bookings previously stored in MMKV
      return getLocalList(params);
    }
  },

  /**
   * 6.4 Get Booking Details
   * GET /api/v1/bookings/:id
   */
  getBookingDetails: async (id: string): Promise<BookingDetails> => {
    // Strictly reject fake locally generated IDs
    if (!id || id.startsWith('b-') || id.startsWith('TL-')) {
      throw new Error('Booking not found');
    }

    const local = getPersistedBookings().find((b) => b.id === id);

    const token = useAuthStore.getState().accessToken;
    if (!token) {
      if (local) {
        if (local.worker_id && (isGenericWorkerName(local.worker_name) || !local.worker_avatar_url)) {
          const cachedProfile = localStorage.getCachedWorkerProfile<any>(local.worker_id)?.data;
          if (cachedProfile?.name && !isGenericWorkerName(cachedProfile.name)) {
            local.worker_name = cachedProfile.name;
            local.worker_avatar_url = cachedProfile.avatarUrl || cachedProfile.avatar_url || local.worker_avatar_url;
          }
        }
        return local;
      }
      throw new Error('Booking not found');
    }

    try {
      const response = await apiClient.get<any>(`/bookings/${id}`);
      const raw = response.data?.data || response.data;
      if (raw && raw.id) {
        const cartWorker = useCartStore.getState().worker;
        const workerInfo = extractWorkerDetailsFromPayload(raw, local, cartWorker);

        const normalized: BookingDetails = {
          id: raw.id,
          user_id: raw.user_id || raw.customerId || '',
          worker_id: workerInfo.worker_id,
          category_id: raw.category_id || raw.categoryId || 'service',
          service_id: raw.service_id || raw.serviceId || '',
          service_type: raw.service_type || 'ONE_TIME',
          status: ((raw.status || 'PENDING') as string).toUpperCase() as BookingStatus,
          scheduled_at: raw.scheduled_at || raw.scheduledAt || new Date().toISOString(),
          duration_hours: Number(raw.duration_hours || raw.durationHours || 2),
          expires_at: raw.expires_at || raw.expiresAt || new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          address_id: raw.address_id || raw.addressId || '',
          address_text: raw.address_text || raw.addressText || raw.address || '',
          job_site_location: normalizeJobSite(raw),
          address_instructions: raw.address_instructions ?? null,
          base_price: Number(raw.base_price ?? raw.basePrice ?? raw.estimated_total ?? 0),
          demand_multiplier: Number(raw.demand_multiplier || 1),
          time_of_day_multiplier: Number(raw.time_of_day_multiplier || 1),
          estimated_total: Number(raw.estimated_total ?? raw.total_amount ?? raw.totalAmount ?? raw.price ?? raw.base_price ?? 0),
          platform_fee: Number(raw.platform_fee || raw.platformFee || 0),
          worker_amount: Number(raw.worker_amount || raw.workerAmount || 0),
          currency: raw.currency || 'PKR',
          price_type: raw.price_type || 'fixed',
          is_payment_confirmed: Boolean(raw.is_payment_confirmed ?? raw.isPaymentConfirmed),
          description: raw.description || raw.notes || '',
          created_at: raw.created_at || raw.createdAt || new Date().toISOString(),
          worker_name: workerInfo.worker_name,
          category_name: workerInfo.category_name || (raw.category_id ? formatCategoryName(raw.category_id, 'Service', 'title') : local?.category_name),
          service_name: raw.service_name || raw.serviceName || local?.service_name || null,
          custom_request_id: raw.custom_request_id || raw.customRequestId || local?.custom_request_id || undefined,
          custom_request_description:
            raw.custom_request_description || raw.customRequestDescription || local?.custom_request_description || null,
          worker_avatar_url: workerInfo.worker_avatar_url,
          worker_phone: workerInfo.worker_phone,
          provider_type: workerInfo.provider_type || raw.provider_type,
          provider_name: workerInfo.provider_name || raw.provider_name,
          provider_avatar_url: workerInfo.provider_avatar_url || raw.provider_avatar_url,
          is_company: Boolean(workerInfo.is_company ?? raw.is_company),
          assigned_worker_name: workerInfo.assigned_worker_name || raw.assigned_worker_name,
          assigned_worker_phone: workerInfo.assigned_worker_phone || raw.assigned_worker_phone,
          assignee: workerInfo.assignee || raw.assignee,
          ...normalizeDiscountFields(raw),
          ...normalizeFeeFields(raw),
          dispute:
            raw.dispute && typeof raw.dispute === 'object' && raw.dispute.id && raw.dispute.status
              ? raw.dispute
              : getPersistedDispute(raw.id || id) || undefined,
        };

        // Scalable enrichment: If worker_id exists and name is generic/missing OR avatar is missing
        if (normalized.worker_id) {
          // Check MMKV cache first
          const cachedProfile = localStorage.getCachedWorkerProfile<any>(normalized.worker_id)?.data;
          if (cachedProfile?.name && !isGenericWorkerName(cachedProfile.name)) {
            if (!normalized.worker_name || isGenericWorkerName(normalized.worker_name)) {
              normalized.worker_name = cachedProfile.name;
            }
            if (!normalized.worker_avatar_url && (cachedProfile.avatarUrl || cachedProfile.avatar_url)) {
              normalized.worker_avatar_url = (cachedProfile.avatarUrl || cachedProfile.avatar_url) || undefined;
            }
            if (!normalized.worker_phone && (cachedProfile.phone || cachedProfile.phoneNumber)) {
              normalized.worker_phone = cachedProfile.phone || cachedProfile.phoneNumber;
            }
            if (!normalized.category_name && (cachedProfile.category || cachedProfile.skills?.[0]?.categoryName)) {
              normalized.category_name = cachedProfile.category || cachedProfile.skills?.[0]?.categoryName;
            }
            if (cachedProfile.provider_type === 'COMPANY' || cachedProfile.is_company) {
              normalized.provider_type = 'COMPANY';
              normalized.is_company = true;
              if (!normalized.provider_name) {
                normalized.provider_name = cachedProfile.business_name || (cachedProfile as any).businessName || cachedProfile.name;
              }
            }
          }

          // Real name still missing: one worker-service lookup is worth waiting for.
          // Only the avatar missing (common: many workers have none) must NOT block the screen; the
          // details screen loads the live profile itself, so warm the cache in the background instead.
          const needsName = !normalized.worker_name || isGenericWorkerName(normalized.worker_name);
          if (!needsName && !normalized.worker_avatar_url && !cachedProfile) {
            const workerId = normalized.worker_id;
            workerApi.getWorkerProfile(workerId)
              .then((profile) => localStorage.cacheWorkerProfile(workerId, profile))
              .catch(() => {});
          }
          if (needsName) {
            try {
              const profile = await workerApi.getWorkerProfile(normalized.worker_id);
              if (profile?.name && !isGenericWorkerName(profile.name)) {
                normalized.worker_name = profile.name;
              }
              if (profile?.avatarUrl) {
                normalized.worker_avatar_url = profile.avatarUrl || undefined;
              }
              if ((profile as any)?.phone || (profile as any)?.phone_number) {
                normalized.worker_phone = (profile as any).phone || (profile as any).phone_number || normalized.worker_phone;
              }
              if (profile?.categories?.[0] && !normalized.category_name) {
                normalized.category_name = profile.categories[0];
              }
              if (profile?.provider_type === 'COMPANY' || profile?.is_company) {
                normalized.provider_type = 'COMPANY';
                normalized.is_company = true;
                if (!normalized.provider_name) {
                  normalized.provider_name = profile.business_name || (profile as any).businessName || profile.name;
                }
              }
              localStorage.cacheWorkerProfile(normalized.worker_id, profile);
            } catch {
              // Non-blocking background lookup
            }
          }
        }

        savePersistedBooking(normalized);
        return normalized;
      }
      if (local) {
        if (local.worker_id && (isGenericWorkerName(local.worker_name) || !local.worker_avatar_url)) {
          const cachedProfile = localStorage.getCachedWorkerProfile<any>(local.worker_id)?.data;
          if (cachedProfile?.name && !isGenericWorkerName(cachedProfile.name)) {
            local.worker_name = cachedProfile.name;
            local.worker_avatar_url = (cachedProfile.avatarUrl || cachedProfile.avatar_url || local.worker_avatar_url) || undefined;
          }
        }
        return local;
      }
      throw new Error('Booking not found');
    } catch (_error) {
      if (local) {
        if (local.worker_id && (isGenericWorkerName(local.worker_name) || !local.worker_avatar_url)) {
          const cachedProfile = localStorage.getCachedWorkerProfile<any>(local.worker_id)?.data;
          if (cachedProfile?.name && !isGenericWorkerName(cachedProfile.name)) {
            local.worker_name = cachedProfile.name;
            local.worker_avatar_url = (cachedProfile.avatarUrl || cachedProfile.avatar_url || local.worker_avatar_url) || undefined;
          }
        }
        return local;
      }
      throw new Error('Booking not found');
    }
  },

  /**
   * 6.5 Track Booking
   * GET /api/v1/bookings/:id/track
   */
  trackBooking: async (id: string): Promise<BookingTrackData> => {
    // Real backend data only. Worker coordinates/phone are never synthesised: if the backend omits
    // them they stay undefined so the UI can show "location unavailable" instead of a fake position.
    const response = await apiClient.get<any>(`/bookings/${id}/track`);
    const raw = response.data?.data || response.data || {};
    // The backend nests the position: `worker_location: { latitude, longitude, updated_seconds_ago,
    // distance_to_site_meters, eta_minutes_estimate }` (null when the worker is not shared / is stale).
    // Flat legacy fields are still read so an older backend keeps working.
    const wl = raw.worker_location && typeof raw.worker_location === 'object' ? raw.worker_location : null;
    const lat = wl?.latitude ?? raw.worker_latitude ?? raw.latitude;
    const lng = wl?.longitude ?? raw.worker_longitude ?? raw.longitude;
    const ago = typeof wl?.updated_seconds_ago === 'number' ? wl.updated_seconds_ago : undefined;
    const rawUpdatedAt = wl?.updated_at ?? raw.last_updated_at;
    return {
      ...raw,
      booking_id: raw.booking_id ?? id,
      worker_latitude: typeof lat === 'number' ? lat : undefined,
      worker_longitude: typeof lng === 'number' ? lng : undefined,
      accuracy_meters: typeof wl?.accuracy_meters === 'number' ? wl.accuracy_meters : undefined,
      heading: typeof wl?.heading === 'number' ? wl.heading : null,
      speed: typeof wl?.speed === 'number' ? wl.speed : null,
      updated_seconds_ago: ago,
      location_status: typeof raw.location_status === 'string' ? raw.location_status : undefined,
      last_updated_at:
        typeof rawUpdatedAt === 'string'
          ? rawUpdatedAt
          : ago !== undefined
            ? new Date(Date.now() - ago * 1000).toISOString()
            : undefined,
      distance_to_site_m: typeof wl?.distance_to_site_meters === 'number' ? wl.distance_to_site_meters : undefined,
      eta_minutes: typeof wl?.eta_minutes_estimate === 'number' ? wl.eta_minutes_estimate : undefined,
    } as BookingTrackData;
  },

  /**
   * 6.6 Cancel Booking
   * PATCH /api/v1/bookings/:id/cancel
   */
  cancelBooking: async (id: string, reason: string): Promise<CancelBookingData> => {
    if (!id || id.startsWith('b-') || id.startsWith('TL-')) {
      throw new Error('Invalid booking ID');
    }

    const token = useAuthStore.getState().accessToken;
    if (!token) {
      throw new Error('Authentication required');
    }

    const response = await apiClient.patch<ApiEnvelope<CancelBookingData>>(`/bookings/${id}/cancel`, {
      reason,
    });
    const data = response.data?.data || response.data;

    const local = getPersistedBookings().find((b) => b.id === id);
    if (local) {
      local.status = 'CANCELLED';
      local.cancellation_reason = reason;
      local.cancelled_by = 'user';
      savePersistedBooking(local);
    }

    return data || {
      id,
      status: 'CANCELLED',
      cancellation_reason: reason,
      cancelled_by: 'user',
      updated_at: new Date().toISOString(),
    };
  },

  /**
   * 6.7 Confirm Booking Completion
   * PATCH /api/v1/bookings/:id/confirm
   */
  confirmCompletion: async (id: string): Promise<ConfirmCompletionData> => {
    if (!id || id.startsWith('b-') || id.startsWith('TL-')) {
      throw new Error('Invalid booking ID');
    }

    const token = useAuthStore.getState().accessToken;
    if (!token) {
      throw new Error('Authentication required');
    }

    const response = await apiClient.patch<ApiEnvelope<ConfirmCompletionData>>(`/bookings/${id}/confirm`, {});
    const data = response.data?.data || response.data;

    const local = getPersistedBookings().find((b) => b.id === id);
    if (local) {
      local.status = 'COMPLETED';
      local.completed_at = new Date().toISOString();
      local.is_payment_confirmed = true;
      savePersistedBooking(local);
    }

    return data || {
      id,
      status: 'COMPLETED',
      completed_at: new Date().toISOString(),
    };
  },

  /**
   * 6.8 Open Dispute
   * POST /api/v1/bookings/:id/dispute
   */
  openDispute: async (
    id: string,
    reason: string,
    description?: string | undefined,
    evidenceUrls?: string[] | undefined
  ): Promise<DisputeDetails> => {
    const local = getPersistedBookings().find((b) => b.id === id);
    if (local) {
      local.status = 'DISPUTED';
      savePersistedBooking(local);
    }

    const dispute: DisputeDetails = {
      id: `d-${Date.now().toString(16)}`,
      booking_id: id,
      raised_by: 'u-current-user',
      raised_against: local?.worker_id || 'w-worker',
      status: 'OPEN',
      reason,
      description,
      evidence_urls: evidenceUrls,
      created_at: new Date().toISOString(),
    };

    const token = useAuthStore.getState().accessToken;
    if (!token) {
      savePersistedDispute(dispute);
      return dispute;
    }

    try {
      const response = await apiClient.post<ApiEnvelope<DisputeDetails>>(`/bookings/${id}/dispute`, {
        reason,
        description,
        evidence_urls: evidenceUrls,
      } as OpenDisputePayload);
      const saved = response.data?.data || response.data || dispute;
      savePersistedDispute(saved);
      return saved;
    } catch (_error) {
      savePersistedDispute(dispute);
      return dispute;
    }
  },

  /**
   * 6.9 View Dispute
   * GET /api/v1/bookings/:id/dispute
   */
  getDispute: async (id: string): Promise<DisputeDetails | null> => {
    if (!id || id.trim().length === 0) {
      return null;
    }

    try {
      const response = await apiClient.get<ApiEnvelope<DisputeDetails>>(`/bookings/${id}/dispute`);
      const data = response.data?.data || response.data;

      // Validate genuine dispute payload
      if (data && typeof data === 'object' && data.id && data.status) {
        savePersistedDispute(data);
        return data;
      }
      return null;
    } catch (error: any) {
      // 404 explicitly indicates no dispute has been filed for this booking
      if (error?.response?.status === 404) {
        removePersistedDispute(id);
        return null;
      }

      // If network is offline or unauthenticated, return locally saved dispute ONLY if user submitted one
      const local = getPersistedDispute(id);
      if (local && local.id && local.status) {
        return local;
      }

      // No genuine dispute exists - NEVER synthesize a fake fallback dispute!
      return null;
    }
  },

  /**
   * Respond to active dispute
   * POST /api/v1/bookings/:id/dispute/respond
   */
  respondToDispute: async (id: string, responseText: string): Promise<DisputeDetails> => {
    try {
      const response = await apiClient.post<ApiEnvelope<DisputeDetails>>(`/bookings/${id}/dispute/respond`, {
        response: responseText,
      });
      const data = response.data?.data || response.data;
      if (data && data.id) {
        savePersistedDispute(data);
      }
      return data;
    } catch (_error) {
      const local = getPersistedDispute(id);
      const updated: DisputeDetails = {
        id: local?.id || `d-${id}`,
        booking_id: id,
        raised_by: local?.raised_by || 'u-current-user',
        raised_against: local?.raised_against || 'w-worker',
        status: 'WORKER_RESPONDED',
        reason: local?.reason || 'Customer follow-up note added',
        worker_response: responseText,
        created_at: local?.created_at || new Date().toISOString(),
      };
      savePersistedDispute(updated);
      return updated;
    }
  },

  // Invoices: see services/invoice/invoice.service.ts (fetchInvoice).

  /**
   * Job Start OTP Verification Retrieval
   * GET /api/v1/bookings/:id/verification/otp
   * Restricted to customer owner. Booking must be in ACCEPTED status.
   */
  getVerificationOtp: async (bookingId: string): Promise<VerificationOtpData> => {
    const token = useAuthStore.getState().accessToken;
    if (!token) {
      throw new Error('Authentication required to access verification OTP.');
    }
    const response = await apiClient.get<ApiEnvelope<VerificationOtpData>>(
      `/bookings/${bookingId}/verification/otp`
    );
    const data = response.data?.data || (response.data as any);
    if (!data || !data.otp) {
      throw new Error("Couldn't load your verification code. Please try again.");
    }
    return data;
  },

  /**
   * Job Start QR Verification Token Generation / Retrieval
   * POST /api/v1/bookings/:id/verification/qr
   * Restricted to customer owner. Booking must be in ACCEPTED status.
   */
  getVerificationQr: async (bookingId: string): Promise<VerificationQrData> => {
    const token = useAuthStore.getState().accessToken;
    if (!token) {
      throw new Error('Authentication required to generate verification QR code.');
    }
    const response = await apiClient.post<ApiEnvelope<VerificationQrData>>(
      `/bookings/${bookingId}/verification/qr`,
      {}
    );
    const data = response.data?.data || (response.data as any);
    if (!data || !data.qr_token) {
      throw new Error("Couldn't load your QR code. Please try again.");
    }
    return data;
  },
};


