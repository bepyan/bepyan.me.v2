// public/img/blur-placeholder/manhattan-bridge.avif를 plaiceholder 3.0.0에 넣어 얻은 값
const CSS_ROWS = [
  ['#797f91', '#78b5ec', '#8dc4f9', '#607a9b'],
  ['#948991', '#80afd5', '#87afcf', '#43444d'],
  ['#716c70', '#789bb2', '#485f6c', '#2f2628'],
  ['#433b35', '#3c4949', '#4b565a', '#352b2b'],
];
const BASE64_ROWS = [
  ['#8a91a3', '#ace7ff', '#cbffff', '#6d87a9'],
  ['#aea3ab', '#afddff', '#b5deff', '#31333b'],
  ['#777276', '#99bcd4', '#435b68', '#0e0001'],
  ['#2c251f', '#2b3838', '#424d51', '#180c0c'],
];
const POSITIONS = ['0 0', '0 33.3%', '0 66.7%', '0 100%'];

const toGradient = (row: string[]) =>
  `linear-gradient(90deg, ${row
    .map((color, i) => `${color} ${i * 25}% ${(i + 1) * 25}%`)
    .join(', ')})`;

export function GradientRows() {
  return (
    <div className="mx-auto flex max-w-[320px] flex-col gap-2">
      {CSS_ROWS.map((row, i) => (
        <div key={POSITIONS[i]} className="flex items-center gap-3">
          <div
            className="h-12 flex-1 rounded-sm"
            style={{ backgroundImage: toGradient(row) }}
          />
          <span className="w-16 font-mono text-xs opacity-70">
            {POSITIONS[i]}
          </span>
        </div>
      ))}
    </div>
  );
}

function PixelGrid({ label, rows }: { label: string; rows: string[][] }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-2">
      <div className="grid aspect-square w-full grid-cols-4 overflow-hidden rounded-2xl">
        {rows.flat().map((color, i) => (
          <div key={i} style={{ backgroundColor: color }} />
        ))}
      </div>
      <span className="font-mono text-xs opacity-70">{label}</span>
    </div>
  );
}

export function OutputColors() {
  return (
    <div className="mx-auto flex max-w-[400px] gap-4">
      <PixelGrid label="css" rows={CSS_ROWS} />
      <PixelGrid label="base64" rows={BASE64_ROWS} />
    </div>
  );
}
