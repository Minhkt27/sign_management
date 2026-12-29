import { useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { mapService } from '@/services/mapService';
import { locationService } from '@/services/locationService';
import { fileService } from '@/services/fileService';
import { MapFloor } from '@/shared/types';
import { Map, Plus, Pencil, Trash2, Upload, Loader2, Globe } from 'lucide-react';
import { getApiError } from '@/shared/helpers/apiError';
import { getBackendUrl } from '@/shared/helpers/imageUrl';
import { useAdminStore } from '@/app/store/adminStore';

const TITLE_MAX = 100;

function FloorCard({ floor, floorName, onEdit, onDelete }: {
  floor: MapFloor;
  floorName: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const queryClient = useQueryClient();
  const saved = floor.title ?? '';
  const [title, setTitle] = useState(saved);
  const dirty = title.trim() !== saved;

  const saveMutation = useMutation({
    mutationFn: () => mapService.updateFloorTitle(floor.id, title),
    onSuccess: (updated) => {
      setTitle(updated.title ?? '');
      queryClient.invalidateQueries({ queryKey: ['mapFloors'] });
      toast.success(updated.title ? 'Đã lưu tiêu đề' : 'Đã bỏ tiêu đề, trang chỉ đường sẽ hiện tên tầng');
    },
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể lưu tiêu đề')),
  });

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden hover:shadow-md transition-shadow">
      <div className="aspect-video bg-slate-100 overflow-hidden">
        <img src={getBackendUrl(floor.imageUrl)} alt="Mặt bằng" className="w-full h-full object-cover" />
      </div>
      <div className="p-4">
        <p className="font-semibold text-slate-800">{floorName}</p>
        <p className="text-xs text-slate-400 mt-0.5">{floor.imgWidth} × {floor.imgHeight}px</p>

        <label className="block text-xs font-medium text-slate-500 mt-3 mb-1" htmlFor={`floor-title-${floor.id}`}>
          Tiêu đề trên trang chỉ đường
        </label>
        <form
          className="flex gap-2"
          onSubmit={e => { e.preventDefault(); if (dirty) saveMutation.mutate(); }}
        >
          <input
            id={`floor-title-${floor.id}`}
            value={title}
            maxLength={TITLE_MAX}
            onChange={e => setTitle(e.target.value)}
            placeholder={`Để trống: hiện "${floorName}"`}
            className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {dirty && (
            <button type="submit" disabled={saveMutation.isPending}
              className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-sm font-medium px-3 rounded-lg">
              {saveMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : 'Lưu'}
            </button>
          )}
        </form>

        <div className="flex gap-2 mt-3">
          <button
            onClick={onEdit}
            className="flex-1 flex items-center justify-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-sm font-medium py-2 rounded-lg"
          >
            <Pencil size={14} /> Chỉnh sửa
          </button>
          <button
            onClick={onDelete}
            className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MapListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const campusFileInputRef = useRef<HTMLInputElement>(null);
  const { selectedHospitalId } = useAdminStore();
  const hospitalIdParam = selectedHospitalId ?? undefined;

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [buildingId, setBuildingId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<{ url: string; width: number; height: number } | null>(null);
  const [campusUploading, setCampusUploading] = useState(false);

  const { data: floors = [], isLoading } = useQuery({
    queryKey: ['mapFloors', hospitalIdParam],
    queryFn: () => mapService.getAllFloors(hospitalIdParam),
  });

  const { data: locations = [] } = useQuery({
    queryKey: ['locations', hospitalIdParam],
    queryFn: () => locationService.getAllLocations(hospitalIdParam),
  });

  const { data: campusMap } = useQuery({
    queryKey: ['campusMap', hospitalIdParam],
    queryFn: () => mapService.getCampusMap(hospitalIdParam),
  });

  const createCampusMutation = useMutation({
    mutationFn: (data: { imageUrl: string; imgWidth: number; imgHeight: number }) =>
      mapService.createCampusFloor(data, hospitalIdParam),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['campusMap'] }),
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể tạo sơ đồ tổng thể')),
  });

  const deleteCampusMutation = useMutation({
    mutationFn: () => mapService.deleteCampusFloor(hospitalIdParam),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['campusMap'] });
      queryClient.invalidateQueries({ queryKey: ['trash'] });
    },
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể xóa sơ đồ tổng thể')),
  });

  const handleCampusFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCampusUploading(true);
    try {
      const objectUrl = URL.createObjectURL(file);
      const { width, height } = await new Promise<{ width: number; height: number }>((resolve) => {
        const img = new Image();
        img.onload = () => { resolve({ width: img.naturalWidth, height: img.naturalHeight }); URL.revokeObjectURL(objectUrl); };
        img.onerror = () => { resolve({ width: 0, height: 0 }); URL.revokeObjectURL(objectUrl); };
        img.src = objectUrl;
      });
      const url = await fileService.uploadFile(file, 'FLOOR_MAP');
      createCampusMutation.mutate({ imageUrl: url, imgWidth: width, imgHeight: height });
    } catch (err) {
      toast.error(getApiError(err, 'Upload ảnh thất bại'));
    } finally {
      setCampusUploading(false);
      if (campusFileInputRef.current) campusFileInputRef.current.value = '';
    }
  };

  const createMutation = useMutation({
    mutationFn: mapService.createFloor,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mapFloors'] });
      setShowCreateForm(false);
      setBuildingId('');
      setLocationId('');
      setUploadedImage(null);
    },
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể tạo sơ đồ')),
  });

  const deleteMutation = useMutation({
    mutationFn: mapService.deleteFloor,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mapFloors'] });
      queryClient.invalidateQueries({ queryKey: ['trash'] });
    },
    onError: (e: unknown) => toast.error(getApiError(e, 'Không thể xóa sơ đồ')),
  });

  const readImageDimensions = (file: File): Promise<{ width: number; height: number }> =>
    new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve({ width: img.naturalWidth, height: img.naturalHeight }); URL.revokeObjectURL(objectUrl); };
      img.onerror = () => { resolve({ width: 0, height: 0 }); URL.revokeObjectURL(objectUrl); };
      img.src = objectUrl;
    });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      // Đọc kích thước từ file local trước — không phụ thuộc vào URL server có load được không
      const { width, height } = await readImageDimensions(file);
      const url = await fileService.uploadFile(file, 'FLOOR_MAP');
      setUploadedImage({ url, width, height });
    } catch (err) {
      toast.error(getApiError(err, 'Upload ảnh thất bại'));
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = () => {
    if (!locationId || !uploadedImage) return;
    createMutation.mutate({
      locationId: Number(locationId),
      imageUrl: uploadedImage.url,
      imgWidth: uploadedImage.width,
      imgHeight: uploadedImage.height,
    });
  };

  const handleDelete = (floor: MapFloor) => {
    if (window.confirm('Xóa sơ đồ này cùng toàn bộ điểm/đường đi?\n\nSơ đồ sẽ vào Thùng rác — có thể khôi phục lại.')) {
      deleteMutation.mutate(floor.id);
    }
  };

  const getLocationName = (locationId: number) =>
    locations.find(l => l.id === locationId)?.name ?? `Location #${locationId}`;

  const groupedFloors = useMemo(() => {
    const groups: { [buildingId: string]: MapFloor[] } = {};
    const unassigned: MapFloor[] = [];

    floors.forEach(floor => {
      const floorLoc = locations.find(l => l.id === floor.locationId);
      if (floorLoc && floorLoc.parentId) {
        const bId = floorLoc.parentId;
        if (!groups[bId]) groups[bId] = [];
        groups[bId].push(floor);
      } else {
        unassigned.push(floor);
      }
    });

    return { groups, unassigned };
  }, [floors, locations]);

  return (
    <div className="space-y-6">
      <p className="text-slate-500 text-sm">Thiết lập sơ đồ mặt bằng và nodes dẫn đường</p>

      {/* 1. Campus map section */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Globe size={18} className="text-amber-600" />
            <h2 className="font-semibold text-slate-700">1. Sơ đồ tổng thể bệnh viện</h2>
            <span className="text-xs text-slate-400">(dùng cho chỉ đường liên tòa)</span>
          </div>
          {campusMap ? (
            <div className="flex gap-2">
              <button
                onClick={() => navigate(`/admin/assets/tree/map/${campusMap.floor.id}/edit`)}
                className="flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 text-sm font-medium px-3 py-1.5 rounded-lg"
              >
                <Pencil size={14} /> Chỉnh sửa
              </button>
              <button
                onClick={() => { if (window.confirm('Xóa sơ đồ tổng thể cùng toàn bộ điểm/đường đi?\n\nSơ đồ sẽ vào Thùng rác — có thể khôi phục lại.')) deleteCampusMutation.mutate(); }}
                className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ) : (
            <div>
              <input ref={campusFileInputRef} type="file" accept="image/*" className="hidden" onChange={handleCampusFileChange} />
              <button
                onClick={() => campusFileInputRef.current?.click()}
                disabled={campusUploading || createCampusMutation.isPending}
                className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 disabled:bg-amber-300 text-white text-sm font-medium px-4 py-2 rounded-xl"
              >
                {campusUploading || createCampusMutation.isPending
                  ? <Loader2 size={15} className="animate-spin" />
                  : <Upload size={15} />}
                Upload sơ đồ tổng thể
              </button>
            </div>
          )}
        </div>

        {campusMap ? (
          <div className="flex gap-4 items-start">
            <img
              src={getBackendUrl(campusMap.floor.imageUrl)}
              alt="Campus map"
              className="max-h-40 rounded-xl border border-slate-200 object-contain"
            />
            <div className="text-sm text-slate-500 space-y-1">
              <p>{campusMap.floor.imgWidth} × {campusMap.floor.imgHeight}px</p>
              <p>{campusMap.nodes.length} node · {campusMap.edges.length} đường nối</p>
              <p className="text-xs text-slate-400">
                {campusMap.nodes.filter(n => n.type === 'ENTRANCE').length} cổng tòa nhà được đánh dấu
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-400">Chưa có sơ đồ tổng thể. Upload ảnh mặt bằng toàn khuôn viên để bắt đầu.</p>
        )}
      </div>

      {/* 2. Floor maps section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-700">2. Sơ đồ từng tầng</h2>
          <button
            onClick={() => setShowCreateForm(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-semibold text-sm"
          >
            <Plus size={18} /> Tạo sơ đồ mới
          </button>
        </div>

        {/* Create form */}
        {showCreateForm && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex gap-3 max-w-xl">
            <div className="flex-1">
              <label className="block text-sm font-medium text-slate-600 mb-1.5">Tòa nhà</label>
              <select
                value={buildingId}
                onChange={e => { setBuildingId(e.target.value); setLocationId(''); }}
                className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Chọn tòa nhà —</option>
                {locations.filter(l => l.type === 'BUILDING').map(loc => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </div>

            <div className="flex-1">
              <label className="block text-sm font-medium text-slate-600 mb-1.5">Tầng</label>
              <select
                value={locationId}
                onChange={e => setLocationId(e.target.value)}
                disabled={!buildingId}
                className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="">— Chọn tầng —</option>
                {locations
                  .filter(l => l.type === 'FLOOR' && l.parentId === Number(buildingId))
                  .map(loc => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Ảnh mặt bằng</label>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="flex items-center gap-2 border border-dashed border-slate-300 hover:border-blue-400 text-slate-600 hover:text-blue-600 px-4 py-3 rounded-xl text-sm transition-colors"
            >
              {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              {uploading ? 'Đang upload...' : 'Chọn ảnh mặt bằng'}
            </button>
            {uploadedImage && (
              <div className="mt-3">
                <img src={getBackendUrl(uploadedImage.url)} alt="Preview" className="max-h-48 rounded-lg border border-slate-200" />
                <p className="text-xs text-slate-400 mt-1">{uploadedImage.width} × {uploadedImage.height}px</p>
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              onClick={handleCreate}
              disabled={!locationId || !uploadedImage || createMutation.isPending}
              className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white px-5 py-2 rounded-xl text-sm font-medium"
            >
              {createMutation.isPending ? 'Đang tạo...' : 'Tạo sơ đồ'}
            </button>
            <button
              onClick={() => { setShowCreateForm(false); setUploadedImage(null); setLocationId(''); setBuildingId(''); }}
              className="border border-slate-300 text-slate-600 hover:bg-slate-50 px-5 py-2 rounded-xl text-sm"
            >
              Hủy
            </button>
          </div>
        </div>
      )}

      {/* Floor list */}
      {isLoading ? (
        <div className="text-center py-12 text-slate-500">Đang tải...</div>
      ) : floors.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          <Map size={40} className="mx-auto mb-3 opacity-40" />
          <p>Chưa có sơ đồ nào. Tạo sơ đồ đầu tiên!</p>
        </div>
      ) : (
        <div className="space-y-8">
          {Object.entries(groupedFloors.groups).map(([bId, bFloors]) => {
            const buildingLoc = locations.find(l => l.id === Number(bId));
            const buildingName = buildingLoc ? buildingLoc.name : `Tòa nhà #${bId}`;
            return (
              <div key={bId} className="space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="text-xl">🏢</span>
                  <h3 className="font-bold text-lg text-slate-800">{buildingName}</h3>
                  <span className="bg-slate-100 text-slate-500 text-xs font-bold px-2 py-0.5 rounded-full">{bFloors.length} sơ đồ</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {bFloors.map(floor => (
                    <FloorCard key={floor.id} floor={floor} floorName={getLocationName(floor.locationId!)}
                      onEdit={() => navigate(`/admin/assets/tree/map/${floor.id}/edit`)}
                      onDelete={() => handleDelete(floor)} />
                  ))}
                </div>
              </div>
            );
          })}

          {groupedFloors.unassigned.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                <span className="text-xl">📁</span>
                <h3 className="font-bold text-lg text-slate-800">Chưa phân loại tòa nhà</h3>
                <span className="bg-slate-100 text-slate-500 text-xs font-bold px-2 py-0.5 rounded-full">{groupedFloors.unassigned.length} sơ đồ</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {groupedFloors.unassigned.map(floor => (
                  <FloorCard key={floor.id} floor={floor} floorName={getLocationName(floor.locationId!)}
                    onEdit={() => navigate(`/admin/assets/tree/map/${floor.id}/edit`)}
                    onDelete={() => handleDelete(floor)} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
