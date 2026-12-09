'use client';
// Screenshot annotation with Konva (free, open-source canvas library): arrows, lines and text.
// Shapes are stored in image coordinates as plain JSON, so they can be re-edited later.
// This file is loaded with next/dynamic and ssr:false (see TradeForm), because Konva needs a browser.
import { useEffect, useRef, useState } from 'react';

type Tool = 'arrow' | 'line' | 'text';
type Shape =
  | { kind: 'arrow' | 'line'; points: number[]; color: string }
  | { kind: 'text'; x: number; y: number; text: string; color: string };

export interface AnnotationResult {
  annotatedDataUrl: string;
  annotationsJson: string;
}

const COLORS = ['#f0616d', '#e5b349', '#4cc38a', '#4aa8ff', '#ffffff'];

function parseShapes(json: string | null): Shape[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as Shape[]) : [];
  } catch {
    return [];
  }
}

// Konva's types are only available after `npm install`; the handle below is kept loosely typed.
/* eslint-disable @typescript-eslint/no-explicit-any */
interface Handle {
  Konva: any;
  stage: any;
  shapesLayer: any;
  scale: number;
  stroke: number;
  fontSize: number;
}

export default function Annotator({ src, initialShapes, onSave, onCancel }: {
  src: string; initialShapes: string | null; onSave: (r: AnnotationResult) => void; onCancel: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<Handle | null>(null);
  const [tool, setTool] = useState<Tool>('arrow');
  const [color, setColor] = useState(COLORS[0]);
  const [shapes, setShapesState] = useState<Shape[]>(() => parseShapes(initialShapes));
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  // Latest values for the pointer handlers, which are attached once.
  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const shapesRef = useRef(shapes);
  toolRef.current = tool;
  colorRef.current = color;

  const draw = () => {
    const h = handle.current;
    if (!h) return;
    h.shapesLayer.destroyChildren();
    for (const s of shapesRef.current) {
      if (s.kind === 'text') {
        h.shapesLayer.add(new h.Konva.Text({ x: s.x, y: s.y, text: s.text, fontSize: h.fontSize, fontStyle: 'bold', fill: s.color, stroke: '#000', strokeWidth: 0.6 }));
      } else if (s.kind === 'arrow') {
        h.shapesLayer.add(new h.Konva.Arrow({ points: s.points, stroke: s.color, fill: s.color, strokeWidth: h.stroke, pointerLength: h.stroke * 4, pointerWidth: h.stroke * 4, lineCap: 'round' }));
      } else {
        h.shapesLayer.add(new h.Konva.Line({ points: s.points, stroke: s.color, strokeWidth: h.stroke, lineCap: 'round' }));
      }
    }
    h.shapesLayer.batchDraw();
  };

  const setShapes = (next: Shape[]) => {
    shapesRef.current = next;
    setShapesState(next);
    draw();
  };

  useEffect(() => {
    let cancelled = false;
    let stage: any = null;
    (async () => {
      try {
        const Konva = (await import('konva')).default as any;
        const img = new Image();
        img.src = src;
        await img.decode();
        if (cancelled || !host.current) return;

        const maxW = host.current.clientWidth || 600;
        const scale = Math.min(1, maxW / img.naturalWidth);
        stage = new Konva.Stage({ container: host.current, width: img.naturalWidth * scale, height: img.naturalHeight * scale });
        const layer = new Konva.Layer({ scaleX: scale, scaleY: scale });
        stage.add(layer);
        layer.add(new Konva.Image({ image: img, width: img.naturalWidth, height: img.naturalHeight }));
        const shapesLayer = new Konva.Group();
        layer.add(shapesLayer);
        const stroke = Math.max(3, Math.round(img.naturalWidth / 220));
        handle.current = { Konva, stage, shapesLayer, scale, stroke, fontSize: Math.max(18, Math.round(img.naturalWidth / 40)) };

        // Drawing: press, drag, release. While dragging we show a live preview node.
        let draft: any = null;
        let start: { x: number; y: number } | null = null;
        const pos = () => {
          const p = stage.getPointerPosition();
          return p ? { x: p.x / scale, y: p.y / scale } : null;
        };
        stage.on('mousedown touchstart', () => {
          const p = pos();
          if (!p) return;
          if (toolRef.current === 'text') {
            const text = window.prompt('Text to place here');
            if (text && text.trim()) setShapes([...shapesRef.current, { kind: 'text', x: p.x, y: p.y, text: text.trim(), color: colorRef.current }]);
            return;
          }
          start = p;
          const props = { points: [p.x, p.y, p.x, p.y], stroke: colorRef.current, fill: colorRef.current, strokeWidth: stroke, pointerLength: stroke * 4, pointerWidth: stroke * 4, lineCap: 'round' };
          draft = toolRef.current === 'arrow' ? new Konva.Arrow(props) : new Konva.Line(props);
          shapesLayer.add(draft);
        });
        stage.on('mousemove touchmove', () => {
          const p = pos();
          if (!draft || !start || !p) return;
          draft.points([start.x, start.y, p.x, p.y]);
          shapesLayer.batchDraw();
        });
        const finish = () => {
          const p = pos();
          if (draft && start && p) {
            const moved = Math.hypot(p.x - start.x, p.y - start.y) > stroke * 2;
            if (moved) setShapes([...shapesRef.current, { kind: toolRef.current === 'arrow' ? 'arrow' : 'line', points: [start.x, start.y, p.x, p.y], color: colorRef.current }]);
            else draw(); // a tap without a drag: discard the preview
          }
          draft = null;
          start = null;
        };
        stage.on('mouseup touchend', finish);

        draw();
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
      handle.current = null;
      stage?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  const save = () => {
    const h = handle.current;
    if (!h) return;
    // Export at the picture's original size, not the (smaller) on-screen size.
    const annotatedDataUrl = h.stage.toDataURL({ pixelRatio: 1 / h.scale, mimeType: 'image/jpeg', quality: 0.85 });
    onSave({ annotatedDataUrl, annotationsJson: JSON.stringify(shapesRef.current) });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 overflow-auto p-3">
      <div className="card max-w-3xl mx-auto space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          {(['arrow', 'line', 'text'] as const).map((t) => (
            <button key={t} type="button" className="chip" aria-pressed={tool === t} onClick={() => setTool(t)}>{t}</button>
          ))}
          <span className="mx-1" />
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
              style={{ background: c, width: 30, height: 30, borderRadius: 999, border: color === c ? '3px solid var(--brand)' : '2px solid var(--line)' }} />
          ))}
          <span className="mx-1" />
          <button type="button" className="btn" disabled={shapes.length === 0} onClick={() => setShapes(shapes.slice(0, -1))}>Undo</button>
          <button type="button" className="btn" disabled={shapes.length === 0} onClick={() => setShapes([])}>Clear</button>
        </div>
        {status === 'loading' && <p className="text-muted text-sm">Loading image...</p>}
        {status === 'error' && <p className="text-loss text-sm">Could not open the annotation tool for this image.</p>}
        <div ref={host} className="annot-host" style={{ lineHeight: 0 }} />
        <div className="flex gap-2 justify-end">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={status !== 'ready'} onClick={save}>Save annotations</button>
        </div>
      </div>
    </div>
  );
}
