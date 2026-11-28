import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowLeft, Minus, Plus } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";

const FRAME = 280; // on-screen circle size in px
const OUT = 512;   // exported square size in px
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

/** Keeps the photo covering the whole circle so no empty edges show. */
export function clampOffset(x: number, y: number, zoom: number, w: number, h: number) {
  const base = FRAME / Math.min(w, h);
  const maxX = Math.max(0, (w * base * zoom - FRAME) / 2);
  const maxY = Math.max(0, (h * base * zoom - FRAME) / 2);
  return { x: maxX === 0 ? 0 : Math.min(maxX, Math.max(-maxX, x)), y: maxY === 0 ? 0 : Math.min(maxY, Math.max(-maxY, y)) };
}

/** Circular DP framing: drag to move, pinch or slider to zoom 1x–3x, then export a square photo. */
export function AvatarCropper({ file, onCancel, onSave }: { file: File; onCancel: () => void; onSave: (cropped: File) => void }) {
  const [url] = useState(() => URL.createObjectURL(file));
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => { const i = new Image(); i.onload = () => setImg(i); i.src = url; }, [url]);

  const w = img?.naturalWidth ?? 1, h = img?.naturalHeight ?? 1;
  const base = FRAME / Math.min(w, h);
  const setZoomClamped = (z: number) => { const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)); setZoom(nz); setPos(p => clampOffset(p.x, p.y, nz, w, h)); };

  function down(e: PointerEvent<HTMLDivElement>) { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }
  function move(e: PointerEvent<HTMLDivElement>) {
    const prev = pointers.current.get(e.pointerId); if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2 && pts[0] && pts[1]) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (!pinch.current) pinch.current = { dist, zoom };
      else setZoomClamped(pinch.current.zoom * (dist / pinch.current.dist));
      return;
    }
    setPos(p => clampOffset(p.x + e.clientX - prev.x, p.y + e.clientY - prev.y, zoom, w, h));
  }
  function up(e: PointerEvent<HTMLDivElement>) { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; }

  async function save() {
    if (!img) return;
    const canvas = document.createElement("canvas"); canvas.width = OUT; canvas.height = OUT;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    const scale = base * zoom; // screen px per source px
    const srcSize = FRAME / scale;
    const sx = w / 2 - pos.x / scale - srcSize / 2, sy = h / 2 - pos.y / scale - srcSize / 2;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, OUT, OUT);
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", 0.9));
    if (blob) onSave(new File([blob], "dp.jpg", { type: "image/jpeg" }));
  }

  return (
    <div className="vz-fullscreen fixed inset-0 z-[70] flex flex-col bg-background" role="dialog" aria-modal="true" aria-label="Frame your profile picture">
      <header className="flex items-center gap-3 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3">
        <button onClick={onCancel} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full border border-glass-border"><ArrowLeft className="h-5 w-5" /></button>
        <h2 className="font-display text-lg font-semibold">Frame your DP</h2>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6">
        <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="vz-avatar-ring relative touch-none select-none overflow-hidden rounded-full" style={{ width: FRAME + 4, height: FRAME + 4 }}>
          <div className="relative h-full w-full overflow-hidden rounded-full bg-muted">
            {img && <img src={url} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 max-w-none will-change-transform"
              style={{ width: w * base, height: h * base, transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px)) scale(${zoom})` }} />}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Drag to move · pinch or slide to zoom</p>
        <div className="flex w-full max-w-xs items-center gap-3">
          <button aria-label="Zoom out" onClick={() => setZoomClamped(zoom - 0.2)}><Minus className="h-4 w-4" /></button>
          <Slider aria-label="Zoom" min={MIN_ZOOM} max={MAX_ZOOM} step={0.01} value={[zoom]} onValueChange={v => setZoomClamped(v[0] ?? 1)} />
          <button aria-label="Zoom in" onClick={() => setZoomClamped(zoom + 0.2)}><Plus className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <Button className="bg-gradient-brand h-12 w-full rounded-full text-base" disabled={!img} onClick={() => void save()}>Save DP</Button>
      </div>
    </div>
  );
}
