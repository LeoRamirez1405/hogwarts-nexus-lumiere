"use client";

import { useCallback } from "react";
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";

export interface Page<T> {
  items: T[];
  total: number;
  skip: number;
  limit: number;
  has_more: boolean;
}

export interface UsePaginatedListOptions<T> {
  fetcher: (pagination: { skip: number; limit: number }) => Promise<Page<T>>;
  pageSize: number;
  enabled?: boolean;
  /**
   * Stable React Query key identifying this list. Include any server-side
   * filter values (category, profileId, house, etc.) so React Query can
   * cache distinct queries per filter. Without this there is no cross-page
   * caching.
   */
  queryKey: unknown[];
  /**
   * When this value changes, the list resets and refetches from page 0.
   * Use it for server-side filters/tabs (e.g. the active category) so the
   * fetcher's new criteria actually take effect. Leave undefined for lists
   * with no server-side filter — they just load once on mount.
   */
  resetKey?: unknown;
}

export interface UsePaginatedListResult<T> {
  items: T[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  totalLoaded: number;
  totalCount: number;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  /**
   * Remove matching items from the local infinite-query cache immediately.
   * Use it after a successful delete so the row disappears before the
   * server refetch completes (and even if the refetch fails).
   */
  removeItem: (predicate: (item: T) => boolean) => void;
}

export function usePaginatedList<T>(
  options: UsePaginatedListOptions<T>,
): UsePaginatedListResult<T> {
  const { fetcher, pageSize, enabled = true, queryKey, resetKey } = options;
  const queryClient = useQueryClient();

  const {
    data,
    isPending,
    isFetchingNextPage,
    isError,
    error,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: [...queryKey, resetKey],
    queryFn: ({ pageParam }) =>
      fetcher({ skip: pageParam as number, limit: pageSize }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) =>
      lastPage.has_more ? lastPage.skip + lastPage.limit : undefined,
    enabled,
  });

  const items = (data?.pages ?? []).flatMap((p) => p.items);

  const loadMore = async () => {
    if (isFetchingNextPage || !hasNextPage) return;
    await fetchNextPage();
  };

  const refresh = async () => {
    await refetch();
  };

  const removeItem = useCallback(
    (predicate: (item: T) => boolean) => {
      queryClient.setQueryData<InfiniteData<Page<T>>>(
        [...queryKey, resetKey],
        (old) => {
          if (!old) return old;

          let removed = false;
          const pages = old.pages.map((page) => {
            const items = page.items.filter((item) => {
              if (!predicate(item)) return true;
              removed = true;
              return false;
            });

            if (items.length === page.items.length) return page;

            return { ...page, items };
          });

          if (!removed) return old;

          // `total` is the size of the whole result set on every page, so
          // decrement it on all pages (the deleted item may not be on page 0).
          return {
            ...old,
            pages: pages.map((page) => ({
              ...page,
              total: Math.max(0, page.total - 1),
            })),
          };
        },
      );
    },
    [queryClient, queryKey, resetKey],
  );

  return {
    items,
    hasMore: hasNextPage ?? false,
    loading: isPending,
    loadingMore: isFetchingNextPage,
    error: isError
      ? error instanceof Error
        ? error.message
        : "Error al cargar"
      : null,
    totalLoaded: items.length,
    totalCount: data?.pages?.[0]?.total ?? 0,
    loadMore,
    refresh,
    removeItem,
  };
}
