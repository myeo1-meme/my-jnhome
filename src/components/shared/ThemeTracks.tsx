'use client';
// 테마곡 (v2.3 사용자 요청) — 자캐(Character)·자컵(Relation) 프로필에 직접 붙는 곡 목록.
// 브금추가(bgmStore)와 같은 링크 방식을 빌리되, 재생목록과는 분리된 별도 데이터(themeTracks)다.
// 여기 두 컴포넌트를 캐릭터·자관의 수정 폼과 상세 페이지 양쪽에서 그대로 재사용한다.
import React, { useState } from 'react';
import { ThemeTrack } from '@/lib/charStore';
import { newId } from '@/lib/postStore';
import { parseVideoId } from '@/lib/bgmStore';
import { putBlob, useBlobUrl } from '@/lib/blobStore';
import { KInput, KTextarea } from '@/components/ui/Kit';
import { DragList } from '@/components/ui/DragList';
import { useConfirmDelete } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

/** 트랙 하나의 썸네일 — 직접 올린 사진(thumbId) 우선, 없으면 유튜브 기본 썸네일, 그것도 없으면 빈 칸 */
function TrackThumb({ t }: { t: ThemeTrack }) {
  const customUrl = useBlobUrl(t.thumbId);
  const vid = parseVideoId(t.url);
  const src = customUrl ?? (vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : null);
  return (
    <div className="tt-thumb">
      {src ? <img src={src} alt="" /> : <span>♪</span>}
    </div>
  );
}

/** 유튜브 링크면 oEmbed로 제목을 가져온다 — 실패하거나 유튜브가 아니면 null (직접 입력 요구) */
async function fetchYoutubeTitle(url: string): Promise<string | null> {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.title === 'string' ? j.title : null;
  } catch { return null; }
}

/** 가사·사족 펼치기 — 읽기/수정 양쪽에서 같은 모양으로 쓴다 */
function TrackExtra({ lyrics, note, editable, onLyrics, onNote }: {
  lyrics?: string; note?: string; editable?: boolean;
  onLyrics?: (v: string) => void; onNote?: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!editable && !lyrics?.trim() && !note?.trim()) return null;
  return (
    <div className="tt-extra">
      <button type="button" className="tt-toggle" onClick={() => setOpen(o => !o)}>
        {open ? '가사·사족 접기' : '가사·사족 보기'}
      </button>
      {open && (
        editable ? (
          <div className="tt-extra-edit">
            <KTextarea placeholder="가사" value={lyrics ?? ''} maxRows={8}
              onChange={e => onLyrics?.(e.target.value)} />
            <KTextarea placeholder="사족" value={note ?? ''} maxRows={4}
              onChange={e => onNote?.(e.target.value)} />
          </div>
        ) : (
          <div className="tt-extra-view">
            {lyrics?.trim() && <pre className="tt-lyrics">{lyrics}</pre>}
            {note?.trim() && <p className="tt-note">{note}</p>}
          </div>
        )
      )}
    </div>
  );
}

