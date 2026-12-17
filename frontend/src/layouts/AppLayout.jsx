import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { getNavigationTitle } from '../config/navigation.js'
import Sidebar from '../components/Sidebar.jsx'
import TopNavigation from '../components/TopNavigation.jsx'

function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { pathname } = useLocation()
  const pageTitle = getNavigationTitle(pathname)

  function closeSidebar() {
    setSidebarOpen(false)
  }

  return (
    <div className="app-layout">
      <Sidebar isOpen={sidebarOpen} onNavigate={closeSidebar} />
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={closeSidebar}
        />
      )}
      <div className="app-content">
        <TopNavigation
          title={pageTitle}
          onMenuClick={() => setSidebarOpen((open) => !open)}
          sidebarOpen={sidebarOpen}
        />
        <main className="workspace-main container-fluid">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default AppLayout
