import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import LoginPage from '@/features/auth/pages/LoginPage';
import * as authServiceModule from '@/services/authService';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('@/app/store/authStore', () => ({
  getPermissionsFromToken: vi.fn(),
  getUiModeFromToken: vi.fn(),
  authStore: {
    getToken: vi.fn(),
    getUser: vi.fn(),
  }
}));

vi.mock('@/services/authService', () => ({
  authService: { login: vi.fn() },
}));

const renderPage = () => render(<LoginPage />, { wrapper: MemoryRouter });

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders username input, password input and login button', () => {
    renderPage();
    expect(screen.getByPlaceholderText(/nhập tên đăng nhập/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('••••••••')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument();
  });

  it('navigates to /admin/assets after ADMIN login', async () => {
    const { getPermissionsFromToken, getUiModeFromToken } = await import('@/app/store/authStore');
    vi.mocked(getPermissionsFromToken).mockReturnValue(['ASSET_VIEW']);
    vi.mocked(getUiModeFromToken).mockReturnValue('ADMIN');
    vi.mocked(authServiceModule.authService.login).mockResolvedValueOnce({
      token: 'tok',
      refreshToken: 'ref',
      user: { id: 1, username: 'admin', fullName: 'Admin', roleId: 1, customPermissions: [] },
    });

    renderPage();
    await userEvent.type(screen.getByPlaceholderText(/nhập tên đăng nhập/i), 'admin');
    await userEvent.type(screen.getByPlaceholderText('••••••••'), 'password');
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin/assets/tree'));
  });

  it('navigates to /tech/dashboard after TECHNICAL login', async () => {
    const { getPermissionsFromToken, getUiModeFromToken } = await import('@/app/store/authStore');
    vi.mocked(getPermissionsFromToken).mockReturnValue(['TICKET_VIEW']);
    vi.mocked(getUiModeFromToken).mockReturnValue('TECHNICIAN');
    vi.mocked(authServiceModule.authService.login).mockResolvedValueOnce({
      token: 'tok',
      refreshToken: 'ref',
      user: { id: 2, username: 'tech', fullName: 'Tech', roleId: 2, customPermissions: [] },
    });

    renderPage();
    await userEvent.type(screen.getByPlaceholderText(/nhập tên đăng nhập/i), 'tech');
    await userEvent.type(screen.getByPlaceholderText('••••••••'), 'password');
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/tech/dashboard'));
  });

  it('shows error message from API on failed login', async () => {
    const err = new AxiosError('Sai mật khẩu');
    err.response = { data: { message: 'Sai mật khẩu' }, status: 401, statusText: '', headers: {}, config: {} as never };
    vi.mocked(authServiceModule.authService.login).mockRejectedValueOnce(err);

    renderPage();
    await userEvent.type(screen.getByPlaceholderText(/nhập tên đăng nhập/i), 'admin');
    await userEvent.type(screen.getByPlaceholderText('••••••••'), 'wrongpass');
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));

    await waitFor(() => expect(screen.getByText('Sai mật khẩu')).toBeInTheDocument());
  });

  it('shows fallback error when API returns no message', async () => {
    vi.mocked(authServiceModule.authService.login).mockRejectedValueOnce(new Error('Network error'));

    renderPage();
    await userEvent.type(screen.getByPlaceholderText(/nhập tên đăng nhập/i), 'admin');
    await userEvent.type(screen.getByPlaceholderText('••••••••'), 'wrongpass');
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));

    await waitFor(() =>
      expect(screen.getByText(/tên đăng nhập hoặc mật khẩu không chính xác/i)).toBeInTheDocument(),
    );
  });

  it('does not call login when fields are empty', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));
    expect(authServiceModule.authService.login).not.toHaveBeenCalled();
  });

  it('asks for a 2FA code when required, then logs in with the code', async () => {
    const { getUiModeFromToken } = await import('@/app/store/authStore');
    vi.mocked(getUiModeFromToken).mockReturnValue('ADMIN');
    vi.mocked(authServiceModule.authService.login)
      .mockResolvedValueOnce({
        token: '', refreshToken: '',
        user: { id: 0, username: '', fullName: '', roleId: 0, customPermissions: [] },
        twoFactorRequired: true,
      })
      .mockResolvedValueOnce({
        token: 'tok', refreshToken: 'ref',
        user: { id: 1, username: 'admin', fullName: 'Admin', roleId: 1, customPermissions: [] },
      });

    renderPage();
    await userEvent.type(screen.getByPlaceholderText(/nhập tên đăng nhập/i), 'admin');
    await userEvent.type(screen.getByPlaceholderText('••••••••'), 'password');
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));

    // Bước 2 hiện ra: ô nhập mã + nút "Xác minh".
    const codeInput = await screen.findByPlaceholderText(/mã 6 số/i);
    await userEvent.type(codeInput, '123456');
    await userEvent.click(screen.getByRole('button', { name: /xác minh/i }));

    await waitFor(() =>
      expect(authServiceModule.authService.login).toHaveBeenLastCalledWith('admin', 'password', '123456'),
    );
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin/assets/tree'));
  });
});
