'use client';
// 플레이리스트 목록 — 캐릭터·자관의 테마곡 모음을 카드로
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useHrefBlock } from '@/components/shell/MenuGuard';
import { useMenuSettings, canWriteAt, writeKeyOf } from '@/lib/menuStore';
import { useLocalList, fmtDate } from '@/lib/postStore';
import { Character, CHAR_SEED, Relation, REL_SEED } from '@/lib/charStore';
import { Playlist, PL_KEY, PL_SEED, canSeePlaylist, playlistCover } from '@/lib/playlistStore';
import { SearchBar, Pager } from '@/components/ui/Kit';
import { CroppedBlobImg } from '@/components/ui/CropEditor';
import { EditableDesc, PageTitle } from '@/components/ui/PageText';

const PER = 12;

export default function PlaylistsPage() {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const blocked = useHrefBlock('/playlists');
  const [all, , loaded] = useLocalList<Playlist>(PL_KEY, PL_SEED);
  const [chars] = useLocalList<Character>('ohome.chars.v1', CHAR_SEED);
  const [rels] = useLocalList<Relation>('ohome.rels.v1', REL_SEED);
  const [menuSet] = useMenuSettings();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = q.trim().toLowerCase();
  const nameOf = (p: Playlist) => [
    ...(p.charIds ?? []).map(id => chars.find(c => c.id === id)?.name),
    ...(p.relIds ?? []).map(id => rels.find(r => r.id === id)?.name),
  ].filter(Boolean) as string[];
  const visible = all
    .filter(p => canSeePlaylist(p, { id: user?.id, isAdmin, loggedIn: !!user }))
    .filter(p => !query || p.title.toLowerCase().includes(query)
      || nameOf(p).some(n => n.toLowerCase().includes(query))
      || p.tracks.some(t => t.title.toLowerCase().includes(query) || (t.artist ?? '').toLowerCase().includes(query)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const pages = Math.max(1, Math.ceil(visible.length / PER));
  const cur = Math.min(page, pages);
  const paged = visible.slice((cur - 1) * PER, cur * PER);
  useEffect(() => { setPage(1); }, [q]);

  if (blocked) return blocked;
  return (
    <section className="page">
      <div className="page-head">
        <PageTitle>PLAYLIST</PageTitle>
        <EditableDesc k="playlists-desc" def="캐릭터·자관의 테마곡 모음" />
      </div>
      <div className="toolrow">
        <div />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <SearchBar onSearch={setQ} />
          {canWriteAt(menuSet, writeKeyOf('/playlists'), { loggedIn: !!user, isAdmin, id: user?.id }) && (
            <button className="btn btn-dark" onClick={() => router.push('/playlists/write')}>＋ 만들기</button>
          )}
        </div>
      </div>

      {visible.length > 0 && (
        <div className="pl-grid">
          {paged.map(p => {
            const names = nameOf(p);
            return (
              <div key={p.id} className="panel g-item pl-card" onClick={() => router.push(`/playlists/${p.id}`)}>
                <div className="thumb">
                  <div style={{ position: 'absolute', inset: 0 }}><CroppedBlobImg fileRef={playlistCover(p)} ph="cool" /></div>
                  <span className="vmark">♪</span>
                </div>
                <div className="info">
                  <b>{p.title}</b>
                  <small>
                    {p.tracks.length}곡 · {p.author} · {fmtDate(p.date)}
                    {names.map(n => <i key={n} className="tag-in">{n}</i>)}
                  </small>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {loaded && visible.length === 0 && (
        <div className="panel" style={{ textAlign: 'center', padding: 44, fontSize: 13, color: 'var(--faint)' }}>
          {q ? '검색 결과가 없습니다' : '아직 만든 플레이리스트가 없습니다'}
        </div>
      )}
      {pages > 1 && (
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
          <Pager page={cur} total={pages} onChange={setPage} />
        </div>
      )}
    </section>
  );
}
