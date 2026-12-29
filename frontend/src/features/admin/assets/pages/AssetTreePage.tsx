import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient, useQueries } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { locationService } from '@/services/locationService';
import { assetService, MAX_TREE_ASSETS } from '@/services/assetService';
import { signTypeService } from '@/services/signTypeService';
import { getBackendUrl } from '@/shared/helpers/imageUrl';
import { getApiError } from '@/shared/helpers/apiError';
import { Location, Asset, SignType } from '@/shared/types';
import { useAdminStore } from '@/app/store/adminStore';
import { ImportExcelDialog } from '@/shared/components/ImportExcelDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronRight, ChevronDown, FolderOpen, Tag, Plus, Pencil, Trash2, Search, X, ExternalLink, MapPin, Package, Ruler, Calendar, Building } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export default function AssetTreePage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { selectedHospitalId } = useAdminStore();
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Record<number, boolean>>({});
  const hasAutoExpanded = useRef(false);

  // Create Location State
  const [isLocDialogOpen, setIsLocDialogOpen] = useState(false);
  const [newLocName, setNewLocName] = useState('');
  const [newLocDesc, setNewLocDesc] = useState('');
  const [parentId, setParentId] = useState<number | null>(null);
  const [newLocType, setNewLocType] = useState<Location['type'] | undefined>(undefined);

  // Edit Location State
  const [isEditLocDialogOpen, setIsEditLocDialogOpen] = useState(false);
  const [editLocName, setEditLocName] = useState('');
  const [editLocDesc, setEditLocDesc] = useState('');
  const [editLocCode, setEditLocCode] = useState('');
  const [editLocId, setEditLocId] = useState<number | null>(null);

  // Search Term State
  const [searchTerm, setSearchTerm] = useState('');

  // Queries
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations', selectedHospitalId],
    queryFn: () => locationService.getAllLocations(selectedHospitalId),
  });

  // Tự mở các vị trí gốc (không có parent, VD Tòa nhà) ngay khi tải xong — không hard-code ID
  // cụ thể vì ID thật phụ thuộc dữ liệu từng viện, không phải lúc nào cũng là 1/2.
  useEffect(() => {
    if (hasAutoExpanded.current || locations.length === 0) return;
    hasAutoExpanded.current = true;
    const rootIds = locations.filter(l => !l.parentId).map(l => l.id);
    setExpandedNodes(prev => {
      const next = { ...prev };
      rootIds.forEach(id => { next[id] = true; });
      return next;
    });
  }, [locations]);

  // Chỉ load TẤT CẢ assets khi đang search — khi không search thì lazy load theo location
  const { data: searchAssets = [] } = useQuery<Asset[]>({
    queryKey: ['assets', 'all', selectedHospitalId],
    queryFn: () => assetService.getAllAssets(selectedHospitalId ?? undefined),
    enabled: !!searchTerm.trim(),
  });

  // Backend cắt danh sách này ở MAX_TREE_ASSETS bản ghi. Chạm đúng trần gần như chắc chắn
  // nghĩa là còn biển hiệu bị bỏ lại ngoài, và khi đó kết quả tìm kiếm thiếu — phải nói ra
  // thay vì để người dùng tin rằng không tìm thấy nghĩa là không tồn tại.
  const isSearchResultTruncated = !!searchTerm.trim() && searchAssets.length >= MAX_TREE_ASSETS;

  // Lazy load assets theo từng location đang được expand
  const expandedNodeIds = Object.keys(expandedNodes)
    .filter(id => expandedNodes[Number(id)])
    .map(Number);

  const locationAssetQueries = useQueries({
    queries: expandedNodeIds.map(locId => ({
      queryKey: ['locationAssets', locId],
      queryFn: () => assetService.getAssetsByLocation(locId, 0, 200).then(r => r.content),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const assetsByLocation = new Map<number, Asset[]>();
  expandedNodeIds.forEach((locId, i) => {
    assetsByLocation.set(locId, locationAssetQueries[i]?.data ?? []);
  });

  const { data: signTypes = [] } = useQuery<SignType[]>({
    queryKey: ['signTypes', selectedHospitalId],
    queryFn: () => signTypeService.getAllSignTypes(selectedHospitalId ?? undefined),
  });

  const signTypeMap = new Map(signTypes.map(st => [st.id, st.name]));

  // Find matching assets and locations for tree filtering
  const getSearchFilteredData = () => {
    if (!searchTerm.trim()) {
      return {
        visibleLocIds: null,
        expandedLocIds: null,
        matchingAssetIds: null,
      };
    }

    const term = searchTerm.toLowerCase().trim();

    // 1. Find matching assets (searchAssets có dữ liệu vì enabled: !!searchTerm.trim())
    const matchingAssets = searchAssets.filter(a => {
      return (
        a.assetCode.toLowerCase().includes(term) ||
        (a.description && a.description.toLowerCase().includes(term)) ||
        (a.material && a.material.toLowerCase().includes(term)) ||
        (a.size && a.size.toLowerCase().includes(term))
      );
    });
    const matchingAssetIds = new Set(matchingAssets.map(a => a.id));

    // 2. Find matching locations
    const matchingLocs = locations.filter(l => {
      return (
        l.name.toLowerCase().includes(term) ||
        (l.locationCode && l.locationCode.toLowerCase().includes(term)) ||
        (l.description && l.description.toLowerCase().includes(term))
      );
    });

    const visibleLocIds = new Set<number>();
    const expandedLocIds = new Set<number>();

    // When a location matches: expand it and make entire subtree visible
    const addSubtreeVisible = (locId: number) => {
      const children = locations.filter(l => l.parentId === locId);
      children.forEach(child => {
        visibleLocIds.add(child.id);
        expandedLocIds.add(locId); // expand parent so children show
        addSubtreeVisible(child.id);
      });
      // Show all assets at this location (not just search-matching ones)
      searchAssets.filter(a => a.location?.id === locId).forEach(a => matchingAssetIds.add(a.id));
    };

    matchingLocs.forEach(l => {
      visibleLocIds.add(l.id);
      expandedLocIds.add(l.id); // expand the matched location itself
      addSubtreeVisible(l.id);
    });

    // Add locations containing matching assets
    matchingAssets.forEach(a => {
      if (a.location?.id) {
        visibleLocIds.add(a.location.id);
      }
    });

    // Trace up ancestor paths to make them visible and expanded
    const traceAncestors = (locId: number) => {
      const loc = locations.find(l => l.id === locId);
      if (loc && loc.parentId) {
        visibleLocIds.add(loc.parentId);
        expandedLocIds.add(loc.parentId);
        traceAncestors(loc.parentId);
      }
    };

    Array.from(visibleLocIds).forEach(id => traceAncestors(id));

    return {
      visibleLocIds,
      expandedLocIds,
      matchingAssetIds,
    };
  };

  const { visibleLocIds, expandedLocIds, matchingAssetIds } = getSearchFilteredData();

  // Mutations
  const createLocMutation = useMutation({
    mutationFn: locationService.createLocation,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setNewLocName('');
      setNewLocDesc('');
      setIsLocDialogOpen(false);
      toast.success('Đã thêm vị trí');
    },
    onError: (error: unknown) => toast.error(getApiError(error, 'Không thể thêm vị trí.')),
  });

  const updateLocMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<Location> }) =>
      locationService.updateLocation(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setIsEditLocDialogOpen(false);
      setEditLocName('');
      setEditLocDesc('');
      setEditLocCode('');
      setEditLocId(null);
    },
    onError: (error: unknown) => toast.error(getApiError(error, 'Có lỗi xảy ra khi cập nhật vị trí.')),
  });

  const deleteLocMutation = useMutation({
    mutationFn: locationService.deleteLocation,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
    },
    onError: (error: unknown) => toast.error(getApiError(error, 'Có lỗi xảy ra khi xóa vị trí.')),
  });

  const toggleExpand = (locId: number) => {
    setExpandedNodes(prev => ({
      ...prev,
      [locId]: !prev[locId]
    }));
  };

  const handleCreateLocation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName) return;

    createLocMutation.mutate({
      name: newLocName,
      parentId,
      description: newLocDesc,
      type: newLocType
    });
  };

  const openCreateLocDialog = (parentLocId: number | null) => {
    setParentId(parentLocId);
    
    // Auto-select type based on parent
    const pLoc = locations.find(l => l.id === parentLocId);
    if (!pLoc) setNewLocType('BUILDING');
    else if (pLoc.type === 'BUILDING') setNewLocType('FLOOR');
    else if (pLoc.type === 'FLOOR') setNewLocType('DEPARTMENT');
    else if (pLoc.type === 'DEPARTMENT') setNewLocType('ROOM');
    else setNewLocType('ROOM');
    
    setIsLocDialogOpen(true);
  };

  const openEditLocDialog = (loc: Location) => {
    setEditLocId(loc.id);
    setEditLocName(loc.name);
    setEditLocDesc(loc.description || '');
    setEditLocCode(loc.locationCode ?? '');
    setIsEditLocDialogOpen(true);
  };

  const handleEditLocation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLocId || !editLocName) return;

    updateLocMutation.mutate({
      id: editLocId,
      data: {
        name: editLocName,
        locationCode: editLocCode,
        description: editLocDesc,
      }
    });
  };

  const handleDeleteLocation = async (loc: Location) => {
    const hasChildren = locations.some(l => l.parentId === loc.id);
    if (!hasChildren) {
      if (window.confirm(`Xóa vị trí "${loc.name}"?\n\nVị trí cùng biển báo và sơ đồ tầng trong đó sẽ vào Thùng rác — có thể khôi phục lại.`)) {
        deleteLocMutation.mutate({ id: loc.id });
      }
      return;
    }
    // Có vị trí con: hỏi server xem xoá sẽ kéo theo những gì, rồi mới hỏi người dùng.
    try {
      const impact = await locationService.getDeleteImpact(loc.id);
      if (impact.blockers.length > 0) {
        toast.error(`Không thể xóa "${loc.name}" vì trong đó vẫn còn ${impact.blockers.join(', ')}. Hãy chuyển hoặc xóa các dữ liệu đó trước.`);
        return;
      }
      const breakdown = Object.entries(impact.descendantsByType).map(([type, n]) => `${n} ${type.toLowerCase()}`).join(', ');
      const extras: string[] = [];
      if (impact.assetCount > 0) extras.push(`${impact.assetCount} biển báo`);
      if (impact.floorCount > 0) extras.push(`${impact.floorCount} sơ đồ tầng`);
      const extraNote = extras.length > 0 ? ` và ${extras.join(', ')}` : '';
      if (window.confirm(`Xóa "${loc.name}" cùng ${impact.descendantCount} vị trí con bên trong (${breakdown})${extraNote}?\n\nTất cả sẽ vào Thùng rác — có thể khôi phục lại.`)) {
        deleteLocMutation.mutate({ id: loc.id, withChildren: true });
      }
    } catch (error) {
      toast.error(getApiError(error, 'Không kiểm tra được vị trí cần xóa.'));
    }
  };


  // Build tree hierarchy
  const renderTreeNodes = (pId: number | null, depth = 0) => {
    let childLocs = locations.filter(l => l.parentId === pId);
    if (visibleLocIds) {
      childLocs = childLocs.filter(l => visibleLocIds.has(l.id));
    }
    
    return childLocs.map(loc => {
      const isExpanded = expandedLocIds ? expandedLocIds.has(loc.id) : !!expandedNodes[loc.id];
      
      // Khi search: lấy từ searchAssets (đã load all). Khi không search: lấy từ lazy-loaded per-location
      let childAssets: Asset[] = searchTerm.trim()
        ? searchAssets.filter(a => a.location?.id === loc.id)
        : (assetsByLocation.get(loc.id) ?? []);
      if (matchingAssetIds) {
        childAssets = childAssets.filter(a => matchingAssetIds.has(a.id));
      }

      return (
        <div key={loc.id} style={{ marginLeft: `${depth * 20}px` }} className="space-y-1 select-none">
          <div className="flex items-center justify-between group p-2 hover:bg-slate-100 rounded-xl transition-all duration-150">
            <div className="flex items-center space-x-2 cursor-pointer flex-1 min-w-0 overflow-hidden" onClick={() => toggleExpand(loc.id)}>
              {isExpanded ? <ChevronDown size={16} className="text-slate-500" /> : <ChevronRight size={16} className="text-slate-500" />}
              <FolderOpen size={18} className="text-blue-500" />
              <span className="text-sm font-semibold text-slate-800">{loc.name}</span>
              {loc.type && (
                <Badge variant="outline" className={`text-xs ml-2 font-semibold px-1.5 py-0 hidden sm:inline-flex ${
                  loc.type === 'BUILDING' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                  loc.type === 'FLOOR' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                  loc.type === 'DEPARTMENT' ? 'bg-purple-50 text-purple-700 border-purple-200' :
                  'bg-teal-50 text-teal-700 border-teal-200'
                }`}>
                  {loc.type === 'BUILDING' && 'Tòa nhà'}
                  {loc.type === 'FLOOR' && 'Tầng'}
                  {loc.type === 'DEPARTMENT' && 'Khoa/Phòng ban'}
                  {loc.type === 'ROOM' && 'Phòng'}
                </Badge>
              )}
              {loc.description && (
                <span className="text-xs text-slate-400 font-normal hidden sm:inline truncate max-w-[120px]"> - {loc.description}</span>
              )}
            </div>

            <div className="flex items-center space-x-1.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity shrink-0">
              {loc.type !== 'ROOM' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCreateLocDialog(loc.id);
                  }}
                  className="h-7 px-2 hover:bg-blue-50 hover:text-blue-600 rounded-lg text-xs flex items-center space-x-1 font-semibold"
                >
                  <Plus size={12} />
                  <span>
                    {loc.type === 'BUILDING' ? 'Thêm Tầng' : 'Thêm vị trí con'}
                  </span>
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditLocDialog(loc);
                }}
                className="h-7 w-7 p-0 hover:bg-amber-50 hover:text-amber-600 rounded-lg flex items-center justify-center"
                title="Sửa vị trí"
              >
                <Pencil size={12} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteLocation(loc);
                }}
                className="h-7 w-7 p-0 hover:bg-rose-50 hover:text-rose-600 rounded-lg flex items-center justify-center"
                title="Xóa vị trí"
              >
                <Trash2 size={12} />
              </Button>
            </div>
          </div>

          {/* Child Nodes and Assets (if expanded) */}
          {isExpanded && (
            <div className="space-y-1">
              {/* Render child locations */}
              {renderTreeNodes(loc.id, depth + 1)}

              {/* Render assets directly inside this location */}
              {childAssets.map(asset => (
                <div
                  key={asset.id}
                  style={{ marginLeft: `${Math.min((depth + 1) * 20, 48)}px` }}
                  onClick={() => setSelectedAsset(asset)}
                  className={`flex items-center justify-between gap-2 p-2 rounded-xl border border-dashed transition-all duration-150 text-left cursor-pointer ${
                    selectedAsset?.id === asset.id
                      ? 'bg-blue-50 border-blue-300'
                      : 'hover:bg-blue-50/50 border-transparent hover:border-blue-200/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                    <Tag size={16} className="text-emerald-500 shrink-0" />
                    <span className="text-xs font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 shrink-0">{asset.assetCode}</span>
                    {asset.name && (
                      <span className="text-xs font-semibold text-slate-600 hidden sm:inline truncate">{asset.name}</span>
                    )}
                    {asset.signTypeId && signTypeMap.has(asset.signTypeId) && (
                      <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 text-xs px-1.5 py-0 font-semibold hidden sm:inline-flex shrink-0">
                        {signTypeMap.get(asset.signTypeId)}
                      </Badge>
                    )}
                    <span className="text-xs font-medium text-slate-400 hidden sm:inline truncate">{asset.material} ({asset.size})</span>
                  </div>
                  <div className="flex items-center shrink-0">
                    {asset.status === 'ACTIVE' ? (
                      <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-50 border border-emerald-250 text-xs px-1.5 py-0">Hoạt động</Badge>
                    ) : (
                      <Badge className="bg-rose-50 text-rose-700 hover:bg-rose-50 border border-rose-250 text-xs px-1.5 py-0">Gặp sự cố</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    });
  };

  const parentLoc = locations.find(l => l.id === parentId);
  let resolvedTypeLabel = 'Tòa nhà';
  let placeholderText = 'Ví dụ: Tòa nhà A, Tòa nhà B...';
  if (parentLoc) {
    if (parentLoc.type === 'BUILDING') {
      resolvedTypeLabel = 'Tầng';
      placeholderText = 'Ví dụ: Tầng 1, Tầng 2, Tầng hầm...';
    } else if (parentLoc.type === 'FLOOR') {
      resolvedTypeLabel = 'Khoa/Phòng ban';
      placeholderText = 'Ví dụ: Khoa Cấp cứu, Khoa Nội soi tiêu hóa...';
    } else if (parentLoc.type === 'DEPARTMENT') {
      resolvedTypeLabel = 'Phòng';
      placeholderText = 'Ví dụ: Phòng 101, Phòng thủ thuật...';
    }
  }

  const statusLabel: Record<string, string> = {
    ACTIVE: 'Hoạt động', DAMAGED: 'Hỏng', REPAIRING: 'Đang sửa', SCRAPPED: 'Thanh lý',
  };
  const statusColor: Record<string, string> = {
    ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    DAMAGED: 'bg-rose-50 text-rose-700 border-rose-200',
    REPAIRING: 'bg-amber-50 text-amber-700 border-amber-200',
    SCRAPPED: 'bg-slate-100 text-slate-500 border-slate-200',
  };

  return (
    <div className="bg-white p-4 md:p-8 rounded-2xl border border-slate-200/80 shadow-sm space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <p className="text-sm text-slate-500">Duyệt biển báo theo mô hình phân cấp Tòa nhà - Tầng - Phòng ban.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <ImportExcelDialog type="locations" label="vị trí" invalidateKeys={[['locations']]} />
        <Button 
          onClick={() => openCreateLocDialog(null)}
          className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl py-2.5 font-semibold flex items-center space-x-2"
        >
          <Plus size={18} />
          <span>Thêm Tòa nhà</span>
        </Button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="max-w-md space-y-2">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={20} />
          <Input
            placeholder="Tìm nhanh biển hiệu (mã, mô tả, chất liệu...) hoặc vị trí..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-11 pr-4 py-3 text-base text-slate-800 placeholder:text-slate-400 border-slate-300 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl"
          />
        </div>
        {isSearchResultTruncated && (
          <p className="flex items-start gap-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <span aria-hidden="true">!</span>
            <span>
              Danh sách biển hiệu dùng cho tìm kiếm ở trang này bị giới hạn ở {MAX_TREE_ASSETS.toLocaleString('vi-VN')} biển,
              nên kết quả có thể chưa đầy đủ. Dùng trang <strong>Danh sách biển hiệu</strong> để tìm trên toàn bộ dữ liệu.
            </span>
          </p>
        )}
      </div>

      <div className="flex flex-col md:flex-row gap-4 items-start">
        {/* Tree panel */}
        <div className={`bg-slate-50 p-3 md:p-6 rounded-xl border border-slate-200/50 min-h-[200px] space-y-3 transition-all duration-300 overflow-x-hidden ${selectedAsset ? 'md:flex-1' : 'w-full'}`}>
          {locations.length > 0 ? (
            renderTreeNodes(null)
          ) : (
            <div className="text-center text-slate-400 py-12 font-medium">Chưa có dữ liệu vị trí nào được thiết lập.</div>
          )}
        </div>

        {/* Asset detail panel */}
        {selectedAsset && (
          <div className="w-full md:w-[420px] md:shrink-0 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <Tag size={16} className="text-emerald-500" />
                <span className="text-base font-bold text-slate-700">{selectedAsset.assetCode}</span>
                <Badge className={`text-xs px-2 py-0.5 border ${statusColor[selectedAsset.status]}`}>
                  {statusLabel[selectedAsset.status]}
                </Badge>
              </div>
              <button onClick={() => setSelectedAsset(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X size={18} />
              </button>
            </div>

            {/* Image */}
            {selectedAsset.imageUrl ? (
              <img
                src={getBackendUrl(selectedAsset.imageUrl)}
                alt={selectedAsset.assetCode}
                className="w-full h-56 object-cover border-b border-slate-100"
              />
            ) : (
              <div className="w-full h-44 bg-slate-100 flex items-center justify-center border-b border-slate-100">
                <span className="text-sm text-slate-400">Chưa có ảnh</span>
              </div>
            )}

            {/* Info */}
            <div className="p-5 space-y-4">
              {selectedAsset.name && (
                <p className="text-base font-semibold text-slate-800">{selectedAsset.name}</p>
              )}

              <div className="space-y-3 text-sm text-slate-600">
                <div className="flex items-start gap-3">
                  <MapPin size={15} className="text-slate-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-400 font-medium mb-0.5">Vị trí</p>
                    <span className="font-medium">{selectedAsset.location?.name || '—'}</span>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Package size={15} className="text-slate-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-400 font-medium mb-0.5">Chất liệu</p>
                    <span className="font-medium">{selectedAsset.material}</span>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Ruler size={15} className="text-slate-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-400 font-medium mb-0.5">Kích thước</p>
                    <span className="font-medium">{selectedAsset.size}</span>
                  </div>
                </div>
                {selectedAsset.supplier && (
                  <div className="flex items-start gap-3">
                    <Building size={15} className="text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-400 font-medium mb-0.5">Nhà cung cấp</p>
                      <span className="font-medium">{selectedAsset.supplier}</span>
                    </div>
                  </div>
                )}
                {selectedAsset.installedAt && (
                  <div className="flex items-start gap-3">
                    <Calendar size={15} className="text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-400 font-medium mb-0.5">Ngày lắp đặt</p>
                      <span className="font-medium">{new Date(selectedAsset.installedAt).toLocaleDateString('vi-VN')}</span>
                    </div>
                  </div>
                )}
                {selectedAsset.description && (
                  <p className="text-slate-500 italic pt-1 text-sm">{selectedAsset.description}</p>
                )}
              </div>

              <Button
                className="w-full mt-1"
                onClick={() => navigate(`/admin/assets/${selectedAsset.id}`)}
              >
                <ExternalLink size={14} className="mr-2" />
                Xem chi tiết đầy đủ
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Dialog for adding Location */}
      <Dialog open={isLocDialogOpen} onOpenChange={setIsLocDialogOpen}>
        <DialogContent className="sm:max-w-[440px] bg-white rounded-2xl border-slate-100 p-0 overflow-hidden shadow-2xl">
          <form onSubmit={handleCreateLocation}>
            <div className="bg-slate-50/80 backdrop-blur px-6 py-5 border-b border-slate-100">
              <DialogHeader>
                <DialogTitle className="text-xl font-bold text-slate-800 flex items-center space-x-2">
                  <Plus className="text-blue-600" size={20} />
                  <span>Thêm vị trí mới ({resolvedTypeLabel})</span>
                </DialogTitle>
                <DialogDescription className="text-slate-500 text-sm mt-1">
                  {parentLoc ? `Thêm vị trí trực thuộc: ${parentLoc.name}` : 'Thêm tòa nhà cơ sở mới.'}
                </DialogDescription>
              </DialogHeader>
            </div>
            <div className="px-6 py-5 space-y-4 text-left">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Loại vị trí *</label>
                <select
                  value={newLocType}
                  onChange={(e) => setNewLocType(e.target.value as Location['type'])}
                  className="w-full border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg p-2 border bg-white outline-none"
                >
                  {!parentLoc && <option value="BUILDING">Tòa nhà</option>}
                  {(!parentLoc || parentLoc.type === 'BUILDING') && <option value="FLOOR">Tầng</option>}
                  {(!parentLoc || parentLoc.type === 'BUILDING' || parentLoc.type === 'FLOOR') && <option value="DEPARTMENT">Khoa/Phòng ban</option>}
                  <option value="ROOM">Phòng</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Tên vị trí *</label>
                <Input
                  required
                  placeholder={placeholderText}
                  value={newLocName}
                  onChange={(e) => setNewLocName(e.target.value)}
                  className="border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Mô tả chi tiết</label>
                <Input
                  placeholder="Ví dụ: Khu khám bệnh ngoại trú, phòng khám chức năng..."
                  value={newLocDesc}
                  onChange={(e) => setNewLocDesc(e.target.value)}
                  className="border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg"
                />
              </div>
            </div>
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex justify-end space-x-3">
              <Button type="button" variant="outline" onClick={() => setIsLocDialogOpen(false)} className="rounded-xl px-4 py-2 border-slate-250 hover:bg-slate-100">Hủy</Button>
              <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-5 py-2 font-semibold">Thêm</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog for editing Location */}
      <Dialog open={isEditLocDialogOpen} onOpenChange={setIsEditLocDialogOpen}>
        <DialogContent className="sm:max-w-[440px] bg-white rounded-2xl border-slate-100 p-0 overflow-hidden shadow-2xl">
          <form onSubmit={handleEditLocation}>
            <div className="bg-slate-50/80 backdrop-blur px-6 py-5 border-b border-slate-100">
              <DialogHeader>
                <DialogTitle className="text-xl font-bold text-slate-800 flex items-center space-x-2">
                  <Pencil className="text-amber-600" size={20} />
                  <span>Sửa thông tin vị trí</span>
                </DialogTitle>
                <DialogDescription className="text-slate-500 text-sm mt-1">
                  Cập nhật các thông tin chi tiết của vị trí này.
                </DialogDescription>
              </DialogHeader>
            </div>
            <div className="px-6 py-5 space-y-4 text-left">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Mã vị trí (Code) *</label>
                <Input
                  required
                  placeholder="Ví dụ: B1_T1_P01"
                  value={editLocCode}
                  onChange={(e) => setEditLocCode(e.target.value)}
                  className="border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Tên vị trí *</label>
                <Input
                  required
                  placeholder="Ví dụ: Tòa nhà A, Phòng 101..."
                  value={editLocName}
                  onChange={(e) => setEditLocName(e.target.value)}
                  className="border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Mô tả chi tiết</label>
                <Input
                  placeholder="Mô tả cụ thể..."
                  value={editLocDesc}
                  onChange={(e) => setEditLocDesc(e.target.value)}
                  className="border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg"
                />
              </div>
            </div>
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex justify-end space-x-3">
              <Button type="button" variant="outline" onClick={() => setIsEditLocDialogOpen(false)} className="rounded-xl px-4 py-2 border-slate-250 hover:bg-slate-100">Hủy</Button>
              <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-5 py-2 font-semibold">Lưu</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
