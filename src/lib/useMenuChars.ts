'use client';
// 메뉴(모바일 홈 메뉴 위젯·햄버거 서랍)의 「캐릭터」 아래에 캐릭터를 바로 펼쳐 보여 주기 위한 목록 (v2.1 사용자 요청).
// 공개범위는 캐릭터 상세 화면과 같은 기준 — 비공개는 관리자만, 멤버공개는 로그인한 사람만 (권한을 받은 사람은 예외).
import { useAuth } from '@/lib/auth';
import { useLocalList } from '@/lib/postStore';
import { Character, CHAR_SEED, charGrant } from '@/lib/charStore';

export function useMenuChars() {
  const { user, isAdmin } = useAuth();
  const [chars, , loaded] = useLocalList<Character>('ohome.chars.v1', CHAR_SEED);
  const list = chars.filter(c =>
    isAdmin
    || c.visibility === 'public'
    || (c.visibility === 'member' && !!user)
    || !!charGrant(c, user?.id));
  return { list, isAdmin, loaded };
}

/** 캐릭터 메뉴 항목인가 — 이 항목 아래에 캐릭터 목록을 붙인다 */
export const isCharsMenuHref = (href: string) => href === '/chars';
