import { http } from "../http";
import type {
  ApiSuccessResponse,
  PaginationMeta,
  RoleCode,
} from "../../types/api";

export type AssignableRoleCode = Exclude<RoleCode, "SUPERADMIN">;

export interface UserRecord {
  id: string;
  employee_id: string;
  full_name: string;
  username: string;
  role_code: RoleCode;
  role_name: string;
  division_name: string;
  position_name: string;
  is_active: boolean;
  is_locked: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AvailableEmployeeRecord {
  id: string;
  full_name: string;
  employee_type: string;
  factory_name: string;
  division_name: string;
  position_name: string;
}

export interface ListUsersParams {
  page?: number;
  per_page?: number;
  q?: string;
  role_code?: RoleCode;
  is_active?: boolean;
  is_locked?: boolean;
}

export interface CreateUserPayload {
  employee_id: string;
  username: string;
  password: string;
  role_code: AssignableRoleCode;
}

export interface UpdateUserPayload {
  role_code?: AssignableRoleCode;
  is_active?: boolean;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
  confirm_password: string;
}

export interface ResetPasswordPayload {
  new_password: string;
}

export interface ActiveSessionRecord {
  session_id: string;
  user_id: string;
  username: string;
  full_name: string;
  role_code: RoleCode;
  device: string | null;
  ip_address: string | null;
  login_at: string;
  last_activity_at: string;
  is_current: boolean;
}

export interface ListSessionsParams {
  page?: number;
  per_page?: number;
  q?: string;
  role_code?: RoleCode;
}

export interface NotificationRecord {
  id: string;
  event_code: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListMeta extends PaginationMeta {
  unread_count: number;
}

export interface ListNotificationsParams {
  page?: number;
  per_page?: number;
  unread?: boolean;
  since?: string;
  background?: boolean;
}

export interface ActivityLogRecord {
  id: number;
  user_id: string | null;
  username: string;
  full_name: string | null;
  action_type: string;
  resource_type: string | null;
  resource_id: string | null;
  old_values: Record<string, unknown> | unknown[] | null;
  new_values: Record<string, unknown> | unknown[] | null;
  device: string | null;
  ip_address: string;
  created_at: string;
}

export interface ListActivityLogsParams {
  page?: number;
  per_page?: number;
  action_type?: string;
  username?: string;
  resource_type?: string;
  date_from?: string;
  date_to?: string;
}

export async function changePassword(
  payload: ChangePasswordPayload,
): Promise<void> {
  await http.post<ApiSuccessResponse<null>>("/auth/change-password", payload);
}

export async function fetchUsers(
  params: ListUsersParams = {},
): Promise<{ items: UserRecord[]; meta: PaginationMeta }> {
  const query: Record<string, string | number> = {
    page: params.page ?? 1,
    per_page: params.per_page ?? 15,
  };
  if (params.q && params.q.trim()) query.q = params.q.trim();
  if (params.role_code) query.role_code = params.role_code;
  if (params.is_active !== undefined) {
    query.is_active = params.is_active ? "true" : "false";
  }
  if (params.is_locked !== undefined) {
    query.is_locked = params.is_locked ? "true" : "false";
  }

  const res = await http.get<ApiSuccessResponse<UserRecord[]>>("/users", {
    params: query,
  });

  return {
    items: res.data.data,
    meta: res.data.meta ?? {
      current_page: params.page ?? 1,
      per_page: params.per_page ?? 15,
      total: res.data.data.length,
      last_page: 1,
    },
  };
}

export async function fetchAvailableEmployees(
  q?: string,
): Promise<AvailableEmployeeRecord[]> {
  const res = await http.get<ApiSuccessResponse<AvailableEmployeeRecord[]>>(
    "/users/available-employees",
    {
      params: q && q.trim() ? { q: q.trim() } : undefined,
    },
  );
  return res.data.data;
}

export async function createUser(
  payload: CreateUserPayload,
): Promise<UserRecord> {
  const res = await http.post<ApiSuccessResponse<UserRecord>>(
    "/users",
    payload,
  );
  return res.data.data;
}

export async function updateUser(
  id: string,
  payload: UpdateUserPayload,
): Promise<UserRecord> {
  const res = await http.patch<ApiSuccessResponse<UserRecord>>(
    `/users/${id}`,
    payload,
  );
  return res.data.data;
}

export async function unlockUser(id: string): Promise<UserRecord> {
  const res = await http.post<ApiSuccessResponse<UserRecord>>(
    `/users/${id}/unlock`,
  );
  return res.data.data;
}

export async function resetUserPassword(
  id: string,
  payload: ResetPasswordPayload,
): Promise<UserRecord> {
  const res = await http.post<ApiSuccessResponse<UserRecord>>(
    `/users/${id}/reset-password`,
    payload,
  );
  return res.data.data;
}

export async function fetchSessions(
  params: ListSessionsParams = {},
): Promise<{ items: ActiveSessionRecord[]; meta: PaginationMeta }> {
  const query: Record<string, string | number> = {
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
  };
  if (params.q && params.q.trim()) query.q = params.q.trim();
  if (params.role_code) query.role_code = params.role_code;

  const res = await http.get<ApiSuccessResponse<ActiveSessionRecord[]>>(
    "/sessions",
    { params: query },
  );

  return {
    items: res.data.data,
    meta: res.data.meta ?? {
      current_page: params.page ?? 1,
      per_page: params.per_page ?? 20,
      total: res.data.data.length,
      last_page: 1,
    },
  };
}

export async function terminateSession(id: string): Promise<void> {
  await http.post<ApiSuccessResponse<null>>(`/sessions/${id}/terminate`);
}

export async function fetchNotifications(
  params: ListNotificationsParams = {},
): Promise<{ items: NotificationRecord[]; meta: NotificationListMeta }> {
  const query: Record<string, string | number> = {
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
  };
  if (params.unread !== undefined) {
    query.unread = params.unread ? "true" : "false";
  }
  if (params.since) {
    query.since = params.since;
  }

  const res = await http.get<
    ApiSuccessResponse<NotificationRecord[]> & { meta: NotificationListMeta }
  >("/notifications", {
    params: query,
    headers: params.background ? { "X-Background-Poll": "1" } : undefined,
  });

  return {
    items: res.data.data,
    meta: res.data.meta,
  };
}

export async function markNotificationRead(id: string): Promise<void> {
  await http.patch<ApiSuccessResponse<{ id: string; is_read: boolean }>>(
    `/notifications/${id}/read`,
  );
}

export async function markAllNotificationsRead(): Promise<{ updated: number }> {
  const res = await http.patch<ApiSuccessResponse<{ updated: number }>>(
    "/notifications/read-all",
  );
  return res.data.data;
}

export async function fetchActivityLogs(
  params: ListActivityLogsParams = {},
): Promise<{ items: ActivityLogRecord[]; meta: PaginationMeta }> {
  const query: Record<string, string | number> = {
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
  };
  if (params.action_type) query.action_type = params.action_type;
  if (params.username && params.username.trim()) {
    query.username = params.username.trim();
  }
  if (params.resource_type && params.resource_type.trim()) {
    query.resource_type = params.resource_type.trim();
  }
  if (params.date_from) query.date_from = params.date_from;
  if (params.date_to) query.date_to = params.date_to;

  const res = await http.get<ApiSuccessResponse<ActivityLogRecord[]>>(
    "/activity-logs",
    { params: query },
  );

  return {
    items: res.data.data,
    meta: res.data.meta ?? {
      current_page: params.page ?? 1,
      per_page: params.per_page ?? 20,
      total: res.data.data.length,
      last_page: 1,
    },
  };
}

export interface PasswordResetRequestRecord {
  id: string;
  user_id: string;
  username: string;
  full_name: string;
  role_code: RoleCode;
  note: string | null;
  status: "MENUNGGU" | "SELESAI";
  requested_at: string;
  handled_at: string | null;
}

export interface LoginHistoryRecord {
  id: number;
  created_at: string;
  action_type: string;
  device: string | null;
  ip_address: string | null;
}

export async function requestPasswordReset(payload: {
  username: string;
  note?: string;
}): Promise<string> {
  const res = await http.post<ApiSuccessResponse<null>>(
    "/auth/password-reset-requests",
    payload,
  );
  return (
    res.data.message ??
    "Permintaan telah dikirim ke Administrator Sistem. Hubungi Administrator untuk menerima password sementara."
  );
}

export async function fetchPasswordResetRequests(params?: {
  status?: "MENUNGGU" | "SELESAI";
  page?: number;
  per_page?: number;
}): Promise<{ items: PasswordResetRequestRecord[]; meta: PaginationMeta }> {
  const res = await http.get<ApiSuccessResponse<PasswordResetRequestRecord[]>>(
    "/password-reset-requests",
    {
      params: {
        status: params?.status ?? "MENUNGGU",
        page: params?.page ?? 1,
        per_page: params?.per_page ?? 20,
      },
    },
  );
  return {
    items: res.data.data,
    meta: res.data.meta ?? {
      current_page: params?.page ?? 1,
      per_page: params?.per_page ?? 20,
      total: res.data.data.length,
      last_page: 1,
    },
  };
}

export async function fetchMyLoginHistory(params?: {
  days?: 7 | 30 | 90;
  page?: number;
  per_page?: number;
}): Promise<{ items: LoginHistoryRecord[]; meta: PaginationMeta }> {
  const res = await http.get<ApiSuccessResponse<LoginHistoryRecord[]>>(
    "/me/login-history",
    {
      params: {
        days: params?.days ?? 30,
        page: params?.page ?? 1,
        per_page: params?.per_page ?? 20,
      },
    },
  );
  return {
    items: res.data.data,
    meta: res.data.meta ?? {
      current_page: params?.page ?? 1,
      per_page: params?.per_page ?? 20,
      total: res.data.data.length,
      last_page: 1,
    },
  };
}
