import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Trash2, Signpost, FolderTree, RotateCcw, Clock, Map } from 'lucide-react';
import { trashService, AssetTrashView, LocationTrashView, FloorTrashView } from '@/services/trashService';
import { useAdminStore } from '@/app/store/adminStore';
import { authStore, getPermissionsFromToken } from '@/app/store/authStore';
import { getApiError } from '@/shared/helpers/apiError';
import { StatCard } from '@/shared/components/StatCard';
import { Button } from '@/components/ui/button';
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from '@/components/ui/table';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN');

/** Số ngày còn lại trước khi bị dọn vĩnh viễn (làm tròn lên; không âm). */
const daysLeft = (purgeAt: string) =>
  Math.max(0, Math.ceil((new Date(purgeAt).getTime() - Date.now()) / 86_400_000));

function DaysLeftBadge({ purgeAt }: { purgeAt: string }) {
  const days = daysLeft(purgeAt);
  const urgent = days <= 2;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
        urgent ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'
      }`}
      title={`Tự động xóa vĩnh viễn vào ${formatDate(purgeAt)}`}
    >
      <Clock size={12} />
      {days === 0 ? 'Xóa trong hôm nay' : `Còn ${days} ngày`}
    </span>
  );
}

export default function TrashPage() {
  const queryClient = useQueryClient();
  const { selectedHospitalId } = useAdminStore();
  const hospitalIdParam = selectedHospitalId ?? undefined;

  const permissions = getPermissionsFromToken(authStore.getToken());
  const canRestoreAsset = permissions.includes('ASSET_MANAGE');
  const canRestoreLocation = permissions.includes('MAP_MANAGE');
  const canRestoreFloor = permissions.includes('MAP_MANAGE');

  const { data, isLoading } = useQuery({
    queryKey: ['trash', hospitalIdParam],
    queryFn: () => trashService.getTrash(hospitalIdParam),
  });

  const assets = data?.assets ?? [];
  const locations = data?.locations ?? [];
  const floors = data?.floors ?? [];

  const restoreAssetMutation = useMutation({
    mutationFn: trashService.restoreAsset,
    onSuccess: () => {
      toast.success('Đã khôi phục biển báo.');
      queryClient.invalidateQueries({ queryKey: ['trash'] });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    },
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể khôi phục biển báo.')),
  });

  const restoreLocationMutation = useMutation({
    mutationFn: trashService.restoreLocation,
    onSuccess: () => {
      toast.success('Đã khôi phục vị trí.');
      queryClient.invalidateQueries({ queryKey: ['trash'] });
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      queryClient.invalidateQueries({ queryKey: ['locationTree'] });
      queryClient.invalidateQueries({ queryKey: ['mapFloors'] });
    },
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể khôi phục vị trí.')),
  });

  const restoreFloorMutation = useMutation({
    mutationFn: trashService.restoreFloor,
    onSuccess: () => {
      toast.success('Đã khôi phục sơ đồ.');
      queryClient.invalidateQueries({ queryKey: ['trash'] });
      queryClient.invalidateQueries({ queryKey: ['mapFloors'] });
      queryClient.invalidateQueries({ queryKey: ['campusMap'] });
    },
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể khôi phục sơ đồ.')),
  });

  const handleRestoreAsset = (a: AssetTrashView) => {
    if (window.confirm(`Khôi phục biển báo "${a.name || a.code}" về danh sách đang dùng?`)) {
      restoreAssetMutation.mutate(a.id);
    }
  };

  const handleRestoreLocation = (l: LocationTrashView) => {
    const parts: string[] = [];
    if (l.itemCount > 1) parts.push(`${l.itemCount} vị trí`);
    if (l.assetCount > 0) parts.push(`${l.assetCount} biển báo`);
    if (l.floorCount > 0) parts.push(`${l.floorCount} sơ đồ tầng`);
    const extra = parts.length > 0 ? ` (gồm ${parts.join(', ')})` : '';
    if (window.confirm(`Khôi phục vị trí "${l.rootName}"${extra} về sơ đồ?`)) {
      restoreLocationMutation.mutate(l.batchId);
    }
  };

  const handleRestoreFloor = (f: FloorTrashView) => {
    const extra = f.nodeCount > 0 ? ` (kèm ${f.nodeCount} điểm)` : '';
    if (window.confirm(`Khôi phục "${f.name}"${extra}?`)) {
      restoreFloorMutation.mutate(f.id);
    }
  };

  const isEmpty = !isLoading && assets.length === 0 && locations.length === 0 && floors.length === 0;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard label="Biển báo đã xóa" value={assets.length} icon={<Signpost size={24} />} iconBg="bg-blue-50 text-blue-600" />
        <StatCard label="Vị trí đã xóa" value={locations.length} icon={<FolderTree size={24} />} iconBg="bg-violet-50 text-violet-600" />
        <StatCard label="Sơ đồ đã xóa" value={floors.length} icon={<Map size={24} />} iconBg="bg-emerald-50 text-emerald-600" />
        <StatCard label="Tổng mục trong thùng rác" value={assets.length + locations.length + floors.length} valueColor="text-slate-400" icon={<Trash2 size={24} />} iconBg="bg-slate-100 text-slate-400" />
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm">
        <p className="text-sm text-slate-500">
          Dữ liệu đã xóa được giữ tạm trong thùng rác và <strong>tự động xóa vĩnh viễn</strong> khi hết hạn.
          Trong thời gian đó bạn có thể khôi phục lại. Ảnh của biển báo chỉ bị xóa khi dọn vĩnh viễn.
        </p>
      </div>

      {isLoading && (
        <div className="text-center text-slate-400 py-12">Đang tải thùng rác...</div>
      )}

      {isEmpty && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm py-16 flex flex-col items-center gap-3 text-slate-400">
          <Trash2 size={48} className="text-slate-300" />
          <p className="text-base font-medium">Thùng rác trống</p>
          <p className="text-sm">Các biển báo và vị trí bạn xóa sẽ xuất hiện ở đây.</p>
        </div>
      )}

      {!isLoading && assets.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
            <Signpost size={18} className="text-blue-600" />
            <h3 className="font-bold text-slate-800">Biển báo đã xóa</h3>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tên / Mã</TableHead>
                <TableHead>Người xóa</TableHead>
                <TableHead>Ngày xóa</TableHead>
                <TableHead>Thời hạn</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assets.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>
                    <div className="font-semibold text-slate-800">{a.name || '(không tên)'}</div>
                    <div className="text-xs text-slate-400">{a.code}</div>
                  </TableCell>
                  <TableCell className="text-sm text-slate-600">{a.deletedByName ?? '—'}</TableCell>
                  <TableCell className="text-sm text-slate-500">{formatDate(a.deletedAt)}</TableCell>
                  <TableCell><DaysLeftBadge purgeAt={a.purgeAt} /></TableCell>
                  <TableCell className="text-right">
                    {canRestoreAsset && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRestoreAsset(a)}
                        disabled={restoreAssetMutation.isPending}
                        className="gap-1.5"
                      >
                        <RotateCcw size={15} /> Khôi phục
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      {!isLoading && locations.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
            <FolderTree size={18} className="text-violet-600" />
            <h3 className="font-bold text-slate-800">Vị trí đã xóa</h3>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tên / Mã</TableHead>
                <TableHead>Số vị trí</TableHead>
                <TableHead>Người xóa</TableHead>
                <TableHead>Ngày xóa</TableHead>
                <TableHead>Thời hạn</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {locations.map((l) => (
                <TableRow key={l.batchId}>
                  <TableCell>
                    <div className="font-semibold text-slate-800">{l.rootName}</div>
                    <div className="text-xs text-slate-400">{l.rootCode}</div>
                  </TableCell>
                  <TableCell className="text-sm text-slate-600">
                    <div>{l.itemCount > 1 ? `${l.itemCount} vị trí (cả cây)` : '1 vị trí'}</div>
                    {l.assetCount > 0 && (
                      <div className="text-xs text-slate-400">kèm {l.assetCount} biển báo</div>
                    )}
                    {l.floorCount > 0 && (
                      <div className="text-xs text-slate-400">kèm {l.floorCount} sơ đồ tầng</div>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-slate-600">{l.deletedByName ?? '—'}</TableCell>
                  <TableCell className="text-sm text-slate-500">{formatDate(l.deletedAt)}</TableCell>
                  <TableCell><DaysLeftBadge purgeAt={l.purgeAt} /></TableCell>
                  <TableCell className="text-right">
                    {canRestoreLocation && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRestoreLocation(l)}
                        disabled={restoreLocationMutation.isPending}
                        className="gap-1.5"
                      >
                        <RotateCcw size={15} /> Khôi phục
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      {!isLoading && floors.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
            <Map size={18} className="text-emerald-600" />
            <h3 className="font-bold text-slate-800">Sơ đồ đã xóa</h3>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sơ đồ</TableHead>
                <TableHead>Số điểm</TableHead>
                <TableHead>Người xóa</TableHead>
                <TableHead>Ngày xóa</TableHead>
                <TableHead>Thời hạn</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {floors.map((f) => (
                <TableRow key={f.id}>
                  <TableCell>
                    <div className="font-semibold text-slate-800">{f.name}</div>
                    {f.campus && <div className="text-xs text-slate-400">Sơ đồ tổng thể</div>}
                  </TableCell>
                  <TableCell className="text-sm text-slate-600">{f.nodeCount} điểm</TableCell>
                  <TableCell className="text-sm text-slate-600">{f.deletedByName ?? '—'}</TableCell>
                  <TableCell className="text-sm text-slate-500">{formatDate(f.deletedAt)}</TableCell>
                  <TableCell><DaysLeftBadge purgeAt={f.purgeAt} /></TableCell>
                  <TableCell className="text-right">
                    {canRestoreFloor && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRestoreFloor(f)}
                        disabled={restoreFloorMutation.isPending}
                        className="gap-1.5"
                      >
                        <RotateCcw size={15} /> Khôi phục
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
