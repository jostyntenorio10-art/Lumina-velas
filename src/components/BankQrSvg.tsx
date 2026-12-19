import React, { useMemo } from 'react';

interface BankQrSvgProps {
  payload: string;
  accentHex: string;
  label: string;
}

/**
 * Generates a crisp deterministic matrix-style QR visual representing the selected
 * Ecuadorian bank account & exact transfer amount for quick visual scanning reference.
 */
export const BankQrSvg: React.FC<BankQrSvgProps> = ({
  payload,
  accentHex,
  label,
}) => {
  const cells = useMemo(() => {
    const size = 21;
    const grid: boolean[][] = Array.from({ length: size }, () =>
      Array(size).fill(false)
    );

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    let hash = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      hash ^= payload.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= size - 8;
        const inBottomLeft = r >= size - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;

        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        grid[r][c] = (hash >>> 24) % 2 === 0;
      }
    }

    return grid;
  }, [payload]);

  return (
    <div className="inline-flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3">
      <svg
        width="112"
        height="112"
        viewBox="0 0 21 21"
        role="img"
        aria-label={label}
        className="block"
      >
        <rect width="21" height="21" fill="#ffffff" />
        {cells.map((row, r) =>
          row.map((filled, c) =>
            filled ? (
              <rect
                key={`${r}-${c}`}
                x={c}
                y={r}
                width="1"
                height="1"
                fill="#0f172a"
              />
            ) : null
          )
        )}
        <rect
          x="8.5"
          y="8.5"
          width="4"
          height="4"
          rx="0.8"
          fill={accentHex}
          stroke="#ffffff"
          strokeWidth="0.6"
        />
      </svg>
      <span className="mt-1.5 text-[10.5px] font-semibold text-slate-600">
        {label}
      </span>
    </div>
  );
};
