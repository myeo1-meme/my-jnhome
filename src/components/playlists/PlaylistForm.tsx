'use client';
// 플레이리스트 만들기·수정 — 제목·소개·대표 이미지, 연결할 캐릭터·자관, 곡(링크·썸네일·가사·사족), 공개범위
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useHrefBlock } from '@/components/shell/MenuGuard';
import { useLocalList, newId } from '@/lib/postStore';
import { useMenuSettings, canWriteAt, writeKeyOf } from '@/lib/menuStore';
import { Character, CHAR_SEED, Relation, REL_SEED, Visibility } from '@/lib/charStore';
import { Playlist, PlTrack, PL_KEY, PL_SEED, blankTrack, isHttpUrl, trackThumb, ytId } from '@/lib/playlistStore';
import { putBlob, useBlobUrl } from '@/lib/blobStore';
import { KInput, KSelect, KTextarea } from '@/components/ui/Kit';
import { useToast } from '@/components/ui/Toast';
import { EditableDesc, PageTitle } from '@/components/ui/PageText';

const IMG_MAX = 8 * 1024 * 1024;

/** 썸네일 미리보기 — 새로 고른 파일(objectURL)이면 그대로, 저장본·주소는 useBlobUrl */
function Preview({ file, refv, w }: { file?: File; refv?: string; w: number }) {
  const [obj, setObj] = useState<string>();
  useEffect(() => {
    if (!file) { setObj(undefined); return; }
    const u = URL.createObjectURL(file);
    setObj(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const saved = useBlobUrl(file ? undefined : refv);
  const src = obj ?? saved;
  return (
    <div className="pl-thumb" style={{ width: w, height: Math.round(w * 9 / 16), flex: 'none' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div className="ph cool" style={{ width: '100%', height: '100%' }} />}
    </div>
  );
}

/** 편집 중인 곡 — 썸네일은 새 파일(thumbFile)을 고르면 저장할 때 올린다 */
interface EditTrack extends PlTrack { thumbFile?: File }

export function PlaylistForm() {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const blocked = useHrefBlock('/playlists');
  const [all, setAll, loaded] = useLocalList<Playlist>(PL_KEY, PL_SEED);
  const [chars] = useLocalList<Character>('ohome.chars.v1', CHAR_SEED);
  const [rels] = useLocalList<Relation>('ohome.rels.v1', REL_SEED);
  const [menuSet, , menuLoaded] = useMenuSettings();
  const [editId, setEditId] = useState<string | null | undefined>(undefined);   // undefined = 주소를 아직 안 읽음
  const [ready, setReady] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [cover, setCover] = useState<string | undefined>(undefined);
  const [coverFile, setCoverFile] = useState<File | undefined>(undefined);
  const [charIds, setCharIds] = useState<string[]>([]);
  const [relIds, setRelIds] = useState<string[]>([]);
  const [vis, setVis] = useState<Visibility>('public');
  const [tracks, setTracks] = useState<EditTrack[]>([blankTrack(newId())]);
  const [saving, setSaving] = useState(false);

  // 수정이면 ?id= 로 기존 내용을 한 번 채운다
  useEffect(() => { setEditId(new URLSearchParams(window.location.search).get('id')); }, []);
  useEffect(() => {
    if (ready || editId === undefined) return;
    if (!editId) { setReady(true); return; }
    if (!loaded) return;
    const p = all.find(x => x.id === editId);
    if (p) {
      setTitle(p.title); setDesc(p.desc ?? ''); setCover(p.cover);
      setCharIds(p.charIds ?? []); setRelIds(p.relIds ?? []); setVis(p.visibility);
      setTracks(p.tracks.length ? p.tracks.map(t => ({ ...t })) : [blankTrack(newId())]);
    }
    setReady(true);
  }, [editId, loaded, all, ready]);

  if (blocked) return blocked;
  if (!user) {
    return <section className="page"><div className="page-head"><PageTitle href="/playlists">PLAYLIST</PageTitle><p>로그인 후 이용할 수 있습니다</p></div></section>;
  }
  if (!menuLoaded || !ready) return <section className="page" />;
  const existing = editId ? all.find(x => x.id === editId) : undefined;
  if (editId && !existing) {
    return <section className="page"><div className="page-head"><PageTitle href="/playlists">PLAYLIST</PageTitle><p>수정할 플레이리스트를 찾을 수 없습니다</p></div></section>;
  }
  if (existing ? !(isAdmin || existing.authorId === user.id)
    : !canWriteAt(menuSet, writeKeyOf('/playlists'), { loggedIn: true, isAdmin, id: user.id })) {
    return <section className="page"><div className="page-head"><PageTitle href="/playlists">PLAYLIST</PageTitle><p>이 플레이리스트를 만들거나 고칠 권한이 없습니다</p></div></section>;
  }

  const patch = (id: string, v: Partial<EditTrack>) => setTracks(l => l.map(t => (t.id === id ? { ...t, ...v } : t)));
  const moveTrack = (i: number, d: number) => setTracks(l => {
    const j = i + d;
    if (j < 0 || j >= l.length) return l;
    const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);

  const pickImg = (f: File | undefined | null, then: (f: File) => void) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast('이미지 파일을 골라 주세요'); return; }
    if (f.size > IMG_MAX) { toast('이미지는 8MB 이하로 올려 주세요'); return; }
    then(f);
  };

  /** 유튜브 링크면 제목·채널을 공개 oEmbed에서 가져와 빈 칸만 채운다 — 막히면 조용히 넘어가고 직접 적으면 된다 */
  const autofill = async (t: EditTrack) => {
    const url = t.url.trim();
    if (!ytId(url)) return;
    try {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
      if (!r.ok) return;
      const j = await r.json() as { title?: string; author_name?: string };
      setTracks(l => l.map(x => (x.id === t.id
        ? { ...x, title: x.title.trim() ? x.title : (j.title ?? ''), artist: (x.artist ?? '').trim() ? x.artist : (j.author_name ?? '') }
        : x)));
    } catch { /* 네트워크·차단 — 직접 입력 */ }
  };

  const save = async () => {
    if (saving) return;
    if (!title.trim()) { toast('플레이리스트 제목을 입력해 주세요'); return; }
    const kept = tracks.filter(t => t.url.trim() || t.title.trim());
    for (const t of kept) {
      if (!isHttpUrl(t.url)) { toast(`「${t.title.trim() || '제목 없는 곡'}」의 링크를 https:// 로 시작하는 주소로 적어 주세요`); return; }
    }
    if (kept.length === 0) { toast('곡을 한 곡 이상 넣어 주세요'); return; }
    setSaving(true);
    try {
      const coverRef = coverFile ? await putBlob(coverFile) : cover;
      const outTracks: PlTrack[] = [];
      for (const t of kept) {
        const { thumbFile, ...rest } = t;
        const thumb = thumbFile ? await putBlob(thumbFile) : rest.thumb;
        outTracks.push({
          id: rest.id, url: rest.url.trim(), title: rest.title.trim() || '제목 없음',
          artist: rest.artist?.trim() || undefined, thumb: thumb || undefined,
          lyrics: rest.lyrics?.trim() ? rest.lyrics : undefined, note: rest.note?.trim() ? rest.note : undefined,
        });
      }
      const base = {
        title: title.trim(), desc: desc.trim(), cover: coverRef || undefined, tracks: outTracks,
        charIds, relIds, visibility: vis,
      };
      if (existing) {
        setAll(all.map(x => (x.id === existing.id ? { ...x, ...base } : x)));
        toast('저장되었습니다');
        router.push(`/playlists/${existing.id}`);
      } else {
        const p: Playlist = { id: newId(), ...base, date: new Date().toISOString(), author: user.nickname, authorId: user.id };
        setAll([p, ...all]);
        toast('플레이리스트를 만들었습니다');
        router.push(`/playlists/${p.id}`);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : '저장하지 못했습니다 — 잠시 후 다시 시도해 주세요');
      setSaving(false);
    }
  };

  const myChars = chars;   // 연결은 어느 캐릭터든 가능 — 프로필에 나오는 건 이 목록의 공개범위를 따른다

  return (
    <section className="page">
      <div className="page-head">
        <PageTitle href="/playlists">PLAYLIST</PageTitle>
        <EditableDesc k="playlists-write-desc" def={existing ? '플레이리스트 수정' : '테마곡을 링크로 모아 캐릭터·자관에 연결해 보세요'} />
      </div>
      <div className="panel" style={{ padding: 24, display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0,1fr)' }}>
        <div>
          <label className="k-label">제목</label>
          <KInput value={title} onChange={e => setTitle(e.target.value)} placeholder="예) 윤하의 테마곡" />
        </div>
        <div>
          <label className="k-label">소개 (선택)</label>
          <KTextarea value={desc} onChange={e => setDesc(e.target.value)} maxRows={8} placeholder="이 플레이리스트에 대해" />
        </div>
        <div>
          <label className="k-label">대표 이미지 (선택 — 비우면 첫 곡 썸네일)</label>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Preview file={coverFile} refv={cover ?? undefined} w={128} />
            <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
              이미지 고르기
              <input type="file" accept="image/*" style={{ display: 'none' }}
                onChange={e => { pickImg(e.target.files?.[0], f => setCoverFile(f)); e.target.value = ''; }} />
            </label>
            {(coverFile || cover) && <button type="button" className="btn btn-ghost" onClick={() => { setCoverFile(undefined); setCover(undefined); }}>지우기</button>}
          </div>
        </div>

        <div>
          <label className="k-label">연결할 캐릭터</label>
          <div className="pl-pick">
            {myChars.length === 0 && <span className="hint" style={{ margin: 0 }}>등록된 캐릭터가 없습니다</span>}
            {myChars.map(c => (
              <button key={c.id} type="button" className={`chip${charIds.includes(c.id) ? ' on' : ''}`}
                onClick={() => setCharIds(toggle(charIds, c.id))}>{c.name}</button>
            ))}
          </div>
          <label className="k-label" style={{ marginTop: 12 }}>연결할 자관 (자컾)</label>
          <div className="pl-pick">
            {rels.length === 0 && <span className="hint" style={{ margin: 0 }}>등록된 자관이 없습니다</span>}
            {rels.map(r => (
              <button key={r.id} type="button" className={`chip${relIds.includes(r.id) ? ' on' : ''}`}
                onClick={() => setRelIds(toggle(relIds, r.id))}>{r.name}</button>
            ))}
          </div>
          <p className="hint" style={{ margin: '8px 0 0' }}>연결하면 그 캐릭터·자관의 프로필에 이 플레이리스트가 함께 나옵니다 (프로필에는 열람 권한이 있는 사람에게만 보입니다)</p>
        </div>

        <div>
          <label className="k-label">공개범위</label>
          <KSelect value={vis} onChange={v => setVis(v as Visibility)} minWidth={160}
            options={[{ value: 'public', label: '전체 공개' }, { value: 'member', label: '회원만' }, { value: 'private', label: '나만 보기' }]} />
        </div>

        <div>
          <label className="k-label">곡 {tracks.length}개</label>
          <div style={{ display: 'grid', gap: 12 }}>
            {tracks.map((t, i) => (
              <div key={t.id} className="pl-edit-track">
                <div className="pl-edit-head">
                  <b>{String(i + 1).padStart(2, '0')}</b>
                  <span style={{ flex: 1 }} />
                  <button type="button" className="btn btn-ghost" disabled={i === 0} onClick={() => moveTrack(i, -1)} aria-label="위로">↑</button>
                  <button type="button" className="btn btn-ghost" disabled={i === tracks.length - 1} onClick={() => moveTrack(i, 1)} aria-label="아래로">↓</button>
                  <button type="button" className="btn btn-ghost"
                    onClick={() => setTracks(l => (l.length > 1 ? l.filter(x => x.id !== t.id) : [blankTrack(newId())]))}>삭제</button>
                </div>
                <label className="k-label">링크 (유튜브는 바로 재생 · 그 밖의 주소는 새 창)</label>
                <KInput value={t.url} placeholder="https://www.youtube.com/watch?v=…"
                  onChange={e => patch(t.id, { url: e.target.value })} onBlur={() => void autofill(t)} />
                <div className="pl-edit-two">
                  <div><label className="k-label">곡 제목</label><KInput value={t.title} onChange={e => patch(t.id, { title: e.target.value })} /></div>
                  <div><label className="k-label">아티스트 (선택)</label><KInput value={t.artist ?? ''} onChange={e => patch(t.id, { artist: e.target.value })} /></div>
                </div>
                <label className="k-label">썸네일 (선택 — 비우면 유튜브 썸네일)</label>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Preview file={t.thumbFile} refv={t.thumb ?? trackThumb({ url: t.url })} w={96} />
                  <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
                    직접 올리기
                    <input type="file" accept="image/*" style={{ display: 'none' }}
                      onChange={e => { pickImg(e.target.files?.[0], f => patch(t.id, { thumbFile: f })); e.target.value = ''; }} />
                  </label>
                  {(t.thumbFile || t.thumb) && (
                    <button type="button" className="btn btn-ghost" onClick={() => patch(t.id, { thumbFile: undefined, thumb: undefined })}>기본으로</button>
                  )}
                </div>
                <label className="k-label" style={{ marginTop: 10 }}>가사 (선택)</label>
                <KTextarea value={t.lyrics ?? ''} maxRows={10} onChange={e => patch(t.id, { lyrics: e.target.value })} />
                <label className="k-label" style={{ marginTop: 10 }}>사족 (선택)</label>
                <KTextarea value={t.note ?? ''} maxRows={6} onChange={e => patch(t.id, { note: e.target.value })}
                  placeholder="이 곡을 고른 이유, 어울리는 장면 등" />
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-ghost" style={{ marginTop: 12 }}
            onClick={() => setTracks(l => [...l, blankTrack(newId())])}>＋ 곡 추가</button>
        </div>
      </div>
      <div className="form-actions" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
        <button className="btn btn-ghost" onClick={() => router.back()}>취소</button>
        <button className="btn btn-dark" disabled={saving} onClick={() => void save()}>{saving ? '저장 중…' : existing ? '저장' : '만들기'}</button>
      </div>
    </section>
  );
}
