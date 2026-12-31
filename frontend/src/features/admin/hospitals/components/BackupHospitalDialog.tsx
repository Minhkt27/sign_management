import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Archive, AlertTriangle, Loader2 } from 'lucide-react';
import { Hospital } from '@/shared/types';

const MIN_PASSPHRASE_LENGTH = 10;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hospital: Hospital | null;
  onConfirm: (passphrase: string) => Promise<void>;
}

export function BackupHospitalDialog({ open, onOpenChange, hospital, onConfirm }: Props) {
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPassphrase('');
      setConfirm('');
      setBusy(false);
      setError(null);
    }
  }, [open]);

  const tooShort = passphrase.length > 0 && passphrase.length < MIN_PASSPHRASE_LENGTH;
  const mismatch = confirm.length > 0 && passphrase !== confirm;
  const canSubmit =
    !busy && passphrase.length >= MIN_PASSPHRASE_LENGTH && passphrase === confirm;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(passphrase);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sao lưu thất bại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Archive size={18} className="text-blue-600" />
            Sao lưu bệnh viện
          </DialogTitle>
          <DialogDescription>
            Tạo gói sao lưu đã mã hóa cho <strong>{hospital?.name}</strong> (mã {hospital?.shortCode}).
            Gói gồm cấu hình, người dùng, phiếu bảo trì và ảnh của viện.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/*
            Mồi tên đăng nhập cho trình quản lý mật khẩu. Dialog này chỉ có ô type="password",
            nên nếu thiếu ô text này, trình duyệt sẽ đổ "username" (tên tài khoản đang đăng nhập)
            vào ô text duy nhất đang hiển thị trên trang — ô tìm kiếm bệnh viện — khiến danh sách
            bị lọc rỗng. Ô này hứng autofill đó. Đặt ra ngoài màn hình nhưng GIỮ kích thước thật
            (không dùng display:none/sr-only vì Chrome bỏ qua field bị ẩn hẳn hoặc bị clip).
          */}
          <input
            type="text"
            name="username"
            autoComplete="username"
            tabIndex={-1}
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: '1rem', height: '1rem', opacity: 0 }}
          />
          <div className="flex gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <span>
              Passphrase này dùng để mã hóa gói. Hệ thống <strong>không lưu lại</strong> — hãy cất
              giữ cẩn thận. Mất passphrase là không thể khôi phục được gói sao lưu.
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700">Passphrase</label>
            <Input
              type="password"
              autoComplete="new-password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder={`Tối thiểu ${MIN_PASSPHRASE_LENGTH} ký tự`}
            />
            {tooShort && (
              <p className="text-xs text-red-600">Passphrase phải dài ít nhất {MIN_PASSPHRASE_LENGTH} ký tự.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700">Nhập lại passphrase</label>
            <Input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Nhập lại để xác nhận"
            />
            {mismatch && <p className="text-xs text-red-600">Hai lần nhập chưa khớp.</p>}
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-2.5">{error}</p>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Hủy
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Archive size={16} />}
            {busy ? 'Đang tạo gói...' : 'Tải gói sao lưu'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
