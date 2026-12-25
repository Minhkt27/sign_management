import { useState, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import RawQRCode from 'react-qr-code';
import { authService } from '@/services/authService';
import { authStore } from '@/app/store/authStore';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ShieldCheck, ShieldOff, Copy, Check } from 'lucide-react';
import { getApiError } from '@/shared/helpers/apiError';

// Vite/Rollup CJS↔ESM interop: ở bản production, default import của react-qr-code
// trỏ vào namespace {default, QRCode} (một object thuần, không phải component) thay vì
// chính component → React báo "Element type is invalid" (#130). Lấy .default; dev thì
// RawQRCode đã là component nên fallback về chính nó.
const QRCode = ((RawQRCode as unknown as { default?: typeof RawQRCode }).default ?? RawQRCode);

interface Props {
  open: boolean;
  onClose: () => void;
}

type Step = 'status' | 'setup' | 'recovery' | 'disable';

export default function TwoFactorModal({ open, onClose }: Props) {
  const [step, setStep] = useState<Step>('status');
  const [enabled, setEnabled] = useState(false);
  const [secret, setSecret] = useState('');
  const [otpUrl, setOtpUrl] = useState('');
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  // Mỗi lần mở lại: đồng bộ trạng thái từ tài khoản hiện tại và dọn form.
  useEffect(() => {
    if (open) {
      setEnabled(!!authStore.getUser()?.twoFactorEnabled);
      setStep('status');
      setCode('');
      setError('');
      setSecret('');
      setOtpUrl('');
      setRecoveryCodes([]);
    }
  }, [open]);

  const setupMutation = useMutation({
    mutationFn: authService.setup2fa,
    onSuccess: (data) => {
      setSecret(data.secret);
      setOtpUrl(data.otpAuthUrl);
      setStep('setup');
      setError('');
    },
    onError: (e) => setError(getApiError(e, 'Không thể bắt đầu thiết lập. Thử lại sau.')),
  });

  const enableMutation = useMutation({
    mutationFn: () => authService.enable2fa(code.trim()),
    onSuccess: (codes) => {
      setRecoveryCodes(codes);
      setEnabled(true);
      setCode('');
      setStep('recovery');
      setError('');
    },
    onError: (e) => setError(getApiError(e, 'Mã không đúng. Hãy thử lại với mã đang hiện.')),
  });

  const disableMutation = useMutation({
    mutationFn: () => authService.disable2fa(code.trim()),
    onSuccess: () => {
      setEnabled(false);
      setCode('');
      onClose();
    },
    onError: (e) => setError(getApiError(e, 'Mã không đúng.')),
  });

  const copyRecovery = () => {
    navigator.clipboard?.writeText(recoveryCodes.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const busy = setupMutation.isPending || enableMutation.isPending || disableMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && step !== 'recovery') onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {enabled && step === 'status' ? <ShieldCheck size={18} className="text-green-600" />
              : <ShieldCheck size={18} className="text-blue-600" />}
            Bảo mật 2 lớp
          </DialogTitle>
        </DialogHeader>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">{error}</div>
        )}

        {/* ── Trạng thái ── */}
        {step === 'status' && (
          <div className="space-y-4">
            {enabled ? (
              <>
                <p className="text-sm text-slate-600 flex items-center gap-2">
                  <ShieldCheck size={16} className="text-green-600" />
                  Đang <b>bật</b>. Mỗi lần đăng nhập sẽ cần thêm mã từ ứng dụng.
                </p>
                <Button variant="outline" className="w-full text-red-600 border-red-200 hover:bg-red-50"
                  onClick={() => { setStep('disable'); setError(''); }}>
                  <ShieldOff size={16} className="mr-2" /> Tắt bảo mật 2 lớp
                </Button>
              </>
            ) : (
              <>
                <p className="text-sm text-slate-600">
                  Thêm một lớp bảo vệ: ngoài mật khẩu, lúc đăng nhập cần thêm mã 6 số từ ứng dụng
                  Google Authenticator trên điện thoại. Dù mật khẩu bị lộ, không ai vào được nếu
                  không cầm điện thoại của bạn.
                </p>
                <Button className="w-full" disabled={busy} onClick={() => setupMutation.mutate()}>
                  <ShieldCheck size={16} className="mr-2" /> Bật bảo mật 2 lớp
                </Button>
              </>
            )}
          </div>
        )}

        {/* ── Thiết lập: quét QR + nhập mã ── */}
        {step === 'setup' && (
          <div className="space-y-4">
            <ol className="text-sm text-slate-600 space-y-1 list-decimal list-inside">
              <li>Mở ứng dụng Google Authenticator trên điện thoại.</li>
              <li>Quét mã QR dưới đây.</li>
              <li>Nhập mã 6 số đang hiện để xác nhận.</li>
            </ol>
            <div className="flex justify-center bg-white p-4 rounded-lg border">
              {otpUrl && <QRCode value={otpUrl} size={160} />}
            </div>
            <p className="text-xs text-slate-500 text-center">
              Không quét được? Nhập tay khóa này:<br />
              <code className="text-slate-700 break-all">{secret}</code>
            </p>
            <input
              type="text"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Nhập mã 6 số"
              className="w-full px-3 py-2.5 text-center tracking-widest border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50"
            />
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" disabled={busy}
                onClick={() => setStep('status')}>Hủy</Button>
              <Button className="flex-1" disabled={busy || !code.trim()}
                onClick={() => enableMutation.mutate()}>Xác nhận</Button>
            </div>
          </div>
        )}

        {/* ── Mã khôi phục (hiện một lần) ── */}
        {step === 'recovery' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Đã bật xong. <b>Lưu ngay</b> các mã khôi phục dưới đây vào nơi an toàn — dùng để
              đăng nhập khi mất điện thoại. Mỗi mã dùng một lần và <b>chỉ hiện lần này</b>.
            </p>
            <div className="grid grid-cols-2 gap-2 bg-slate-50 border rounded-lg p-3 font-mono text-sm text-slate-800">
              {recoveryCodes.map((c) => <span key={c} className="text-center">{c}</span>)}
            </div>
            <Button variant="outline" className="w-full" onClick={copyRecovery}>
              {copied ? <><Check size={16} className="mr-2 text-green-600" /> Đã sao chép</>
                : <><Copy size={16} className="mr-2" /> Sao chép tất cả</>}
            </Button>
            <Button className="w-full" onClick={onClose}>Tôi đã lưu các mã này</Button>
          </div>
        )}

        {/* ── Tắt: xác nhận bằng mã ── */}
        {step === 'disable' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Nhập một mã hợp lệ (mã 6 số đang hiện hoặc một mã khôi phục) để xác nhận tắt.
            </p>
            <input
              type="text"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Nhập mã xác nhận"
              className="w-full px-3 py-2.5 text-center tracking-widest border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50"
            />
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" disabled={busy}
                onClick={() => { setStep('status'); setError(''); setCode(''); }}>Quay lại</Button>
              <Button className="flex-1 bg-red-600 hover:bg-red-700" disabled={busy || !code.trim()}
                onClick={() => disableMutation.mutate()}>Tắt</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
