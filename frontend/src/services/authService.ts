import { apiClient } from './apiClient';
import { authStore, AuthUser } from '../app/store/authStore';

export interface LoginResponse {
  token: string;
  refreshToken: string;
  user: AuthUser;
  /** true khi mật khẩu đúng nhưng tài khoản bật 2FA và chưa gửi mã — client cần hỏi mã rồi gọi lại. */
  twoFactorRequired?: boolean;
}

export interface TwoFactorSetup {
  secret: string;
  otpAuthUrl: string;
}

export const authService = {
  login: async (username: string, password: string, totpCode?: string): Promise<LoginResponse> => {
    const response = await apiClient.post<LoginResponse>('/auth/login', { username, password, totpCode });
    const { token, refreshToken, user, twoFactorRequired } = response.data;
    // Chưa đủ 2 lớp thì chưa có token — KHÔNG lưu gì, để màn đăng nhập hỏi mã.
    if (twoFactorRequired) {
      return response.data;
    }
    authStore.setToken(token);
    authStore.setRefreshToken(refreshToken);
    authStore.setUser(user);
    return response.data;
  },

  // ── Bảo mật 2 lớp (cho tài khoản đang đăng nhập) ──
  setup2fa: async (): Promise<TwoFactorSetup> => {
    const response = await apiClient.post<TwoFactorSetup>('/auth/2fa/setup');
    return response.data;
  },

  enable2fa: async (code: string): Promise<string[]> => {
    const response = await apiClient.post<{ recoveryCodes: string[] }>('/auth/2fa/enable', { code });
    const user = authStore.getUser();
    if (user) authStore.setUser({ ...user, twoFactorEnabled: true });
    return response.data.recoveryCodes;
  },

  disable2fa: async (code: string): Promise<void> => {
    await apiClient.post('/auth/2fa/disable', { code });
    const user = authStore.getUser();
    if (user) authStore.setUser({ ...user, twoFactorEnabled: false });
  },

  logout: async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // best-effort — clear local state regardless
    } finally {
      authStore.logout();
    }
  },

  getCurrentUser: (): AuthUser | null => {
    return authStore.getUser();
  },
};
