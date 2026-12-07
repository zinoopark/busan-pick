// 가짜 구현: 화면을 먼저 만들 때 쓴다. 상태는 서버 메모리에만 있다(재시작하면 처음으로).
import type { BusanPickService } from "../service";

export function createMockService(): BusanPickService {
  throw new Error("mock service: 아직 구현 전");
}
