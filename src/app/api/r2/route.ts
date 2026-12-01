// Cloudflare R2 중계 — 이미지 올리기·목록·지우기.
//
// R2 버킷 비밀키는 여기(Vercel 환경변수)에만 있고 브라우저에는 절대 나가지 않는다.
// 그래서 모든 요청은 로그인 토큰을 들고 와야 하고, 이 라우트가 Firebase로 "진짜 로그인한
// 사람이 맞는지"를 확인한 뒤에만 R2에 손을 댄다 (src/lib/serverAuth.ts).
//
//  POST   /api/r2     (multipart/form-data: file)   올리기 — 로그인 회원이면 누구나 (Storage 규칙과 동일)
//  GET    /api/r2      목록(쓰지 않는 파일 정리용)    — 관리자(총관리자·공동 리더)만
//  DELETE /api/r2?url=…                              지우기 — 관리자만
//    (Firebase Storage 규칙은 "로그인 회원 누구나 삭제 가능"이었지만, 파일 목록 전체를 보여주는
//     기능과 묶여 있어 여기서는 관리자로 좁혔다 — 실제로도 환경설정의 관리자 화면에서만 쓰인다)
import { NextRequest, NextResponse } from 'next/server';
import { r2Config, newObjectKey, r2Put, r2Delete, r2List, keyFromPublicUrl } from '@/lib/r2';
import { verifyIdToken, isAdminUid, bearerToken } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// 기본 10초(Hobby)로는 파일이 많을 때 용량 조회+업로드가 시간 안에 끝나지 않을 수 있다
export const maxDuration = 60;

const NO_STORE = { 'Cache-Control': 'no-store' };
// 사진 한 장 최대 용량 (사용자 요청 — 10MB로 제한, 전엔 storage.rules와 같은 20MB였다)
const MAX_SIZE = 10 * 1024 * 1024;
// R2 무료 한도는 10GB/월인데, 거기 바짝 붙이지 않고 9GB에서 막는다 — 그래야 한도를
// 넘기 전에 여유를 두고 멈춘다 (사용자 요청: "9GB 넘을 것 같으면 강제 거부")
const QUOTA_BYTES = 9 * 1024 * 1024 * 1024;

/** 지금까지 버킷에 쌓인 총 용량 — 매 업로드 전에 이걸로 한도를 넘는지 본다.
 *  파일이 아주 많아지면(수만 개) 이 목록 조회 자체가 느려질 수 있는데, 그때는
 *  r2List를 캐시하거나 R2 자체 사용량 API로 바꾸면 된다 — 지금 규모에서는 충분하다. */
// 매 업로드마다 버킷 전체 목록을 읽으면 파일이 늘수록 느려져 업로드가 멈춘 듯 보인다 —
// 60초 동안은 직전 조회값을 쓰고, 올린 만큼은 바로 더해 둔다
let usedCache: { at: number; bytes: number } | null = null;
async function bucketUsedBytes(cfg: NonNullable<ReturnType<typeof r2Config>>): Promise<number> {
  if (usedCache && Date.now() - usedCache.at < 60_000) return usedCache.bytes;
  const rows = await r2List(cfg);
  const bytes = rows.reduce((sum, r) => sum + (r.size || 0), 0);
  usedCache = { at: Date.now(), bytes };
  return bytes;
}

export async function POST(req: NextRequest) {
  const cfg = r2Config();
  if (!cfg) return NextResponse.json({ error: 'r2-not-configured' }, { status: 503, headers: NO_STORE });

  const uid = await verifyIdToken(bearerToken(req.headers.get('authorization')));
  if (!uid) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: 'bad-form' }, { status: 400, headers: NO_STORE }); }
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'no-file' }, { status: 400, headers: NO_STORE });
  if (file.size > MAX_SIZE) return NextResponse.json({ error: 'too-large' }, { status: 413, headers: NO_STORE });

  // 이 파일을 더하면 9GB를 넘기는지 먼저 확인 — 넘기면 R2에 올리지 않고 바로 거부
  try {
    const used = await bucketUsedBytes(cfg);
    if (used + file.size > QUOTA_BYTES) {
      return NextResponse.json({ error: 'quota-exceeded', usedBytes: used, quotaBytes: QUOTA_BYTES }, { status: 507, headers: NO_STORE });
    }
  } catch (e) {
    // 용량 조회 자체가 실패하면 — 모르는 채로 올려서 한도를 넘기는 것보다는 안전하게 막는다
    return NextResponse.json({ error: 'quota-check-failed', message: (e as Error)?.message }, { status: 502, headers: NO_STORE });
  }

  const ext = (String(form.get('ext') ?? '').trim() || file.name.split('.').pop() || 'bin');
  const key = newObjectKey(ext);
  const buf = Buffer.from(await file.arrayBuffer());
  try {
    const url = await r2Put(cfg, key, buf, file.type || 'application/octet-stream');
    if (usedCache) usedCache.bytes += file.size;
    return NextResponse.json({ url }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json({ error: 'upload-failed', message: (e as Error)?.message }, { status: 502, headers: NO_STORE });
  }
}

export async function GET(req: NextRequest) {
  const cfg = r2Config();
  if (!cfg) return NextResponse.json({ error: 'r2-not-configured' }, { status: 503, headers: NO_STORE });

  const uid = await verifyIdToken(bearerToken(req.headers.get('authorization')));
  if (!uid || !(await isAdminUid(uid))) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

  try {
    const rows = await r2List(cfg);
    return NextResponse.json({
      files: rows.map(r => ({ ref: `${cfg.publicBaseUrl}/${r.key}`, size: r.size })),
    }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json({ error: 'list-failed', message: (e as Error)?.message }, { status: 502, headers: NO_STORE });
  }
}

export async function DELETE(req: NextRequest) {
  const cfg = r2Config();
  if (!cfg) return NextResponse.json({ error: 'r2-not-configured' }, { status: 503, headers: NO_STORE });

  const uid = await verifyIdToken(bearerToken(req.headers.get('authorization')));
  if (!uid || !(await isAdminUid(uid))) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

  const url = req.nextUrl.searchParams.get('url') ?? '';
  const key = keyFromPublicUrl(cfg, url);
  if (!key) return NextResponse.json({ error: 'bad-url' }, { status: 400, headers: NO_STORE });
  try {
    await r2Delete(cfg, key);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json({ error: 'delete-failed', message: (e as Error)?.message }, { status: 502, headers: NO_STORE });
  }
}
