/**
 * session-store：内存态游客会话（FR-004）。
 *
 * - sessionId 由前端生成（浏览器会话级，刷新失效=换新 id，服务端无需感知）。
 * - 窗口：最近 ≤3 轮 且 累计 ≤2000 字（先到为准），写入时逐条裁最旧。
 * - 无持久化：进程重启即清（游客会话，宪法 IV 无账号体系）。
 */
export interface Turn {
  question: string;
  answer: string;
}

const MAX_TURNS = 3;
const MAX_CHARS = 2000;

function turnChars(t: Turn): number {
  return t.question.length + t.answer.length;
}

export class SessionStore {
  private store = new Map<string, Turn[]>();

  append(sessionId: string, turn: Turn): void {
    const turns = [...(this.store.get(sessionId) ?? []), turn];
    // 逐条裁最旧：先满足 3 轮，再满足 2000 字
    while (turns.length > MAX_TURNS) turns.shift();
    while (
      turns.length > 0 &&
      turns.reduce((n, t) => n + turnChars(t), 0) > MAX_CHARS
    ) {
      turns.shift();
    }
    this.store.set(sessionId, turns);
  }

  history(sessionId: string): Turn[] {
    return [...(this.store.get(sessionId) ?? [])];
  }

  clear(sessionId: string): void {
    this.store.delete(sessionId);
  }
}
