import { useEffect, useState } from 'react';
import { http } from '../../lib/http';
import type { ApiSuccessResponse, PaginationMeta } from '../../types/api';

export type ColType =
  | 'uuid'
  | 'string'
  | 'int'
  | 'decimal'
  | 'bit'
  | 'date'
  | 'time';

export interface CrudColumn {
  name: string;
  label: string;
  type: ColType;
  required?: boolean;
  max?: number;
  min?: number;
  enum?: string[];
  options?: string;
  readOnlyOnEdit?: boolean;
  computed?: boolean;
  hideInList?: boolean;
  displayField?: string;
  auto?: 'factory' | 'employee';
}

export interface CrudConfig {
  path: string;
  pk: string[];
  columns: CrudColumn[];
  filters?: string[];
  allowCreate: boolean;
  allowUpdate: boolean;
  allowDelete: boolean;
  softDelete?: 'is_active';
  title?: string;
}

export interface OptionItem {
  value: string;
  label: string;
}

function normalizePath(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return clean.startsWith('/smbd') ? clean : `/smbd${clean}`;
}

export async function smbdGet<T>(
  path: string,
  params?: Record<string, unknown>,
): Promise<{ data: T; meta?: PaginationMeta; message?: string }> {
  const res = await http.get<ApiSuccessResponse<T>>(normalizePath(path), {
    params,
  });
  return { data: res.data.data, meta: res.data.meta, message: res.data.message };
}

export async function smbdPost<T>(
  path: string,
  body?: unknown,
): Promise<{ data: T; message?: string }> {
  const res = await http.post<ApiSuccessResponse<T>>(normalizePath(path), body);
  return { data: res.data.data, message: res.data.message };
}

export async function smbdPatch<T>(
  path: string,
  body?: unknown,
): Promise<{ data: T; message?: string }> {
  const res = await http.patch<ApiSuccessResponse<T>>(
    normalizePath(path),
    body,
  );
  return { data: res.data.data, message: res.data.message };
}

export async function smbdPut<T>(
  path: string,
  body?: unknown,
): Promise<{ data: T; message?: string }> {
  const res = await http.put<ApiSuccessResponse<T>>(normalizePath(path), body);
  return { data: res.data.data, message: res.data.message };
}

export async function smbdDelete(path: string): Promise<{ message?: string }> {
  const res = await http.delete<ApiSuccessResponse<null>>(normalizePath(path));
  return { message: res.data.message };
}

export function buildRowKey(
  row: Record<string, unknown>,
  pk: string[],
): string {
  return encodeURIComponent(pk.map((col) => String(row[col] ?? '')).join('~'));
}

export function useOptions(
  name?: string,
  params?: Record<string, string | undefined>,
): { options: OptionItem[]; loading: boolean } {
  const [options, setOptions] = useState<OptionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const paramsKey = JSON.stringify(params ?? {});

  useEffect(() => {
    if (!name) {
      setOptions([]);
      return;
    }
    let active = true;
    setLoading(true);
    const parsedParams = JSON.parse(paramsKey) as Record<
      string,
      string | undefined
    >;
    smbdGet<OptionItem[]>(`/options/${name}`, parsedParams)
      .then((res) => {
        if (active) setOptions(res.data ?? []);
      })
      .catch(() => {
        if (active) setOptions([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [name, paramsKey]);

  return { options, loading };
}
