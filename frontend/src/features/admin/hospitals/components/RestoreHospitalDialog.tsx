import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RotateCcw, AlertTriangle, Loader2, CheckCircle2 } from 'lucide-react';
import { Hospital } from '@/shared/types';
import { RestoreSummary } from '@/services/tenantBackupService';

const MIN_PASSPHRASE_LENGTH = 10;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hospital: Hospital | null;
  onConfirm: (file: File, passphrase: string) => Promise<RestoreSummary>;
}

export function RestoreHospitalDialog({ open, onOpenChange, hospital, onConfirm }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<RestoreSummary | null>(null);

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFile(null);
      setPassphrase('');
      setConfirmCode('');
      setBusy(false);
      setError(null);
      setSummary(null);
    }
  }, [open]);

  const codeMatches = !!hospital?.shortCode && confirmCode.trim() === hospital.shortCode;
  const canSubmit = !busy && file !== null && passphrase.length >= MIN_PASSPHRASE_LENGTH && codeMatches;

  const handleSubmit = async () => {
    if (!canSubmit || !file) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onConfirm(file, passphrase);
      setSummary(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Khôi phục thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const totalRows = summary
    ? Object.values(summary.insertedCounts).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw size={18} className="text-red-600" />
            Khôi phục bệnh viện
          </DialogTitle>
          <DialogDescription>
            Khôi phục <strong>{hospital?.name}</strong> (mã {hospital?.shortCode}) từ gói sao lưu.
          </DialogDescription>
        </DialogHeader>

        {summary ? (
          <div className="space-y-4 py-2">
            <div className="flex gap-2 rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
              <span>Khôi phục thành công — đã nạp lại <strong>{totalRows}</strong> bản ghi.</span>
            </div>
            <ul className="text-sm text-slate-600 space-y-1">
              <li>Ảnh đã đẩy lại: <strong>{summary.imagesRestored}</strong>{summary.imagesFailed > 0 && <span className="text-amber-600"> (lỗi {summary.imagesFailed})</span>}</li>
              <li className="break-all">Bản chụp an toàn (trên server): <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">{summary.safetySnapshotFilename}</code></li>
            </ul>
            <div className="flex justify-end">
              <Button onClick={() => onOpenChange(false)} className="bg-blue-600 hover:bg-blue-700 text-white">Đóng</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {/*
              Mồi tên đăng nhập cho trình quản lý mật khẩu: ô type="password" ở dưới khiến trình
              duyệt tìm một ô text để đổ "username" vào. Ô "gõ mã viện" nằm SAU ô mật khẩu nên
              không được chọn; nếu thiếu ô mồi này, trình duyệt với tay ra ô tìm kiếm ngoài trang.
              Đặt ngoài màn hình nhưng giữ kích thước thật để Chrome nhận làm đích.
            */}
            <input
              type="text"
              name="username"
              autoComplete="username"
              tabIndex={-1}
              aria-hidden="true"
              style={{ position: 'absolute', left: '-9999px', width: '1rem', height: '1rem', opacity: 0 }}
            />
            <div className="flex gap-2 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <span>
                Thao tác này <strong>GHI ĐÈ toàn bộ dữ liệu hiện tại</strong> của viện (biển báo, vị trí,
                sơ đồ, người dùng, phiếu bảo trì) bằng dữ liệu trong gói. Hệ thống tự tạo một bản chụp
                an toàn trước khi ghi đè.
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700">Tệp gói sao lưu (.sigbak)</label>
              <input
                type="file"
                accept=".sigbak"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-slate-200"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700">Passphrase của gói</label>
              <Input
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Nhập passphrase đã dùng khi sao lưu"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700">
                Gõ mã viện <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">{hospital?.shortCode}</code> để xác nhận
              </label>
              <Input
                name="hospital-confirm-code"
                autoComplete="off"
                value={confirmCode}
                onChange={(e) => setConfirmCode(e.target.value)}
                placeholder="Nhập đúng mã viện"
              />
            </div>

            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-2.5">{error}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Hủy</Button>
              <Button
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="bg-red-600 hover:bg-red-700 text-white flex items-center gap-2"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
                {busy ? 'Đang khôi phục...' : 'Khôi phục (ghi đè)'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
