import { useState, useCallback, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { GenericFilter } from '../types/filterTypes';
import { usePlatform } from './usePlatform';

export interface PaginationController<T> {
  info: GenericFilter<T>;
  setPage: (page: number) => void;
  setSearch: (search: string) => void;
  setCriteria: (criteria: Partial<T>) => void;
  setPageSize: (size: number) => void;
  setTotalItems: (total: number) => void;
  totalItems: number;
  lastPage: number;
}

/**
 * State de navegação para trocar de endereço dentro da mesma listagem (a categoria, a aba) sem perder a busca e
 * os filtros: `navigate(path, { state: KEEP_FILTERS })`. Sem ele, a listagem passa a valer o que o endereço diz.
 */
export const KEEP_FILTERS = { keepFilters: true };

/** Espera antes de levar o filtro para a URL: digitar não gera uma navegação por tecla. */
const URL_DELAY = 300;

function positiveInt(value: string | null, fallback: number): number {
  const number = parseInt(value ?? "", 10);
  return number > 0 ? number : fallback;
}

function readFilter<T>(query: string, initialCriteria: T, defaultPageSize: number): GenericFilter<T> {
  const params = new URLSearchParams(query);
  let criteria = initialCriteria;
  try {
    criteria = { ...initialCriteria, ...JSON.parse(params.get("criteria") ?? "{}") };
  } catch {
    // Filtro ilegível na URL: valem os iniciais.
  }
  return {
    pagination: {
      page: positiveInt(params.get("page"), 1),
      pageSize: positiveInt(params.get("pageSize"), defaultPageSize),
    },
    sorting: { column: 'id', direction: 'asc' },
    search: params.get("search") ?? "",
    criteria,
  };
}

/** A query da URL com o filtro no lugar do que ela dizia; o que está no padrão fica de fora e o resto é mantido. */
function writeFilter<T>(query: string, filter: GenericFilter<T>, initialCriteria: T, defaultPageSize: number): string {
  const params = new URLSearchParams(query);
  const put = (key: string, value: string | null) => (value ? params.set(key, value) : params.delete(key));
  const initial = (initialCriteria ?? {}) as Record<string, unknown>;
  const changed = Object.entries((filter.criteria ?? {}) as Record<string, unknown>).filter(
    ([key, value]) => value !== undefined && JSON.stringify(value) !== JSON.stringify(initial[key]),
  );
  const { page, pageSize } = filter.pagination;

  put("search", filter.search);
  put("criteria", changed.length > 0 ? JSON.stringify(Object.fromEntries(changed)) : null);
  put("page", page > 1 ? String(page) : null);
  put("pageSize", pageSize !== defaultPageSize ? String(pageSize) : null);
  return params.toString();
}

/**
 * Busca, filtros e página de uma listagem, espelhados na URL (search, criteria, page e pageSize). O espelho troca a
 * entrada atual do histórico, então voltar de um detalhe reabre a listagem como estava.
 *
 * `initialCriteria` são os filtros que o próprio endereço já diz (a categoria em /list/:category).
 */
export function usePagination<T>(initialCriteria: T): PaginationController<T> {
  const location = useLocation();
  const navigate = useNavigate();
  const { isMobile } = usePlatform();
  const [defaultPageSize] = useState(isMobile ? 30 : 100);

  const query = new URLSearchParams(location.search).toString();
  const address = `${location.pathname}?${query}`;
  const keepFilters = Boolean((location.state as Partial<typeof KEEP_FILTERS> | null)?.keepFilters);

  const [filter, setFilter] = useState<GenericFilter<T>>(() => readFilter(query, initialCriteria, defaultPageSize));
  const [seenAddress, setSeenAddress] = useState(address);
  // O último endereço que já corresponde ao filtro: lido dele ou escrito a partir dele.
  const [syncedAddress, setSyncedAddress] = useState(address);

  // O endereço mudou: se não foi este hook que o escreveu (voltar, avançar, um link), o filtro o acompanha.
  if (address !== seenAddress) {
    setSeenAddress(address);
    if (address !== syncedAddress) {
      setSyncedAddress(address);
      setFilter((previous) =>
        keepFilters
          ? {
              ...previous,
              criteria: { ...previous.criteria, ...initialCriteria },
              pagination: { ...previous.pagination, page: 1 },
            }
          : readFilter(query, initialCriteria, defaultPageSize),
      );
    }
  }

  const nextQuery = writeFilter(query, filter, initialCriteria, defaultPageSize);

  useEffect(() => {
    // O KEEP_FILTERS também sai da entrada do histórico, para voltar a ela ler o que está na URL.
    if (nextQuery === query && !keepFilters) return;
    const timer = setTimeout(() => {
      setSyncedAddress(`${location.pathname}?${nextQuery}`);
      navigate(
        { pathname: location.pathname, search: nextQuery, hash: location.hash },
        { replace: true, state: keepFilters ? null : location.state },
      );
    }, URL_DELAY);
    return () => clearTimeout(timer);
  }, [nextQuery, query, keepFilters, navigate, location.pathname, location.hash, location.state]);

  const [totalItems, setTotalItemsState] = useState(0);

  const lastPage = useMemo(() => {
    return Math.max(1, Math.ceil(totalItems / filter.pagination.pageSize));
  }, [totalItems, filter.pagination.pageSize]);

  const setPage = useCallback((page: number) => {
    setFilter(prev => ({ ...prev, pagination: { ...prev.pagination, page } }));
  }, []);

  const setSearch = useCallback((search: string) => {
    setFilter(prev => ({ 
      ...prev, 
      search, 
      pagination: { ...prev.pagination, page: 1 } 
    }));
  }, []);

  const setCriteria = useCallback((criteria: Partial<T>) => {
    setFilter(prev => ({
      ...prev,
      criteria: { ...prev.criteria, ...criteria },
      pagination: { ...prev.pagination, page: 1 }
    }));
  }, []);

  const setPageSize = useCallback((pageSize: number) => {
    setFilter(prev => ({
      ...prev,
      pagination: { ...prev.pagination, pageSize, page: 1 }
    }));
  }, []);

  const setTotalItems = useCallback((total: number) => {
    setTotalItemsState(total);
  }, []);

  return useMemo(() => ({
    info: filter,
    totalItems,
    lastPage,
    setPage,
    setSearch,
    setCriteria,
    setPageSize,
    setTotalItems
  }), [filter, totalItems, lastPage, setPage, setSearch, setCriteria, setPageSize, setTotalItems]);
}
