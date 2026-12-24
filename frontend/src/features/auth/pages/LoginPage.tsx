import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { authService } from '@/services/authService';
import { getApiError } from '@/shared/helpers/apiError';
import { getUiModeFromToken } from '@/app/store/authStore';

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // Bước 2 (bảo mật 2 lớp): khi tài khoản bật 2FA, sau mật khẩu đúng sẽ hỏi mã.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState('');

  const doLogin = async (u: string, p: string, totpCode?: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await authService.login(u, p, totpCode);
      if (res.twoFactorRequired) {
        setNeedCode(true);
        return;
      }
      const uiMode = getUiModeFromToken(res.token);
      navigate(uiMode === 'TECHNICIAN' ? '/tech/dashboard' : '/admin/assets/tree');
    } catch (err: unknown) {
      setError(getApiError(err,
        totpCode ? 'Mã xác thực không đúng!' : 'Tên đăng nhập hoặc mật khẩu không chính xác!'));
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (needCode) {
      if (!code.trim()) return;
      doLogin(username, password, code.trim());
      return;
    }
    if (!username || !password) return;
    doLogin(username, password);
  };

  const backToPassword = () => {
    setNeedCode(false);
    setCode('');
    setError('');
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left panel */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-blue-700 to-blue-900 flex-col items-center justify-center p-12 text-white">
        <div className="max-w-sm text-center space-y-6">
          <div className="w-20 h-20 bg-white/15 rounded-2xl flex items-center justify-center mx-auto">
            <svg className="w-11 h-11 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
          </div>
          <div>
            <h2 className="text-3xl font-bold tracking-tight">Hospital Signage</h2>
            <p className="text-blue-200 mt-2 text-lg">Hệ thống quản lý biển báo bệnh viện</p>
          </div>
          <div className="space-y-3 text-left pt-4">
            {[
              'Quản lý biển báo toàn bệnh viện',
              'Theo dõi lịch sử bảo trì, sửa chữa',
              'Phân công kỹ thuật viên tức thời',
            ].map((item) => (
              <div key={item} className="flex items-center space-x-3 text-blue-100">
                <div className="w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center flex-shrink-0">
                  <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
                <span className="text-base">{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel - login form */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="lg:hidden text-center mb-8">
            <h1 className="text-2xl font-bold text-blue-700">Hospital Signage</h1>
            <p className="text-slate-500 mt-1">Hệ thống quản lý biển báo bệnh viện</p>
          </div>

          <div className="bg-white rounded-2xl shadow-lg border border-slate-100 p-8">
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-slate-800">Đăng nhập</h2>
              <p className="text-slate-500 mt-1">Nhập thông tin tài khoản để tiếp tục</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-5">
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-700">
                  Tên đăng nhập
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={needCode}
                  placeholder="Nhập tên đăng nhập..."
                  className="w-full px-4 py-3 text-base border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder-slate-400 text-slate-800 bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-700">
                  Mật khẩu
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={needCode}
                    placeholder="••••••••"
                    className="w-full px-4 py-3 pr-11 text-base border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder-slate-400 text-slate-800 bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-60"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {needCode && (
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-slate-700">
                    Mã bảo mật 2 lớp
                  </label>
                  <input
                    type="text"
                    inputMode="text"
                    autoFocus
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Nhập mã 6 số từ ứng dụng"
                    className="w-full px-4 py-3 text-base tracking-widest text-center border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder-slate-400 text-slate-800 bg-slate-50 hover:border-slate-300 transition-colors"
                  />
                  <p className="text-xs text-slate-500">
                    Mở ứng dụng Authenticator và nhập mã đang hiện. Mất điện thoại? Nhập một mã khôi phục.
                  </p>
                  <button
                    type="button"
                    onClick={backToPassword}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700"
                  >
                    ← Quay lại nhập mật khẩu
                  </button>
                </div>
              )}

              {error && (
                <div className="flex items-center space-x-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                  <svg className="w-4 h-4 text-red-500 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <p className="text-sm font-medium text-red-700">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !username || !password || (needCode && !code.trim())}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold text-base py-3.5 rounded-xl transition-colors flex items-center justify-center space-x-2 mt-2"
              >
                {loading ? (
                  <>
                    <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span>{needCode ? 'Đang xác minh...' : 'Đang đăng nhập...'}</span>
                  </>
                ) : (
                  <span>{needCode ? 'Xác minh' : 'Đăng nhập'}</span>
                )}
              </button>
            </form>

          </div>
        </div>
      </div>
    </div>
  );
}