/** 수정 화면용 — 추가·삭제·순서변경·제목/가사/사족 편집, 썸네일 직접 올리기 */
export function ThemeTracksEditor({ tracks, onChange }: {
  tracks: ThemeTrack[]; onChange: (t: ThemeTrack[]) => void;
}) {
  const toast = useToast();
  const del = useConfirmDelete();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);

  const add = async () => {
    const u = url.trim();
    if (!u) { toast('링크를 입력해 주세요'); return; }
    let t = title.trim();
    if (!t) {
      setAdding(true);
      t = (await fetchYoutubeTitle(u)) ?? '';
      setAdding(false);
      if (!t) { toast('제목을 자동으로 가져오지 못했습니다 — 직접 입력해 주세요'); return; }
    }
    onChange([...tracks, { id: newId(), url: u, title: t }]);
    setUrl(''); setTitle('');
  };

  const patch = (id: string, p: Partial<ThemeTrack>) =>
    onChange(tracks.map(t => (t.id === id ? { ...t, ...p } : t)));

  const setThumb = async (id: string, file: File) => {
    try {
      const ref = await putBlob(file);
      patch(id, { thumbId: ref });
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : '썸네일을 올리지 못했습니다');
    }
  };

  return (
    <div className="tt-wrap">
      <DragList items={tracks} keyOf={t => t.id} onReorder={onChange}
        render={t => (
          <div className="tt-row">
            <span className="drag-h">⠿</span>
            <TrackThumb t={t} />
            <div className="tt-body">
              <KInput value={t.title} placeholder="제목" onChange={e => patch(t.id, { title: e.target.value })} />
              <KInput value={t.url} placeholder="링크(유튜브 등)" onChange={e => patch(t.id, { url: e.target.value })} />
              <div className="tt-row-actions">
                <label className="btn btn-ghost sm">
                  썸네일 직접 올리기
                  <input type="file" accept="image/*" style={{ display: 'none' }}
                    onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setThumb(t.id, f); }} />
                </label>
                {t.thumbId && (
                  <button type="button" className="btn btn-ghost sm" onClick={() => patch(t.id, { thumbId: undefined })}>
                    직접 올린 썸네일 해제
                  </button>
                )}
              </div>
              <TrackExtra lyrics={t.lyrics} note={t.note} editable
                onLyrics={v => patch(t.id, { lyrics: v })} onNote={v => patch(t.id, { note: v })} />
            </div>
            <button type="button" className="tt-del" onClick={() => del.ask(
              `「${t.title}」를 목록에서 빼시겠습니까?`,
              () => onChange(tracks.filter(x => x.id !== t.id)),
            )}>✕</button>
          </div>
        )} />

      <div className="tt-add">
        <KInput value={url} placeholder="곡 링크 (유튜브 등)" onChange={e => setUrl(e.target.value)} />
        <KInput value={title} placeholder="제목 (비우면 유튜브에서 자동으로 가져옵니다)"
          onChange={e => setTitle(e.target.value)} />
        <button type="button" className="btn btn-dark" disabled={adding} onClick={add}>
          {adding ? '가져오는 중…' : '+ ADD TRACK'}
        </button>
      </div>
      {del.element}
    </div>
  );
}

/** 상세 페이지용 — 읽기 전용, 비어 있으면 아무것도 렌더하지 않는다.
 *  제목·패널 테두리는 안 두고 목록만 그린다 — 쓰는 쪽(전용 탭이든, 섹션 한 칸이든)에서
 *  자기 화면에 맞는 제목·패널을 씌운다 (v2.3 사용자 요청으로 전용 탭 분리하며 정리). */
export function ThemeTracksView({ tracks }: { tracks?: ThemeTrack[] }) {
  const [playing, setPlaying] = useState<string | null>(null);
  if (!tracks || tracks.length === 0) return null;
  return (
    <div className="tt-list">
      {tracks.map(t => {
        const vid = parseVideoId(t.url);
        const isPlaying = playing === t.id;
        return (
          <div className="tt-row view" key={t.id}>
            {vid ? (
              <button type="button" className="tt-thumb-link tt-play-btn" onClick={() => setPlaying(isPlaying ? null : t.id)}>
                <TrackThumb t={t} />
                <span className="tt-play-ico">{isPlaying ? '❚❚' : '▶'}</span>
              </button>
            ) : (
              <a href={t.url} target="_blank" rel="noreferrer" className="tt-thumb-link"><TrackThumb t={t} /></a>
            )}
            <div className="tt-body">
              <a href={t.url} target="_blank" rel="noreferrer" className="tt-name">{t.title}</a>
              <TrackExtra lyrics={t.lyrics} note={t.note} />
              {/* 사이트 안에서 바로 재생 (v2.3 사용자 요청) — 유튜브 링크만 임베드 가능,
                  한 번에 한 곡만: 다른 곡을 누르면 자동으로 바뀐다 */}
              {isPlaying && vid && (
                <div className="tt-player">
                  <iframe
                    src={`https://www.youtube.com/embed/${vid}?autoplay=1`}
                    title={t.title} allow="autoplay; encrypted-media" allowFullScreen />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
