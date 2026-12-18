import { useState, useMemo } from 'react';
import { Location, MapNode, MapFloor, MapFloorData } from '@/shared/types';
import { displayName, matchesDestQuery, normalize, groupDestMatches, destIcon, DestGroup } from '../utils/pathHelpers';
import { pickNearestNode } from '../utils/nearestNode';

const QUICK = [
  { emoji: '🚨', label: 'Cấp cứu',    keyword: 'cấp cứu',    bg: '#FEE2E2', urgent: true },
  { emoji: '🩺', label: 'Khám bệnh',  keyword: 'khám bệnh',  bg: '#DBEAFE' },
  { emoji: '🧪', label: 'Xét nghiệm', keyword: 'xét nghiệm', bg: '#F3E8FF' },
  { emoji: '💊', label: 'Nhà thuốc',  keyword: 'thuốc',       bg: '#D1FAE5' },
  { emoji: '🔬', label: 'Chẩn đoán',  keyword: 'chẩn đoán',  bg: '#FEF3C7' },
  { emoji: '💳', label: 'Viện phí',   keyword: 'viện phí',   bg: '#FCE7F3' },
  { emoji: '🤱', label: 'Phụ sản',    keyword: 'phụ sản',    bg: '#FDF2F8' },
  { emoji: '🚻', label: 'WC',         keyword: 'wc',          bg: '#E0F2FE' },
];

interface Props {
  fromNodeId: number | null;
  floors: MapFloor[];
  fromLabel: string;
  locations: Location[];
  allFloorData: MapFloorData[];
  onChangeLocation: () => void;
  onSelectDest: (node: MapNode) => void;
}

