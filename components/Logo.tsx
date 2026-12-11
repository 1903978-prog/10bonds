// The owner's 10BONDS logo (07 Dec 2026): a green and sand "X" made of two chevrons, the word 10BONDS under it. Drawn as SVG so it stays sharp at any size.
export default function Logo({ className = "h-10 w-auto" }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 96" className={className} fill="none" role="img" aria-label="10BONDS">
      {/* sand chevron (right, pointing left) behind the green one */}
      <polygon points="104,6 124,6 90,38 124,70 104,70 70,38" fill="#E8D9A8" transform="translate(14 0)" />
      {/* green chevron (left, pointing right) */}
      <polygon className="logo-green" points="44,6 66,6 100,38 66,70 44,70 74,38" fill="#14502C" transform="translate(-2 0)" />
      <text className="logo-green" x="80" y="92" textAnchor="middle" fontFamily="Inter, system-ui, Arial, sans-serif" fontSize="15" fontWeight="500" letterSpacing="4.5" fill="#14502C">10BONDS</text>
    </svg>
  );
}
