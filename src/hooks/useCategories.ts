import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { categoryApi } from '../services/api/category.api';
import { Category } from '../types';
import { localStorage } from '../services/storage/local.storage';

export const CATEGORIES_QUERY_KEY = ['categories'] as const;

/**
 * Categories are managed from the admin panel, so a new one must reach the app quickly:
 *  - the on-device cache only paints the first frame (offline / instant start); it carries its real
 *    age (`initialDataUpdatedAt`), so an old cache is refetched straight away instead of being treated as fresh;
 *  - the list is considered fresh for 5 minutes, refetched on mount after that, and again whenever the app
 *    comes back to the foreground (React Native has no window focus, so AppState drives it).
 * The server (worker-service) caches the list for at most 5 minutes and is cleared on every admin write.
 */
const CATEGORIES_STALE_MS = 5 * 60_000;

const sortCategories = (list: Category[]): Category[] =>
  [...list].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));

export const useCategories = () => {
  const query = useQuery({
    queryKey: CATEGORIES_QUERY_KEY,
    queryFn: async () => {
      try {
        const data = await categoryApi.getCategories();
        if (Array.isArray(data)) {
          const active = sortCategories(data.filter((c) => c.id && c.isActive !== false));
          // An empty answer is cached too: categories switched off in the admin panel must disappear.
          localStorage.cacheCategories(active);
          return active;
        }
      } catch (err) {
        const cached = localStorage.getCachedCategories<Category[]>();
        if (cached?.data && cached.data.length > 0) return cached.data;
        throw err;
      }
      return localStorage.getCachedCategories<Category[]>()?.data ?? [];
    },
    initialData: () => localStorage.getCachedCategories<Category[]>()?.data,
    initialDataUpdatedAt: () => localStorage.getCachedCategories<Category[]>()?.cachedAt,
    staleTime: CATEGORIES_STALE_MS,
    gcTime: 86400_000, // 24 hours
    refetchOnMount: true,
    refetchOnReconnect: true,
  });

  const { refetch, isStale } = query;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isStale) void refetch();
    });
    return () => sub.remove();
  }, [refetch, isStale]);

  return {
    categories: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
};

export const useCategoryById = (id: string) => {
  const query = useQuery({
    queryKey: ['category', id],
    queryFn: async () => {
      return await categoryApi.getCategoryById(id);
    },
    staleTime: 3600_000,
    enabled: !!id,
  });

  return {
    category: query.data,
    isLoading: query.isLoading,
    error: query.error,
  };
};

export const useCategoryServices = (categoryId: string) => {
  const query = useQuery({
    queryKey: ['services', categoryId],
    queryFn: async () => {
      return await categoryApi.getCategoryServices(categoryId);
    },
    staleTime: 3600_000,
    enabled: !!categoryId,
  });

  return {
    services: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
  };
};
