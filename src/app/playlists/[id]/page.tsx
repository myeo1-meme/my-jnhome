'use client';
// 플레이리스트 상세 — 소개 · 연결된 캐릭터/자관 · 곡 목록(재생·가사·사족)
import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useHrefBlock } from '@/components/shell/MenuGuard';
import { useLocalList, fmtDate } from '@/lib/postStore';
import { Character, CHAR_SEED, Relation, REL_SEED } from '@/lib/charStore';
import { Playlist, PL_KEY, PL_SEED, canSeePlaylist, playlistCover } from '@/lib/playlistStore';
import { ConfirmModal } from '@/components/ui/Modal';
import { CroppedBlobImg } from '@/components/ui/CropEditor';
import { PageTitle } from '@/components/ui/PageText';
import { PlaylistPlayer } from '@/components/playlists/PlaylistPlayer';

export default function PlaylistDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const blocked = useHrefBlock('/playlists');
  const [all, setAll, loaded] = useLocalList<Playlist>(PL_KEY, PL_SEED);
  const [chars] = useLocalList<Character>('ohome.chars.v1', CHAR_SEED);
  const [rels] = useLocalList<Relation>('ohome.rels.v1', REL_SEED);
  const [delAsk, setDelAsk] = useState(false);
  const p = all.find(x => x.id === id);

  if (!loaded) return <section className="page" />;
  if (blocked) return blocked;
  if (!p || !canSeePlaylist(p, { id: user?.id, isAdmin, loggedIn: !!user })) {
    return (
      <section className="page">
        <div className="page-head"><PageTitle href="/playlists">PLAYLIST</PageTitle><p>플레이리스트를 찾을 수 없거나 열람 권한이 없습니다</p></div>
      </section>
    );
  }
  const canManage = isAdmin || (!!user && p.authorId === user.id);
  const links = [
    ...(p.charIds ?? []).map(cid => chars.find(c => c.id === cid)).filter(Boolean).map(c => ({ key: `c${c!.id}`, label: c!.name, href: `/chars/${c!.slug || c!.id}` })),
    ...(p.relIds ?? []).map(rid => rels.find(r => r.id === rid)).filter(Boolean).map(r => ({ key: `r${r!.id}`, label: r!.name, href: `/rels/${r!.slug || r!.id}` })),
  ];

  return (
    <section className="page">
      <div className="page-head"><PageTitle href="/playlists">PLAYLIST</PageTitle></div>
      <div className="panel pl-detail">
        <div className="pl-head">
          <div className="pl-cover"><CroppedBlobImg fileRef={playlistCover(p)} ph="cool" /></div>
          <div className="pl-head-info">
            <h2>{p.title}</h2>
            <small>{p.tracks.length}곡 · {p.author} · {fmtDate(p.date)}</small>
            {links.length > 0 && (
              <div className="pl-links">
                {links.map(l => <button key={l.key} type="button" className="chip" onClick={() => router.push(l.href)}>{l.label}</button>)}
              </div>
            )}
            {p.desc?.trim() && <p className="pl-desc">{p.desc}</p>}
            {canManage && (
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button className="btn btn-ghost" onClick={() => router.push(`/playlists/write?id=${p.id}`)}>수정</button>
                <button className="btn btn-ghost" onClick={() => setDelAsk(true)}>삭제</button>
              </div>
            )}
          </div>
        </div>
        <PlaylistPlayer pl={p} />
      </div>
      <ConfirmModal open={delAsk} title="플레이리스트 삭제" onClose={() => setDelAsk(false)}
        body={`「${p.title}」을(를) 삭제할까요? 되돌릴 수 없습니다.`}
        buttons={[
          { label: '취소', onClick: () => setDelAsk(false) },
          { label: '삭제', kind: 'dark', onClick: () => { setAll(all.filter(x => x.id !== p.id)); router.push('/playlists'); } },
        ]} />
    </section>
  );
}
