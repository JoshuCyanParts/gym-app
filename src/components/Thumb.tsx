import type { Machine } from '../db';
import { Illust } from './Illust';

/** マシンの参考画像（登録した画像があれば優先、なければ種目イラスト） */
export function Thumb({ machine, exerciseId, size = 56 }: { machine?: Machine; exerciseId?: string; size?: number }) {
  if (machine?.image) {
    return <img src={machine.image} alt="" width={size} height={size} style={{ borderRadius: Math.round(size / 5), objectFit: 'cover', display: 'block', flex: 'none' }} />;
  }
  return <Illust exerciseId={exerciseId ?? machine?.exerciseId} size={size} />;
}

/** 画像を縮小してJPEGのdata URLにする（端末内保存・バックアップ用に小さく） */
export async function resizeImage(file: File, max = 480): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    // 正方形に中央を切り抜く
    const side = Math.min(img.width, img.height);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(max, side);
    c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
