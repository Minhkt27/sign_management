import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { hospitalService } from '@/services/hospitalService';
import { Hospital } from '@/shared/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Search, Building2, CheckCircle2, XCircle } from 'lucide-react';
import { StatCard } from '@/shared/components/StatCard';
import { Pagination } from '@/shared/components/Pagination';
import { HospitalTable } from '../components/HospitalTable';
import { HospitalFormDialog, HospitalFormValues } from '../components/HospitalFormDialog';
import { BackupHospitalDialog } from '../components/BackupHospitalDialog';
import { RestoreHospitalDialog } from '../components/RestoreHospitalDialog';
import { tenantBackupService } from '@/services/tenantBackupService';
import { getApiError } from '@/shared/helpers/apiError';

const PAGE_SIZE = 10;

export default function HospitalListPage() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page') ?? '0');
  const setPage = (p: number) => setSearchParams(
    prev => { const n = new URLSearchParams(prev); if (p === 0) n.delete('page'); else n.set('page', String(p)); return n; },
    { replace: true },
  );
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Hospital | null>(null);
  const [backupItem, setBackupItem] = useState<Hospital | null>(null);
  const [restoreItem, setRestoreItem] = useState<Hospital | null>(null);

  const { data: pagedData } = useQuery({
    queryKey: ['hospitals', page, search],
    queryFn: () => hospitalService.getPage(page, PAGE_SIZE, search),
  });

  const hospitals = pagedData?.content ?? [];
  const totalPages = pagedData?.totalPages ?? 0;
  const totalElements = pagedData?.totalElements ?? 0;

  // Ô chọn viện ở AdminLayout dùng query key riêng ('all-hospitals'), nên phải làm mới cả hai.
  const refreshHospitals = () => {
    queryClient.invalidateQueries({ queryKey: ['hospitals'] });
    queryClient.invalidateQueries({ queryKey: ['all-hospitals'] });
  };

  const createMutation = useMutation({
    mutationFn: hospitalService.createHospital,
    onSuccess: () => { refreshHospitals(); setIsDialogOpen(false); },
    onError: (e: unknown) => toast.error(getApiError(e, 'Có lỗi xảy ra khi tạo bệnh viện.')),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: HospitalFormValues }) => hospitalService.updateHospital(id, { ...data, shortCode: data.shortCode ?? undefined }),
    onSuccess: () => { refreshHospitals(); setIsDialogOpen(false); },
    onError: (e: unknown) => toast.error(getApiError(e, 'Có lỗi xảy ra khi cập nhật bệnh viện.')),
  });

  const deleteMutation = useMutation({
    mutationFn: hospitalService.deleteHospital,
    onSuccess: refreshHospitals,
    onError: (e: unknown) => toast.error(getApiError(e, 'Có lỗi xảy ra khi xóa bệnh viện.')),
  });

  const handleOpenCreate = () => { setEditingItem(null); setIsDialogOpen(true); };
  const handleOpenEdit = (hospital: Hospital) => { setEditingItem(hospital); setIsDialogOpen(true); };
  const handleOpenBackup = (hospital: Hospital) => setBackupItem(hospital);
  const handleBackupConfirm = async (passphrase: string) => {
    if (!backupItem) return;
    await tenantBackupService.exportHospital(backupItem.id, passphrase);
    toast.success(`Đã tạo gói sao lưu cho "${backupItem.name}".`);
  };
  const handleOpenRestore = (hospital: Hospital) => setRestoreItem(hospital);
  const handleRestoreConfirm = async (file: File, passphrase: string) => {
    if (!restoreItem) throw new Error('Chưa chọn bệnh viện.');
    const summary = await tenantBackupService.restoreHospital(restoreItem.id, file, passphrase);
    // Khôi phục chạm mọi dữ liệu viện → làm mới mọi query admin đang hiển thị.
    queryClient.invalidateQueries();
    toast.success(`Đã khôi phục "${restoreItem.name}".`);
    return summary;
  };
  const handleDelete = (hospital: Hospital) => {
    if (window.confirm(`Bạn có chắc chắn muốn xóa bệnh viện "${hospital.name}"?`)) deleteMutation.mutate(hospital.id);
  };
  const handleSubmit = (data: HospitalFormValues) => {
    if (editingItem) {
      updateMutation.mutate({ id: editingItem.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const activeCount = hospitals.filter(h => h.active).length;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard label="Tổng bệnh viện" value={totalElements} icon={<Building2 size={24} />} iconBg="bg-blue-50 text-blue-600" />
        <StatCard label="Đang hoạt động" value={activeCount} valueColor="text-emerald-600" icon={<CheckCircle2 size={24} />} iconBg="bg-emerald-50 text-emerald-600" />
        <StatCard label="Ngừng hoạt động" value={hospitals.length - activeCount} valueColor="text-slate-400" icon={<XCircle size={24} />} iconBg="bg-slate-100 text-slate-400" />
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={20} />
            <Input
              type="text"
              name="hospital-search"
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              placeholder="Tìm mã hoặc tên bệnh viện..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              className="pl-11 pr-4 py-3 text-base text-slate-800 placeholder:text-slate-400 border-slate-300 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <Button onClick={handleOpenCreate} className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl py-2.5 flex items-center space-x-2 font-semibold hover:shadow-lg hover:shadow-blue-500/20 active:scale-[0.98]">
            <Plus size={18} /><span>Thêm Bệnh viện</span>
          </Button>
        </div>

        <HospitalTable hospitals={hospitals} page={page} pageSize={PAGE_SIZE} search={search} onEdit={handleOpenEdit} onDelete={handleDelete} onBackup={handleOpenBackup} onRestore={handleOpenRestore} />

        <Pagination page={page} totalPages={totalPages} totalCount={totalElements} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="bệnh viện" />
      </div>

      <HospitalFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        editingItem={editingItem}
        onSubmit={handleSubmit}
        isPending={createMutation.isPending || updateMutation.isPending}
      />

      <BackupHospitalDialog
        open={backupItem !== null}
        onOpenChange={(open) => { if (!open) setBackupItem(null); }}
        hospital={backupItem}
        onConfirm={handleBackupConfirm}
      />

      <RestoreHospitalDialog
        open={restoreItem !== null}
        onOpenChange={(open) => { if (!open) setRestoreItem(null); }}
        hospital={restoreItem}
        onConfirm={handleRestoreConfirm}
      />
    </div>
  );
}
