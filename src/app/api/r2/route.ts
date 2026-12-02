// Cloudflare R2 중계는 없앴습니다 — 사진은 Firebase Storage로 바로 올라가므로 이 주소를 부르는 곳이 없습니다.
// 이 파일은 옛 버전 위에 덮어써도 빌드가 깨지지 않도록 남겨 둔 빈 응답입니다. 지워도 됩니다.
import { NextResponse } from 'next/server';

const gone = () => NextResponse.json({ error: 'removed' }, { status: 410, headers: { 'Cache-Control': 'no-store' } });

export function GET() { return gone(); }
export function POST() { return gone(); }
export function DELETE() { return gone(); }
