import { useRef, useState } from 'react'
import { Search } from 'lucide-react'

/** Recherche repliée en bouton ; au clic, le champ s'ouvre en douceur. */
export function ExpandSearch({ value, onChange, placeholder = 'Poste, entreprise…', label = 'Rechercher une candidature' }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  const [open, setOpen] = useState(!!value)
  const ref = useRef<HTMLInputElement>(null)
  const show = open || !!value
  return (
    <div className={`xsearch${show ? ' open' : ''}`}>
      <button
        className="icon-btn xsearch-btn"
        onClick={() => {
          setOpen(true)
          requestAnimationFrame(() => ref.current?.focus())
        }}
        title={label}
        aria-label={label}
        tabIndex={show ? -1 : 0}
      >
        <Search size={17} />
      </button>
      <input
        ref={ref}
        className="input xsearch-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => !value && setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            onChange('')
            setOpen(false)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        tabIndex={show ? 0 : -1}
      />
    </div>
  )
}
