import { useQuery, type QueryClient } from '@tanstack/react-query';
import { workerApi } from '../services/api/worker.api';
import { WorkerPublicProfile, WorkerSkill, WorkerServiceOffering } from '../types/worker.types';
import { WorkerReview } from '../types/review.types';
import { PaginatedResponse } from '../types/api.types';
import { localStorage } from '../services/storage/local.storage';
import { classifyProfileLoadError, profileRetryDelay, shouldRetryProfileLoad } from '../utils/workerProfileLoad';

// Each profile resource is its own query (keyed by worker id, so a late response for one worker can
// never fill another worker's screen) with the same retry policy: transient failures back off and
// retry, a confirmed 404 does not. Failures THROW: a timeout must never be cached as "no data".
const sectionQueryOptions = {
  retry: shouldRetryProfileLoad,
  retryDelay: profileRetryDelay,
  staleTime: 300_000,
} as const;

export const useWorkerSkills = (workerId?: string | null) => {
  const safeWorkerId = workerId || '';
  const query = useQuery<WorkerSkill[], Error>({
    queryKey: ['worker', safeWorkerId, 'skills'],
    queryFn: async () => {
      const res = await workerApi.getWorkerSkills(safeWorkerId);
      return Array.isArray(res) ? res : [];
    },
    enabled: !!safeWorkerId,
    ...sectionQueryOptions,
  });

  return {
    skills: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
};

export const useWorkerServiceOfferings = (workerId?: string | null) => {
  const safeWorkerId = workerId || '';
  const query = useQuery<WorkerServiceOffering[], Error>({
    queryKey: ['worker', safeWorkerId, 'services'],
    queryFn: async () => {
      const res = await workerApi.getWorkerServices(safeWorkerId);
      return Array.isArray(res) ? res : [];
    },
    enabled: !!safeWorkerId,
    ...sectionQueryOptions,
  });

  return {
    services: query.data || [],
    isLoading: query.isLoading,
    isSuccess: query.isSuccess,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
};

const fetchWorkerProfile = async (safeWorkerId: string): Promise<WorkerPublicProfile> => {
  if (!safeWorkerId) throw new Error('Missing worker id');
  try {
    const result = await workerApi.getWorkerProfile(safeWorkerId);
    if (result) {
      localStorage.cacheWorkerProfile(safeWorkerId, result);
      return result;
    }
  } catch (err) {
    // A saved copy keeps the profile on screen through a timeout or outage, but never hides a
    // confirmed "this worker no longer exists" from the server.
    if (classifyProfileLoadError(err) !== 'NOT_FOUND') {
      const cached = localStorage.getCachedWorkerProfile<WorkerPublicProfile>(safeWorkerId);
      if (cached?.data) return cached.data;
    }
    throw err;
  }
  // 200 with no usable body: a server problem, not a missing worker.
  throw Object.assign(new Error('Empty worker profile response'), { status: 502, category: 'SERVER_ERROR' });
};

/**
 * Warm the profile cache (same key/fetcher as useWorkerProfile) so the screen opens with data.
 * Respects staleTime, so a fresh cache entry means no network call. Fire-and-forget.
 */
export const prefetchWorkerProfile = (queryClient: QueryClient, workerId?: string | null) => {
  if (!workerId) return;
  void queryClient.prefetchQuery({
    queryKey: ['worker', workerId],
    queryFn: () => fetchWorkerProfile(workerId),
    staleTime: 5 * 60 * 1000,
  });
};

export const useWorkerProfile = (workerId?: string | null) => {
  const safeWorkerId = workerId || '';
  const profileQuery = useQuery<WorkerPublicProfile, Error>({
    queryKey: ['worker', safeWorkerId],
    queryFn: () => fetchWorkerProfile(safeWorkerId),
    initialData: () => {
      if (!safeWorkerId) return undefined;
      const cached = localStorage.getCachedWorkerProfile<WorkerPublicProfile>(safeWorkerId);
      return cached?.data;
    },
    initialDataUpdatedAt: () => {
      if (!safeWorkerId) return undefined;
      const cached = localStorage.getCachedWorkerProfile<WorkerPublicProfile>(safeWorkerId);
      return cached?.cachedAt;
    },
    enabled: !!safeWorkerId,
    staleTime: 5 * 60 * 1000,
    retry: shouldRetryProfileLoad,
    retryDelay: profileRetryDelay,
  });

  // All three requests start together; none waits for another.
  const skillsQuery = useWorkerSkills(safeWorkerId);
  const servicesQuery = useWorkerServiceOfferings(safeWorkerId);

  // Services: the dedicated list, else the offerings embedded in the profile payload.
  const embedded = profileQuery.data?.serviceOfferings ?? [];
  const services = servicesQuery.services.length > 0 ? servicesQuery.services : embedded;
  const servicesSettledEmpty = servicesQuery.isSuccess && servicesQuery.services.length === 0 && embedded.length === 0;

  return {
    worker: profileQuery.data,
    dataUpdatedAt: profileQuery.dataUpdatedAt,
    skills: skillsQuery.skills.length > 0 ? skillsQuery.skills : (profileQuery.data?.skills || []),
    services,
    // Skeleton until the services request has an answer (and nothing else can be shown yet).
    isServicesLoading: servicesQuery.isLoading && services.length === 0,
    // The services request failed after its retries and there is nothing to fall back to.
    isServicesError: servicesQuery.isError && services.length === 0,
    /** A successful, genuinely empty list ("No services listed yet"), never a loading or failed one. */
    isServicesEmpty: servicesSettledEmpty,
    retryServices: () => servicesQuery.refetch(),
    isLoading: profileQuery.isLoading,
    isError: profileQuery.isError,
    error: profileQuery.error,
    /** Why the profile failed; only 'NOT_FOUND' means the worker really does not exist. */
    failure: profileQuery.isError ? classifyProfileLoadError(profileQuery.error) : null,
    refetch: () => {
      profileQuery.refetch();
      skillsQuery.refetch();
      servicesQuery.refetch();
    },
  };
};

export const useWorkerReviews = (workerId?: string | null, page: number = 1) => {
  const safeWorkerId = workerId || '';
  const query = useQuery<PaginatedResponse<WorkerReview>, Error>({
    queryKey: ['worker', safeWorkerId, 'reviews', page],
    queryFn: async () => {
      if (!safeWorkerId) {
        return {
          items: [],
          meta: {
            pagination: {
              total: 0,
              page,
              limit: 20,
              hasMore: false,
            },
          },
        } as any;
      }
      try {
        return await workerApi.getWorkerReviews(safeWorkerId, { page });
      } catch (err) {
        return {
          items: [],
          meta: {
            pagination: {
              total: 0,
              page,
              limit: 20,
              hasMore: false,
            },
          },
        } as any;
      }
    },
    enabled: !!safeWorkerId,
    staleTime: 300_000,
  });

  return {
    data: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
};
