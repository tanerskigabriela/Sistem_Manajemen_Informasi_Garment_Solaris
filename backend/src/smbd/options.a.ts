import type { Request } from 'express';

export interface OptionItem {
  value: string;
  label: string;
}

export type OptionLoader = (req: Request) => Promise<OptionItem[]>;

// A mengisi daftar pilihan Bagian 4.3 di Tahap 2
export const optionsA: Record<string, OptionLoader> = {};