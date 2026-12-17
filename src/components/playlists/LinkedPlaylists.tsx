'use client';
// 캐릭터·자관 프로필에 붙는 「테마곡 플레이리스트」 — 그 캐릭터(자관)에 연결된 목록만, 볼 수 있는 것만
import React from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useLocalList } from '@/lib/postStore';
import { Playlist, PL_KEY, PL_SEED, canSeePlaylist } from '@/lib/playlistStore';
import { PlaylistPlayer } from './PlaylistPlayer';

export function LinkedPlaylists({ charId, relId, asPanel }: { charId?: string; relId?: string; asPanel?: boolean }) {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const [all] = useLocalList<Playlist>(PL_KEY, PL_SEED);
  const mine = all
    .filter(p => (charId && (p.charIds ?? []).includes(charId)) || (relId && (p.relIds ?? []).includes(relId)))
    .filter(p => canSeePlaylist(p, { id: user?.id, isAdmin, loggedIn: !!user }));
  if (mine.length === 0) return null;
  return (
    <div className={asPanel ? 'panel widget pl-linked pl-linked-panel' : 'pl-linked'} style={asPanel ? { marginTop: 16 } : undefined}>
      {asPanel ? <h4>테마곡</h4> : <h3 className="tab-tt" style={{ marginTop: 22 }}>테마곡</h3>}
      {mine.map(p => (
        <div key={p.id} className="pl-linked-item">
          <div className="pl-linked-head">
            <b>{p.title}</b>
            <button type="button" className="btn btn-ghost" onClick={() => router.push(`/playlists/${p.id}`)}>전체 보기 ›</button>
          </div>
          <PlaylistPlayer pl={p} compact />
        </div>
      ))}
    </div>
  );
}