export function HomeTab({ fromNodeId, floors, fromLabel, locations, allFloorData, onChangeLocation, onSelectDest }: Props) {
  const [destSearch, setDestSearch] = useState('');

  const fromFloorId = useMemo(
    () => allFloorData.find(fd => fd.nodes.some(n => n.id === fromNodeId))?.floor.id ?? null,
    [allFloorData, fromNodeId]);

  const destResults = useMemo(() => {
    if (!destSearch.trim()) return [];
    const q = normalize(destSearch);
    const matches = allFloorData.flatMap(fd =>
      fd.nodes.filter(n => matchesDestQuery(n, q, locations)).map(n => ({ node: n, floorData: fd })));
    return groupDestMatches(matches, locations, floors, fromFloorId).slice(0, 15);
  }, [destSearch, allFloorData, locations, floors, fromFloorId]);

  const handleSelectGroup = async (group: DestGroup) => {
    setDestSearch('');
    onSelectDest(await pickNearestNode(fromNodeId, group.nodes));
  };

  const handleQuick = async (keyword: string) => {
    const q = normalize(keyword);
    const matches: { node: MapNode, floorData: MapFloorData }[] = [];

    for (const fd of allFloorData) {
      for (const n of fd.nodes) {
        if (n.type !== 'ROOM' && n.type !== 'DEPARTMENT' && n.type !== 'ELEVATOR') continue;
        const name = normalize(displayName(n, locations) ?? '');
        if (name.includes(q)) {
          matches.push({ node: n, floorData: fd });
        }
      }
    }

    if (matches.length > 0) {
      let fromFloorId: number | null = null;
      let fromBuildingId: number | null = null;
      
      if (fromNodeId != null) {
        const fromFd = allFloorData.find(fd => fd.nodes.some(n => n.id === fromNodeId));
        if (fromFd) {
          fromFloorId = fromFd.floor.id;
          const floorLoc = locations.find(l => l.id === fromFd.floor.locationId);
          if (floorLoc) fromBuildingId = floorLoc.parentId;
        }
      }

      const scoredMatches = matches.map(m => {
        let score = 0;
        if (fromFloorId != null) {
          const matchFloorId = m.floorData.floor.id;
          const matchFloorLoc = locations.find(l => l.id === m.floorData.floor.locationId);
          const matchBuildingId = matchFloorLoc?.parentId ?? null;
          
          if (matchFloorId === fromFloorId) {
            score += 0;
          } else if (matchBuildingId != null && matchBuildingId === fromBuildingId) {
            score += 1;
          } else {
            score += 2;
          }
        }
        
        if (m.node.type === 'DEPARTMENT') {
          score -= 0.5;
        }
        
        return { ...m, score };
      });
      
      scoredMatches.sort((a, b) => a.score - b.score);
      // Trong các điểm cùng mức ưu tiên tốt nhất (vd. mọi cửa WC cùng tầng), chọn cửa có
      // đường đi ngắn nhất thay vì cửa đầu danh sách. Nút "WC" chung thì ưu tiên WC thường,
      // để dành WC người khuyết tật cho người tìm đúng loại đó (khi tầng không còn loại khác
      // thì vẫn chọn nó).
      let best = scoredMatches.filter(m => m.score === scoredMatches[0].score);
      const regular = best.filter(m => !normalize(displayName(m.node, locations) ?? '').includes('khuyet tat'));
      if (regular.length > 0) best = regular;
      onSelectDest(await pickNearestNode(fromNodeId, best.map(m => m.node)));
    }
  };

  return (
    <div className="space-y-4">
      {/* Current location banner */}
      <button
        onClick={onChangeLocation}
        className="w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition-all active:scale-[.98]"
        style={{ background: 'linear-gradient(135deg,#E8F5EA,#F0FAF0)', border: '1.5px solid #C8DEC8', boxShadow: '0 2px 16px rgba(26,92,42,.10)' }}
      >
        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0"
          style={{ background: '#3D9B4E', boxShadow: '0 0 0 4px rgba(61,155,78,.2)', animation: 'pulse 2s infinite' }} />
        <div className="flex-1 min-w-0">
          <strong className="block text-sm font-bold" style={{ color: '#1A2E1E', wordBreak: 'break-word' }}>
            📍 {fromLabel ? `Bạn đang ở: ${fromLabel}` : 'Chưa xác định vị trí'}
          </strong>
          <span className="text-xs" style={{ color: '#5A7A62' }}>Nhấn để cập nhật vị trí của bạn</span>
        </div>
        <span className="text-xs font-bold px-2.5 py-1 rounded-full flex-shrink-0"
          style={{ background: 'rgba(61,155,78,.1)', color: '#1A5C2A' }}>Đổi vị trí</span>
      </button>

      {/* Destination Search Box */}
      <div className="relative">
        <p className="text-xs font-extrabold uppercase tracking-widest mb-1.5" style={{ color: '#5A7A62' }}>Bạn muốn đi đâu?</p>
        <div className="relative" style={{ boxShadow: '0 2px 16px rgba(26,92,42,.08)' }}>
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
            🔍
          </span>
          <input
            value={destSearch}
            onChange={e => setDestSearch(e.target.value)}
            placeholder="Tìm phòng, khoa cần đến..."
            className="w-full pl-9 pr-9 py-2.5 rounded-xl text-sm outline-none border-2 transition-all bg-white border-slate-200 focus:border-green-400 text-slate-800 font-medium placeholder:text-slate-400"
          />
          {destSearch && (
            <button
              onClick={() => setDestSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-bold"
            >
              ✕
            </button>
          )}
        </div>

        {destSearch.trim() && destResults.length > 0 && (
          <div className="absolute z-50 left-0 right-0 bg-white rounded-2xl shadow-2xl overflow-hidden mt-1.5 max-h-72 overflow-y-auto border border-green-100">
            {destResults.map(group => {
              const fd = group.floorData;
              const floorLoc = locations.find(l => l.id === fd.floor.locationId);
              const node = group.nodes[0];
              return (
                <button
                  key={`${group.key}|${fd.floor.id}`}
                  onClick={() => handleSelectGroup(group)}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-green-50 border-b border-green-50 last:border-0 transition-colors"
                >
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center text-sm flex-shrink-0 bg-green-100">
                    {destIcon(group, node)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold truncate text-slate-800">{group.name}</p>
                    <p className="text-xs text-green-700 font-semibold">
                      {floorLoc?.name ?? `Tầng #${fd.floor.id}`}
                      {group.nodes.length > 1 && <span className="font-normal text-slate-500"> · dẫn tới chỗ gần bạn nhất</span>}
                    </p>
                  </div>
                  <span className="text-slate-400 font-semibold">›</span>
                </button>
              );
            })}
          </div>
        )}
        {destSearch.trim() && destResults.length === 0 && (
          <div className="absolute z-50 left-0 right-0 bg-white rounded-xl shadow-xl p-4 mt-1.5 text-center text-xs text-slate-500 border border-green-100">
            Không tìm thấy "{destSearch}"
          </div>
        )}
      </div>

      {/* Quick access grid */}
      <div>
        <p className="text-xs font-extrabold uppercase tracking-widest mb-2" style={{ color: '#5A7A62' }}>Truy cập nhanh</p>
        <div className="grid grid-cols-4 gap-2">
          {QUICK.map(q => (
            <button key={q.keyword} onClick={() => handleQuick(q.keyword)}
              className="flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl transition-all active:scale-95"
              style={{
                background: '#fff',
                border: `1.5px solid ${q.urgent ? '#FECACA' : '#C8DEC8'}`,
                boxShadow: '0 2px 16px rgba(26,92,42,.08)',
              }}>
              <div className="w-9 h-9 rounded-lg flex items-center justify-center text-lg"
                style={{ background: q.bg }}>{q.emoji}</div>
              <span className="text-xs font-bold leading-tight text-center"
                style={{ color: q.urgent ? '#B91C1C' : '#1A2E1E' }}>{q.label}</span>
            </button>
          ))}
        </div>
      </div>

    </div>
  );
}
