'use client';
// Renders the output of core/markdown.ts as React elements. No HTML strings are injected.
import { useMemo } from 'react';
import { parseMarkdown, type Inline } from '../core/markdown.ts';

function Inl({ items }: { items: Inline[] }) {
  return (
    <>
      {items.map((i, k) =>
        i.t === 'bold' ? <strong key={k}>{i.v}</strong>
        : i.t === 'italic' ? <em key={k}>{i.v}</em>
        : i.t === 'code' ? <code key={k}>{i.v}</code>
        : <span key={k}>{i.v}</span>,
      )}
    </>
  );
}

export function Md({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="md">
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'heading': {
            const H = `h${b.level}` as 'h1' | 'h2' | 'h3';
            return <H key={i}><Inl items={b.inline} /></H>;
          }
          case 'para':
            return <p key={i}><Inl items={b.inline} /></p>;
          case 'list': {
            const L = b.ordered ? 'ol' : 'ul';
            return <L key={i}>{b.items.map((it, k) => <li key={k}><Inl items={it} /></li>)}</L>;
          }
          case 'code':
            return <pre key={i}><code>{b.v}</code></pre>;
        }
      })}
    </div>
  );
}
