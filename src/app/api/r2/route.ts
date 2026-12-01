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

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_SIZE = 20 * 1024 * 1024;   // storage.rules와 같은 한도(20MB)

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

  const ext = (String(form.get('ext') ?? '').trim() || file.name.split('.').pop() || 'bin');
  const key = newObjectKey(ext);
  const buf = Buffer.from(await file.arrayBuffer());
  try {
    const url = await r2Put(cfg, key, buf, file.type || 'application/octet-stream');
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
