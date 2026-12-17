'use client';
// 플레이리스트 보기 — 곡 목록 + 재생. 유튜브 링크는 위의 플레이어에서 바로 재생하고, 다른 링크는 새 창으로 연다.
// 곡마다 가사·사족을 펼쳐 볼 수 있다. (상세 페이지와 캐릭터·자관 프로필이 같이 쓴다)
import React, { useState } from 'react';
import { CroppedBlobImg } from '@/components/ui/CropEditor';
import { Playlist, PlTrack, trackThumb, ytId, isHttpUrl } from '@/lib/playlistStore';

/** 곡 썸네일 — 직사각형(16:9) */
export function TrackThumb({ t, w = 72 }: { t: Pick<PlTrack, 'url' | 'thumb'>; w?: number }) {
  return (
    <div className="pl-thumb" style={{ width: w, height: Math.round(w * 9 / 16) }}>
      <CroppedBlobImg fileRef={trackThumb(t)} ph="cool" />
    </div>
  );
}

export function PlaylistPlayer({ pl, compact }: { pl: Playlist; compact?: boolean }) {
  const [cur, setCur] = useState(0);        // 지금 고른 곡
  const [open, setOpen] = useState<string | null>(null);   // 가사·사족을 펼친 곡
  const [playing, setPlaying] = useState(false);
  const tracks = pl.tracks;
  if (tracks.length === 0) return <div className="pl-empty">아직 곡이 없습니다</div>;
  const t = tracks[Math.min(cur, tracks.length - 1)];
  const vid = ytId(t.url);

  const pick = (i: number) => { setCur(i); setPlaying(true); };
  const move = (d: number) => pick((cur + d + tracks.length) % tracks.length);

  return (
    <div className={`pl-player${compact ? ' compact' : ''}${compact && !playing ? ' idle' : ''}`}>
      {/* 재생 칸 — 유튜브만 안에서. 누르기 전에는 썸네일만 두어 페이지를 열자마자 영상이 로드되지 않게 한다 */}
      <div className="pl-stage">
        {playing && vid ? (
          <iframe key={t.id} title={t.title || 'track'}
            src={`https://www.youtube-nocookie.com/embed/${vid}?autoplay=1&rel=0`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        ) : (
          <button type="button" className="pl-stage-cover" onClick={() => (vid ? setPlaying(true) : undefined)}
            style={{ cursor: vid ? 'pointer' : 'default' }} aria-label="재생">
            <div className="pl-stage-img"><CroppedBlobImg fileRef={trackThumb(t)} ph="cool" /></div>
            {vid && <span className="pl-play">▶</span>}
          </button>
        )}
      </div>
      <div className="pl-now">
        <div style={{ minWidth: 0 }}>
          <b>{t.title || '제목 없음'}</b>
          {t.artist && <small>{t.artist}</small>}
        </div>
        <div className="pl-ctl">
          <button type="button" className="btn btn-ghost" onClick={() => move(-1)} aria-label="이전 곡">‹</button>
          <button type="button" className="btn btn-ghost" onClick={() => move(1)} aria-label="다음 곡">›</button>
          {!vid && isHttpUrl(t.url) && (
            <a className="btn btn-dark" href={t.url} target="_blank" rel="noopener noreferrer">링크 열기 ↗</a>
          )}
        </div>
      </div>

      <ol className="pl-tracks">
        {tracks.map((x, i) => {
          const extra = !!(x.lyrics?.trim() || x.note?.trim());
          const on = open === x.id;
          return (
            <li key={x.id} className={i === cur ? 'on' : ''}>
              <div className="pl-row" onClick={() => pick(i)}>
                <span className="pl-no">{i === cur && playing ? '♪' : String(i + 1).padStart(2, '0')}</span>
                <TrackThumb t={x} w={compact ? 64 : 80} />
                <div className="pl-meta">
                  <b>{x.title || '제목 없음'}</b>
                  {x.artist && <small>{x.artist}</small>}
                </div>
                {extra && (
                  <button type="button" className="pl-more" aria-expanded={on}
                    onClick={e => { e.stopPropagation(); setOpen(on ? null : x.id); }}>
                    {on ? '접기' : '가사·메모'}
                  </button>
                )}
              </div>
              {extra && on && (
                <div className="pl-extra">
                  {/* 글자 그대로 — HTML로 해석하지 않는다 */}
                  {x.note?.trim() && <p className="pl-note">{x.note}</p>}
                  {x.lyrics?.trim() && <pre className="pl-lyrics">{x.lyrics}</pre>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
