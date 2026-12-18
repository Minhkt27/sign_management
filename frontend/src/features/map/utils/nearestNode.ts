import { MapNode, WayfindingResult } from '@/shared/types';
import { mapService } from '@/services/mapService';

// Mỗi lần đổi tầng cộng thêm một khoản cố định: toạ độ hai tầng là hai ảnh khác nhau nên
// khoảng cách "chéo tầng" không có nghĩa, nhưng đi thang vẫn tốn thời gian hơn đi ngang.
const FLOOR_CHANGE_COST = 0.3;

export const routeLength = (r: WayfindingResult): number => {
  const nodes = r.segments.flatMap(s => s.nodes);
  if (nodes.length === 0) return Infinity;
  let len = 0;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i];
    len += a.floorId === b.floorId ? Math.hypot(b.x - a.x, b.y - a.y) : FLOOR_CHANGE_COST;
  }
  return len;
};

// Chọn trong các cửa của cùng một khu/phòng cửa có đường đi ngắn nhất từ chỗ người dùng
// đứng — theo đường đi thật (hỏi máy chủ), không theo đường chim bay. Chưa biết đứng đâu,
// hoặc chỉ có một cửa, thì lấy cửa đầu tiên mà không gọi máy chủ.
export async function pickNearestNode(
  fromNodeId: number | null,
  candidates: MapNode[],
  avoidStairs = false,
): Promise<MapNode> {
  if (candidates.length <= 1 || fromNodeId == null) return candidates[0];
  const here = candidates.find(c => c.id === fromNodeId);
  if (here) return here;
  const lengths = await Promise.all(candidates.map(c =>
    mapService.findPathWithSegments(fromNodeId, c.id, avoidStairs).then(routeLength).catch(() => Infinity),
  ));
  let best = 0;
  lengths.forEach((l, i) => { if (l < lengths[best]) best = i; });
  return candidates[best];
}
