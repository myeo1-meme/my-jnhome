// Cloudflare R2 연결 (이미지·파일 전용) — Firebase Storage를 대신한다.
//
// 왜 R2인가: Firebase는 Storage를 한 번이라도 켜면 프로젝트 전체가 종량제(Blaze) 요금제로
// 바뀐다(무료 한도 안에서는 0원이 청구되지만, 카드 등록과 "종량제 전환"이 강제된다).
// Cloudflare R2는 카드 없이 무료 한도(10GB 저장 · 월 1,000만 다운로드)만으로 시작할 수 있고,
// 무엇보다 **다운로드(egress) 요금이 아예 없다** — 그림이 많은 개인홈에 유리하다.
//
// R2는 Firebase Storage와 달리 브라우저가 버킷에 직접 쓸 수 없다(공개 키로 열면 누구나 버킷을
// 통째로 비울 수 있다). 그래서 비밀키는 서버(Vercel 환경변수)에만 두고, 업로드·목록·삭제는
// 전부 /api/r2 라우트를 거친다 — 브라우저는 이 라우트만 호출한다 (src/lib/backend/firebaseBackend.ts).
import { S3Client, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** 업로드한 파일이 실제로 보이는 주소 — R2 버킷의 "공개 액세스" 개발 도메인(*.r2.dev)이나
   *  연결해 둔 커스텀 도메인. 끝에 /가 없어야 한다 */
  publicBaseUrl: string;
}

/** 환경변수에서 R2 설정 읽기 — 하나라도 비어 있으면 R2를 안 쓰는 설치(=아직 Firebase Storage 그대로)로 본다 */
export function r2Config(): R2Config | null {
  const accountId = (process.env.R2_ACCOUNT_ID ?? '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID ?? '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY ?? '').trim();
  const bucket = (process.env.R2_BUCKET_NAME ?? '').trim();
  const publicBaseUrl = (process.env.R2_PUBLIC_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicBaseUrl) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket, publicBaseUrl };
}

let cached: { cfgKey: string; client: S3Client } | null = null;

export function r2Client(cfg: R2Config): S3Client {
  const key = `${cfg.accountId}:${cfg.accessKeyId}`;
  if (cached?.cfgKey === key) return cached.client;
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
  });
  cached = { cfgKey: key, client };
  return client;
}

/** Firebase Storage 때와 같은 경로 규칙 — ohome/ 아래 날짜+난수로 겹치지 않게 (storage.rules의
 *  ohome/{allPaths=**} 와 같은 자리를 그대로 쓴다. R2에는 "규칙"이 없고 이 라우트가 그 역할을 한다) */
export function newObjectKey(ext: string): string {
  const safeExt = ext.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'bin';
  const rand = Math.random().toString(36).slice(2, 10);
  return `ohome/${Date.now()}-${rand}.${safeExt}`;
}

export async function r2Put(cfg: R2Config, key: string, body: Buffer, contentType: string) {
  await r2Client(cfg).send(new PutObjectCommand({
    Bucket: cfg.bucket, Key: key, Body: body, ContentType: contentType,
  }));
  return `${cfg.publicBaseUrl}/${key}`;
}

export async function r2Delete(cfg: R2Config, key: string) {
  await r2Client(cfg).send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
}

export async function r2List(cfg: R2Config): Promise<{ key: string; size: number }[]> {
  const out: { key: string; size: number }[] = [];
  let token: string | undefined;
  do {
    const res = await r2Client(cfg).send(new ListObjectsV2Command({
      Bucket: cfg.bucket, Prefix: 'ohome/', ContinuationToken: token, MaxKeys: 1000,
    }));
    for (const o of res.Contents ?? []) {
      if (o.Key) out.push({ key: o.Key, size: o.Size ?? 0 });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

/** 공개 주소 → R2 object key (삭제 요청은 uploadFile이 돌려준 주소로 들어온다) */
export function keyFromPublicUrl(cfg: R2Config, url: string): string | null {
  if (!url.startsWith(`${cfg.publicBaseUrl}/`)) return null;
  return url.slice(cfg.publicBaseUrl.length + 1);
}
