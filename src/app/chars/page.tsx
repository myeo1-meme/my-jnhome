'use client';
// 캐릭터 목록 (커플홈 — v2.1 사용자 요청) — 예전엔 /chars가 목록 없이 /rels로 되돌아갔다.
// 「자놀 → 캐릭터」에서 바로 캐릭터를 추가·수정할 수 있어야 한다는 요청으로, TRPG 캐릭터
// 목록(/tchars)과 같은 모양의 실제 목록 화면으로 바꾼다. 상세·편집 화면은 그대로(/chars/[id], /edit).
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useLocalList } from '@/lib/postStore';
import { Character, CHAR_SEED, charPath } from '@/lib/charStore';
import { SearchBar } from '@/components/ui/Kit';
import { CroppedBlobImg } from '@/components/ui/CropEditor';
import { useConfirmDelete } from '@/components/ui/Modal';
import { EditableDesc, PageTitle } from '@/components/ui/PageText';
import { useMainStore } from '@/lib/mainStore';
import { useCardSort, mergeOrder } from '@/lib/cardSort';

export default function CharsPage() {
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { editOn } = useMainStore();
  const del = useConfirmDelete();
  const [chars, setChars, loaded] = useLocalList<Character>('ohome.chars.v1', CHAR_SEED);
  const [q, setQ] = useState('');

  const query = q.trim().toLowerCase();
  const shown = chars.filter(c => !query
    || c.name.toLowerCase().includes(query)
    || c.sub.toLowerCase().includes(query));

  // 편집모드 카드 드래그 정렬 — 훅이므로 early return보다 먼저
  const sort = useCardSort(shown, next => setChars(mergeOrder(chars, next)), editOn && isAdmin);

  if (!loaded) return <section className="page" />;

  return (
    <section className="page">
      <div className="page-head">
        <PageTitle>CHARACTERS</PageTitle>
        <EditableDesc k="chars-desc" def="자관에 쓰는 캐릭터 — 클릭하면 상세·편집으로 이동합니다" />
        <div className="head-actions">
          <SearchBar placeholder="이름·소속 검색" onSearch={setQ} />
          {isAdmin && <button className="btn btn-dark" onClick={() => router.push('/chars/new?next=/chars')}>＋ ADD</button>}
        </div>
      </div>

      <div className="tc-grid">
        {shown.map((c, i) => {
          const rep = c.thumbId ?? c.arts?.[0];
          return (
            <div key={c.id} className="panel tc-card" {...sort(i)}
              style={{ cursor: 'var(--cur-pointer,pointer)', ...(sort(i) as { style?: React.CSSProperties }).style }}
              onClick={() => { if (!editOn) router.push(charPath(c)); }}>
              <div className="main" style={{ cursor: 'var(--cur-pointer,pointer)' }}>
                <CroppedBlobImg fileRef={rep} crop={c.thumbCrop} ph={c.thumbClass} />
                {isAdmin && (
                  <div className="th-actions hv-actions">
                    <button onClick={e => { e.stopPropagation(); router.push(`${charPath(c)}/edit`); }}>EDIT</button>
                    <button className="del" onClick={e => {
                      e.stopPropagation();
                      del.ask(`「${c.name}」를 삭제하시겠습니까? — 이 캐릭터를 쓰는 자관의 멤버 자리에서도 빠집니다.`,
                        () => setChars(chars.filter(x => x.id !== c.id)));
                    }}>DELETE</button>
                  </div>
                )}
              </div>
              <div className="bd">
                <b className="nm">
                  {c.name}
                  {!c.own && <span className="pill dark">상대</span>}
                </b>
                {c.sub && <small className="meta">{c.sub}</small>}
              </div>
            </div>
          );
        })}
      </div>
      {shown.length === 0 && (
        <div className="panel" style={{ textAlign: 'center', padding: 44, fontSize: 13, color: 'var(--faint)' }}>
          {query ? '검색 결과가 없습니다' : '등록된 캐릭터가 없습니다'}
        </div>
      )}
      {del.element}
    </section>
  );
}
