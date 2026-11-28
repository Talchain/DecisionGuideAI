/** A natural frequency picture of Core's served chance. The surrounding words describe it. */
export function ChanceDots({ chance, olumiLook = false }: { chance?: number | null; olumiLook?: boolean }) {
  if (typeof chance !== 'number' || !Number.isFinite(chance) || chance < 0 || chance > 1) return null

  const filled = Math.round(chance * 10)
  const border = olumiLook ? 'border-option' : 'border-[color:var(--option)]'
  const fill = olumiLook ? 'bg-option' : 'bg-[color:var(--option)]'
  return (
    <span className="inline-flex shrink-0 gap-[var(--space-1)]" aria-hidden="true" data-chance-dots="" data-form="CH-chance">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={`size-[var(--space-3)] rounded-full border ${border} ${i < filled ? fill : 'bg-transparent'}`}
          data-chance-dot={i < filled ? 'filled' : 'empty'} />
      ))}
    </span>
  )
}
