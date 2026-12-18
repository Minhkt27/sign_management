import { renderHook, act } from '@testing-library/react';
import { vi } from 'vitest';
import { useHospitalDetect } from '@/features/map/hooks/useHospitalDetect';
import { hospitalService } from '@/services/hospitalService';

vi.mock('@/services/hospitalService', () => ({
  hospitalService: { getAllHospitals: vi.fn(), getNearbyHospital: vi.fn() },
}));

const hospital = (over: object = {}) => ({ id: 4, name: 'BV', gpsRadiusM: 300, active: true, latitude: null, longitude: null, ...over });

describe('useHospitalDetect — chỉ hỏi quyền vị trí khi GPS có thể khớp viện nào đó', () => {
  const getCurrentPosition = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
    getCurrentPosition.mockImplementation(ok => ok({ coords: { latitude: 19.85, longitude: 105.87 } }));
  });

  it('chưa viện nào có toạ độ: không hỏi GPS, chuyển sang chọn tay', async () => {
    vi.mocked(hospitalService.getAllHospitals).mockResolvedValue([hospital(), hospital({ id: 5 })] as never);
    const { result } = renderHook(() => useHospitalDetect());

    let found: unknown;
    await act(async () => { found = await result.current.detect(); });

    expect(found).toBeNull();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(hospitalService.getNearbyHospital).not.toHaveBeenCalled();
    expect(result.current.status).toBe('no-match');
  });

  it('viện có toạ độ nhưng đã ngừng hoạt động cũng không tính', async () => {
    vi.mocked(hospitalService.getAllHospitals).mockResolvedValue([hospital({ active: false, latitude: 19.8, longitude: 105.8 })] as never);
    const { result } = renderHook(() => useHospitalDetect());
    await act(async () => { await result.current.detect(); });
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('có viện đã khai toạ độ: hỏi GPS và tìm viện gần nhất như trước', async () => {
    const hh = hospital({ latitude: 19.85, longitude: 105.87 });
    vi.mocked(hospitalService.getAllHospitals).mockResolvedValue([hospital({ id: 1 }), hh] as never);
    vi.mocked(hospitalService.getNearbyHospital).mockResolvedValue(hh as never);
    const { result } = renderHook(() => useHospitalDetect());

    let found: unknown;
    await act(async () => { found = await result.current.detect(); });

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(hospitalService.getNearbyHospital).toHaveBeenCalledWith(19.85, 105.87);
    expect(found).toEqual(hh);
    expect(result.current.status).toBe('found');
  });

  it('không lấy được danh sách viện (mất mạng): không hỏi GPS', async () => {
    vi.mocked(hospitalService.getAllHospitals).mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useHospitalDetect());
    await act(async () => { await result.current.detect(); });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(result.current.status).toBe('error');
  });
});
