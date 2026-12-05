'use client';
// 리치 텍스트 에디터 (TipTap) — 프로필 탭 등 HTML 콘텐츠 작성용
// 자체 스타일 툴바 (7장 — 기본 UI 금지) · 출력은 HTML, 저장 시 새니타이즈는 렌더 쪽에서 (6.3)
import React, { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Blockquote from '@tiptap/extension-blockquote';
import { TextStyle, Color, FontSize, BackgroundColor } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import { putBlob } from '@/lib/blobStore';
import { useToast } from '@/components/ui/Toast';

/** 로컬 모드용 — 파일을 그대로 본문에 심는다 (서버가 없어 올릴 곳이 없을 때) */
function toDataUrl(f: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}

function TBtn({ on, label, title, onClick }: { on?: boolean; label: React.ReactNode; title: string; onClick: () => void }) {
  return (
    <button type="button" data-tip={title} className={`re-btn ${on ? 'on' : ''}`}
      onMouseDown={e => e.preventDefault()} onClick={onClick}>
      {label}
    </button>
  );
}

/* 글자 색·크기 팝업 — 툴바가 모바일에서 가로 스크롤(overflow)이라, 팝업을 툴바 안에 두면 잘린다.
   그래서 버튼 위치를 재서 화면 기준(fixed)으로 띄운다. 바깥을 누르거나 스크롤하면 닫힌다 */
/* 인용 서식 종류 — 저장은 <blockquote data-variant="…"> 로 한다. 모양은 globals.css (게시글·프로필 소개 등
   어디서 보든 같은 규칙을 쓴다). 바꿀 때는 이 목록과 CSS의 [data-variant]를 함께 고친다 */
export const QUOTE_VARIANTS: { id: string; label: string }[] = [
  { id: '', label: '기본 (왼쪽 선)' },
  { id: 'accent', label: '강조 선' },
  { id: 'quote', label: '따옴표' },
  { id: 'box', label: '박스' },
  { id: 'note', label: '메모 (점선)' },
  { id: 'line', label: '위아래 선' },
  { id: 'sticky', label: '포스트잇' },
  { id: 'dark', label: '다크 카드' },
];
/* 블록인용에 variant 속성을 더한 확장 */
const QuoteWithVariant = Blockquote.extend({
  addAttributes() {
    return {
      variant: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-variant') || null,
        renderHTML: (a: { variant?: string | null }) => (a.variant ? { 'data-variant': a.variant } : {}),
      },
    };
  },
});

const SWATCHES = ['#1b1e23', '#6b7280', '#b91c1c', '#ea580c', '#ca8a04', '#15803d', '#0e7490', '#1d4ed8', '#6d28d9', '#be185d', '#ffffff'];
const SIZES = [11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40];

function Pop({ label, title, on, children }: {
  label: React.ReactNode; title: string; on?: boolean;
  children: (close: () => void) => React.ReactNode;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || btn.current?.contains(t)) return;
      close();
    };
    document.addEventListener('mousedown', down);
    window.addEventListener('resize', close);
    // 본문 스크롤(#appMain)·툴바 스크롤 어디서든 — 캡처로 받아 위치가 어긋나기 전에 닫는다
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [pos]);
  const toggle = () => {
    if (pos) { setPos(null); return; }
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const W = 208;
    setPos({ x: Math.max(8, Math.min(r.left, window.innerWidth - W - 8)), y: r.bottom + 6 });
  };
  return (
    <>
      <button ref={btn} type="button" data-tip={title} className={`re-btn ${on || pos ? 'on' : ''}`}
        onMouseDown={e => e.preventDefault()} onClick={toggle}>{label}</button>
      {pos && (
        <div ref={box} className="re-pop" style={{ left: pos.x, top: pos.y }}
          onMouseDown={e => { if (!(e.target as HTMLElement).closest('input')) e.preventDefault(); }}>
          {children(() => setPos(null))}
        </div>
      )}
    </>
  );
}

