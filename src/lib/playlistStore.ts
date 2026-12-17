// 테마곡 플레이리스트 — 캐릭터·자관의 테마곡 모음 (사용자 요청)
// 곡은 브금처럼 링크로 건다(유튜브면 바로 재생·썸네일 자동). 썸네일은 직접 올려 바꿀 수 있고, 가사·사족을 곡마다 달 수 있다.
import type { Visibility } from './charStore';

export interface PlTrack {
  id: string;
  title: string;
  artist?: string;
  /** 곡 링크 — 유튜브는 안에서 재생, 그 밖의 주소(스포티파이·멜론·사운드클라우드 등)는 새 창으로 연다 */
  url: string;
  /** 직접 지정한 썸네일 — 파일 id 또는 이미지 주소. 없으면 유튜브 썸네일 */
  thumb?: string;
  /** 가사 — 글자 그대로(줄바꿈 유지) 보여 준다 */
  lyrics?: string;
  /** 사족 — 이 곡을 고른 이유·메모 */
  note?: string;
}

export interface Playlist {
  id: string;
  title: string;
  /** 플레이리스트 소개 (글자 그대로) */
  desc: string;
  /** 대표 이미지 — 없으면 첫 곡의 썸네일 */
  cover?: string;
  tracks: PlTrack[];
  /** 연결한 캐릭터 · 자관 — 해당 프로필에 이 목록이 나온다 */
  charIds: string[];
  relIds: string[];
  date: string;            // ISO
  author: string;
  authorId: string;
  visibility: Visibility;
}

export const PL_KEY = 'ohome.playlists.v1';
export const PL_SEED: Playlist[] = [];

/** 유튜브 링크 → 영상 id (그 밖의 주소는 null) */
export function ytId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|music\.youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

/** 곡 썸네일 — 직접 지정 > 유튜브 썸네일 > 없음 */
export function trackThumb(t: Pick<PlTrack, 'url' | 'thumb'>): string | undefined {
  if (t.thumb) return t.thumb;
  const id = ytId(t.url);
  return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : undefined;
}

/** 목록 대표 이미지 — 직접 올린 대표 > 첫 곡 썸네일 */
export const playlistCover = (p: Playlist): string | undefined =>
  p.cover || p.tracks.map(trackThumb).find(Boolean);

/** 바깥 링크는 http(s)만 — javascript: 같은 주소를 걸 수 없게 */
export const isHttpUrl = (s: string) => /^https?:\/\/[^\s]+$/i.test(s.trim());

/** 이 사람에게 보이는가 — 내 것·관리자는 전부, 그 밖에는 공개범위대로 */
export function canSeePlaylist(p: Playlist, viewer: { id?: string; isAdmin: boolean; loggedIn: boolean }): boolean {
  return viewer.isAdmin || (!!viewer.id && p.authorId === viewer.id)
    || p.visibility === 'public' || (p.visibility === 'member' && viewer.loggedIn);
}

/** 곡 하나 새로 */
export const blankTrack = (id: string): PlTrack => ({ id, title: '', artist: '', url: '', lyrics: '', note: '' });
