// 서버 라우트(API route)에서 "이 요청을 보낸 사람이 누구인지" 확인하는 공용 헬퍼.
// Firebase Admin SDK(서비스 계정 비밀키)를 쓰지 않는다 — 비밀키를 안 두는 대신, 각 서비스가
// 공개로 내주는 API만 쓴다(src/app/api/push/route.ts가 먼저 쓰던 방식과 동일):
//   · ID 토큰 검증 → Identity Toolkit의 accounts:lookup (공개 API, 프로젝트 apiKey만 필요)
//   · 관리자 여부 → meta/owner 문서 (Firestore 규칙에서 "allow read: if true"로 누구나 읽을 수 있다)
import { serverSideConfig } from './siteMeta';

/** Authorization: Bearer <idToken> 헤더에서 꺼낸 토큰 → 로그인한 사람의 uid (유효하지 않으면 null) */
export async function verifyIdToken(token: string): Promise<string | null> {
  if (!token) return null;
  const cfg = await serverSideConfig();
  if (!cfg) return null;   // 브라우저 저장 모드(연결 없음) — 서버에서 확인할 계정이 없다
  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }), cache: 'no-store',
    });
    if (!r.ok) return null;
    const j = await r.json() as { users?: { localId?: string }[] };
    return j.users?.[0]?.localId ?? null;
  } catch { return null; }
}

/** meta/owner 문서(Firestore REST, 공개 읽기)에서 총관리자+공동 리더 uid 목록 */
async function ownerAdmins(): Promise<{ owner?: string; admins: string[] } | null> {
  const cfg = await serverSideConfig();
  if (!cfg) return null;
  try {
    const db = cfg.databaseId && cfg.databaseId !== '(default)' ? cfg.databaseId : '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${encodeURIComponent(db)}`
      + `/documents/meta/owner?key=${cfg.apiKey}`;
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json() as { fields?: Record<string, unknown> };
    const f = j.fields ?? {};
    const owner = (f.uid as { stringValue?: string } | undefined)?.stringValue;
    const admins = ((f.admins as { arrayValue?: { values?: { stringValue?: string }[] } } | undefined)
      ?.arrayValue?.values ?? []).map(v => v.stringValue).filter((v): v is string => !!v);
    return { owner, admins };
  } catch { return null; }
}

/** uid가 이 홈의 관리자(총관리자 또는 공동 리더)인지 */
export async function isAdminUid(uid: string): Promise<boolean> {
  const own = await ownerAdmins();
  if (!own) return false;
  return own.owner === uid || own.admins.includes(uid);
}

/** 요청 헤더에서 Bearer 토큰만 뽑아내는 작은 도우미 */
export function bearerToken(authHeader: string | null): string {
  return (authHeader ?? '').replace(/^Bearer\s+/i, '').trim();
}