export function RichEditor({ value, onChange, placeholder }: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ blockquote: false }), QuoteWithVariant, Image,
      // 글자 색·크기·형광펜 — <span style="color:…"> 형태로 저장된다 (새니타이저가 style을 허용한다)
      TextStyle, Color, FontSize, BackgroundColor,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: value || '<p></p>',
    immediatelyRender: false,
    editorProps: {
      attributes: { class: 're-content prose' },
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  // 외부 값이 완전히 바뀐 경우(탭 전환) 동기화
  useEffect(() => {
    if (editor && value !== editor.getHTML() && !editor.isFocused) {
      editor.commands.setContent(value || '<p></p>', { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  if (!editor) return <div className="re-wrap" style={{ minHeight: 200 }} />;

  /* 이미지는 **올려서** 넣는다 (v2.0 사용자 요청 — 예전엔 URL을 직접 적게 했다).
     다른 이미지들과 같은 경로(putBlob)를 타므로 서버 모드면 저장소에 올라가고 공개 주소가 나온다.
     서버가 없는 로컬 모드에서는 그 주소가 이 브라우저 안에서만 뜻이 있는 파일 id라
     <img>가 읽지 못한다 — 그때만 본문에 그대로 심는다(개발·오프라인용). */
  const insertImage = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const ref = await putBlob(f);
      const src = /^https?:/.test(ref) ? ref : await toDataUrl(f);
      editor.chain().focus().setImage({ src }).run();
    } catch (e) {
      // 조용히 실패하면 「올렸는데 왜 안 들어가지」가 된다 — 사유를 그대로 보여 준다
      // 사유 토스트는 UploadBusy가 전역으로 띄운다 (blobStore의 업로드 실패 이벤트)
      void e;
    }
    setBusy(false);
  };

  return (
    <div className="re-wrap">
      <div className="re-toolbar">
        <TBtn title="굵게" label={<b>B</b>} on={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()} />
        <TBtn title="기울임" label={<i>I</i>} on={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()} />
        <TBtn title="밑줄" label={<u>U</u>} on={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()} />
        <TBtn title="취소선" label={<s>S</s>} on={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()} />
        <span className="re-sep" />
        {/* 글자 색 */}
        <Pop title="글자 색" label={<span className="re-ico-c" style={{ borderBottomColor: (editor.getAttributes('textStyle').color as string) || 'var(--ink)' }}>A</span>}>
          {close => (
            <>
              <div className="re-pop-ttl">글자 색</div>
              <div className="re-sw">
                {SWATCHES.map(c => (
                  <button key={c} type="button" className="re-sw-i" style={{ background: c }} aria-label={c}
                    onClick={() => { editor.chain().focus().setColor(c).run(); close(); }} />
                ))}
              </div>
              <div className="re-pop-row">
                <label>직접 고르기
                  <input type="color" defaultValue={(editor.getAttributes('textStyle').color as string) || '#1b1e23'}
                    onChange={e => editor.chain().focus().setColor(e.target.value).run()} />
                </label>
                <button type="button" className="re-pop-x" onClick={() => { editor.chain().focus().unsetColor().run(); close(); }}>기본색</button>
              </div>
            </>
          )}
        </Pop>
        {/* 형광펜(배경색) */}
        <Pop title="배경 강조색" label={<span className="re-ico-h">A</span>}>
          {close => (
            <>
              <div className="re-pop-ttl">배경 강조색</div>
              <div className="re-sw">
                {['#fff3a3', '#ffd9d9', '#d9f2d9', '#d6e8ff', '#e8dcff', '#ffe0b8', '#e5e7eb'].map(c => (
                  <button key={c} type="button" className="re-sw-i" style={{ background: c }} aria-label={c}
                    onClick={() => { editor.chain().focus().setBackgroundColor(c).run(); close(); }} />
                ))}
              </div>
              <div className="re-pop-row">
                <label>직접 고르기
                  <input type="color" defaultValue="#fff3a3"
                    onChange={e => editor.chain().focus().setBackgroundColor(e.target.value).run()} />
                </label>
                <button type="button" className="re-pop-x" onClick={() => { editor.chain().focus().unsetBackgroundColor().run(); close(); }}>없애기</button>
              </div>
            </>
          )}
        </Pop>
        {/* 글자 크기 */}
        <Pop title="글자 크기" label={<span style={{ fontSize: 12 }}>Aa<small style={{ fontSize: 9 }}>▾</small></span>}>
          {close => (
            <>
              <div className="re-pop-ttl">글자 크기</div>
              <div className="re-sz">
                {SIZES.map(n => (
                  <button key={n} type="button" className="re-sz-i"
                    onClick={() => { editor.chain().focus().setFontSize(`${n}px`).run(); close(); }}>{n}</button>
                ))}
              </div>
              <div className="re-pop-row">
                <button type="button" className="re-pop-x" onClick={() => { editor.chain().focus().unsetFontSize().run(); close(); }}>기본 크기</button>
              </div>
            </>
          )}
        </Pop>
        <span className="re-sep" />
        <TBtn title="제목" label="H2" on={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
        <TBtn title="소제목" label="H3" on={editor.isActive('heading', { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} />
        <span className="re-sep" />
        <TBtn title="글머리 목록" label="•≡" on={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()} />
        <TBtn title="번호 목록" label="1≡" on={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()} />
        <Pop title="인용" on={editor.isActive('blockquote')} label="❝">
          {close => (
            <>
              <div className="re-pop-ttl">인용 서식</div>
              <div className="re-qv">
                {QUOTE_VARIANTS.map(v => (
                  <button key={v.id || 'default'} type="button"
                    className={editor.isActive('blockquote') && ((editor.getAttributes('blockquote').variant as string | null) || '') === v.id ? 'on' : ''}
                    onClick={() => {
                      const c = editor.chain().focus();
                      if (!editor.isActive('blockquote')) c.setBlockquote();
                      c.updateAttributes('blockquote', { variant: v.id || null }).run();
                      close();
                    }}>
                    <blockquote data-variant={v.id || undefined}>가나다</blockquote>
                    <span>{v.label}</span>
                  </button>
                ))}
              </div>
              <div className="re-pop-row">
                <button type="button" className="re-pop-x" onClick={() => { editor.chain().focus().unsetBlockquote().run(); close(); }}>인용 해제</button>
              </div>
            </>
          )}
        </Pop>
        <TBtn title="왼쪽 정렬" label="⇤" on={editor.isActive({ textAlign: 'left' })}
          onClick={() => editor.chain().focus().setTextAlign('left').run()} />
        <TBtn title="가운데 정렬" label="↔" on={editor.isActive({ textAlign: 'center' })}
          onClick={() => editor.chain().focus().setTextAlign('center').run()} />
        <TBtn title="오른쪽 정렬" label="⇥" on={editor.isActive({ textAlign: 'right' })}
          onClick={() => editor.chain().focus().setTextAlign('right').run()} />
        <TBtn title="구분선" label="—" onClick={() => editor.chain().focus().setHorizontalRule().run()} />
        <span className="re-sep" />
        <TBtn title={busy ? '올리는 중…' : '이미지 올리기'} label={busy ? '⏳' : '🖼'}
          onClick={() => { if (!busy) fileRef.current?.click(); }} />
        <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void insertImage(f); }} />
        {/* 실행 취소·다시 실행은 모바일에서 숨김 — 툴바가 두 줄로 넘어가 본문 영역을 침범 (v1.9 사용자 확정)
            (단축키 Ctrl+Z / Ctrl+Shift+Z는 그대로 동작) */}
        <span className="re-sep re-hide-m" />
        <span className="re-hide-m" style={{ display: 'contents' }}>
          <TBtn title="실행 취소" label="↶" onClick={() => editor.chain().focus().undo().run()} />
          <TBtn title="다시 실행" label="↷" onClick={() => editor.chain().focus().redo().run()} />
        </span>
      </div>
      {/* 플레이스홀더는 본문 영역 기준으로 — 툴바가 두 줄이 돼도 안 밀림 (v1.9 사용자 발견) */}
      <div className="re-body">
        <EditorContent editor={editor} />
        {placeholder && editor.isEmpty && <div className="re-ph">{placeholder}</div>}
      </div>
    </div>
  );
}
