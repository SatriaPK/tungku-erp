import { useEffect, useState } from 'react'
import { ManagerSideNav, UpperNavBar } from '../../../components/layout'
import { getCurrentUser } from '../../../lib/auth-api'
import { managerPages, type ManagerPagePath } from './manager-pages'
import ManagerCouponsPage from '../coupons/ManagerCouponsPage'
import ManagerBookingPage from '../booking/ManagerBookingPage'
import ManagerInvoicesPage from '../invoices/ManagerInvoicesPage'
import ManagerInventoryPage from '../inventory/ManagerInventoryPage'
import ManagerCrmPage from '../crm/ManagerCrmPage'
import ManagerExpensesPage from '../expenses/ManagerExpensesPage'
import ManagerSettingsPage from '../settings/ManagerSettingsPage'
import ManagerReportsPage from '../reports/ManagerReportsPage'
import ManagerWorkspace, { type Section } from '../workspace/ManagerWorkspace'
import '../dashboard/ManagerDashboard.css'
import './manager-placeholder-page.css'

export default function ManagerPlaceholderPage({ path }: { path: ManagerPagePath }) {
  const [managerName, setManagerName] = useState('Manager')

  useEffect(() => {
    let mounted = true
    void getCurrentUser().then((user) => {
      if (mounted && user.role === 'manager') setManagerName(user.name)
    }).catch(() => undefined)
    return () => { mounted = false }
  }, [])

  const title = managerPages[path]
  const sections: Record<Exclude<ManagerPagePath, '/kupon'>, Section> = {
    '/booking': 'booking', '/project': 'project', '/inventaris': 'inventory',
    '/manajemen-paket': 'packages', '/crm': 'crm', '/invoice': 'invoice', '/laporan': 'reports',
    '/pengeluaran': 'expenses', '/operator': 'operator', '/pengaturan': 'settings',
  }

  return (
    <div className="manager-shell">
      <ManagerSideNav managerName={managerName} />
      <main className="manager-main manager-placeholder">
        <UpperNavBar path={path} title={title} />
        <div className="manager-placeholder__content">{path === '/kupon' ? <ManagerCouponsPage /> : path === '/booking' ? <ManagerBookingPage /> : path === '/invoice' ? <ManagerInvoicesPage /> : path === '/inventaris' ? <ManagerInventoryPage /> : path === '/crm' ? <ManagerCrmPage /> : path === '/pengeluaran' ? <ManagerExpensesPage /> : path === '/pengaturan' ? <ManagerSettingsPage /> : path === '/laporan' ? <ManagerReportsPage /> : <ManagerWorkspace section={sections[path]} />}</div>
      </main>
    </div>
  )
}
