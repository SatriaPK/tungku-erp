import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Button, Icon, Input } from '../ui'

export interface ManagerTopbarToolsProps {
  search?: string
  onSearchChange?: (value: string) => void
  searchLabel?: string
}

// Figma "Upper Nav Bar": Buat Project (48px), field Cari 400x48, Settings & Notifications 32px, gap 24.
export function ManagerTopbarTools({ search, onSearchChange, searchLabel = 'Cari project, klien, operator' }: ManagerTopbarToolsProps) {
  const [searchOpen, setSearchOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!searchOpen) return
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setSearchOpen(false)
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSearchOpen(false) }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [searchOpen])

  const controlled = onSearchChange ? { value: search ?? '', onChange: (event: ChangeEvent<HTMLInputElement>) => onSearchChange(event.target.value) } : {}

  return (
    <div className="manager-topbar__tools">
      <Button aria-label="Buat Project" className="manager-create-button" onClick={() => { window.location.href = '/project/buat' }}>Buat Project</Button>
      <div className={`manager-search-wrap${searchOpen ? ' is-open' : ''}`} ref={containerRef}>
        <Input aria-label={searchLabel} className="manager-search" leadingIcon="search" placeholder="Cari project, klien, operator..." type="search" {...controlled} />
        <button aria-expanded={searchOpen} aria-label={searchOpen ? 'Tutup pencarian' : 'Buka pencarian'} className="manager-topbar__icon manager-search-toggle" onClick={() => setSearchOpen((open) => !open)} type="button">
          <Icon name="search" size={24} />
        </button>
      </div>
      <button aria-label="Pengaturan" className="manager-topbar__icon manager-topbar__settings" type="button"><Icon name="settings" size={32} /></button>
      <button aria-label="Notifikasi" className="manager-topbar__icon" type="button"><Icon name="bell" size={32} /></button>
    </div>
  )
}
