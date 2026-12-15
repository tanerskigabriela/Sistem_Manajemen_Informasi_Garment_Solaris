export interface SmbdErrorDef {
  status: number;
  message: string;
}

// B mendaftarkan ERR-KEU-01 .. ERR-KEU-10 di sini
export const B_ERRORS: Record<string, SmbdErrorDef> = {};