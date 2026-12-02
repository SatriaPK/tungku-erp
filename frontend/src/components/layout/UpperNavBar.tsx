import type { ReactNode } from 'react'
import { ManagerTopbarTools } from './ManagerTopbarTools'
import { getManagerNavigationLabels, type ManagerNavigationPath } from './manager-navigation'

export interface UpperNavBarProps {
  path?: ManagerNavigationPath
  title?: string
  /** Breadcrumb lengkap; default "<bagian> / <judul>". */
  breadcrumb?: string
  tools?: ReactNode
}

export function UpperNavBar({ path, title, breadcrumb, tools }: UpperNavBarProps) {
  const currentPath = typeof window === 'undefined' ? '/dashboard' : window.location.pathname
  const labels = getManagerNavigationLabels(path ?? (currentPath as ManagerNavigationPath))
  const pageTitle = title ?? labels.page

  return (
    <header className="manager-topbar">
      <div className="manager-topbar__heading">
        <span className="manager-breadcrumb">{breadcrumb ?? `${labels.section} / ${pageTitle}`}</span>
        <h1>{pageTitle}</h1>
      </div>
      {tools ?? <ManagerTopbarTools />}
    </header>
  )
}
