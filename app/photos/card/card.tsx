"use client";

const GRAYS = ["#ffffff", "#c8c8c8", "#a0a0a0", "#777777", "#555555", "#343434"];
const COLORS = [["Red", "#af363c"], ["Green", "#469449"], ["Blue", "#383d96"], ["Yellow", "#e7c71f"], ["Purple", "#5e3c6c"], ["Orange", "#d67e2c"]];
const SIZE = 100;

/** Lines every millimeter or eighth of an inch along one side, in mm. */
function Ruler({ isInches }: { isInches?: boolean }) {
  const step = isInches ? 25.4 / 8 : 1;
  const [long, mid] = isInches ? [8, 4] : [10, 5];
  // Room for the first number, and a whole count at the end.
  const start = 10;
  const count = isInches ? 24 : 80;
  return (
    <>
      {Array.from({ length: count + 1 }, (_, i) => {
        const at = start + i * step;
        const length = i % long === 0 ? 6 : i % mid === 0 ? 4.5 : 3;
        return (
          <g key={i}>
            <line x1={at} x2={at} y1={0} y2={length} stroke="#000" strokeWidth={0.2} />
            {i % long === 0 && <text x={at} y={9.5} fontSize={3.2} textAnchor="middle">{i / long}</text>}
          </g>
        );
      })}
      <text x={3} y={5} fontSize={3.2}>{isInches ? "in" : "cm"}</text>
    </>
  );
}

/** A 10 cm square with rulers, grays and colors, to hold next to a bud (T311). Always black on white. */
export function SizeCard() {
  return (
    <>
      <button type="button" onClick={() => window.print()} className="min-h-12 self-start rounded bg-zinc-900 px-4 py-2 text-white print:hidden dark:bg-zinc-100 dark:text-zinc-900">
        Print the card
      </button>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100mm" height="100mm" className="h-auto max-w-full print:h-[100mm] print:max-w-none" role="img" aria-label="A card with rulers in centimeters and inches, gray and color patches and room for a name" fill="#000" fontFamily="sans-serif">
        <rect width={SIZE} height={SIZE} fill="#fff" stroke="#000" strokeWidth={0.4} />
        <Ruler />
        {/* Inches along the bottom, turned around so both read from outside. */}
        <g transform={`rotate(180 ${SIZE / 2} ${SIZE / 2})`}><Ruler isInches /></g>
        {GRAYS.map((c, i) => <rect key={c} x={8 + i * 14} y={16} width={14} height={14} fill={c} stroke="#000" strokeWidth={0.1} />)}
        {COLORS.map(([name, c], i) => <rect key={name} x={8 + i * 14} y={32} width={14} height={10} fill={c} />)}
        {["Strain and number", "Plant or zone", "Date"].map((t, i) => (
          <g key={t}>
            <text x={8} y={50 + i * 11} fontSize={3}>{t}</text>
            <line x1={8} x2={92} y1={58 + i * 11} y2={58 + i * 11} stroke="#000" strokeWidth={0.2} />
          </g>
        ))}
      </svg>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm print:hidden">
        <li>Print at 100% or &quot;actual size&quot;, on matte paper. Then hold a real ruler to it: 0 to 8 cm on the card has to be 8 cm. If not, the printer shrank it, so change its scale and print again.</li>
        <li>Hold the card right next to the bud, at the same distance from the phone, and take the photo straight on.</li>
        <li>The grays and colors help you compare your own photos: if the grays look tinted in one, so do the buds. A home printer&apos;s colors aren&apos;t exact.</li>
        <li>Write the name with a dry-erase marker over clear tape, and one card lasts.</li>
      </ul>
    </>
  );
}
