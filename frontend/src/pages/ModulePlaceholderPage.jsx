import EmptyState from '../components/ui/EmptyState.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'

function ModulePlaceholderPage({ title, description, icon }) {
  return (
    <>
      <PageHeader
        eyebrow="Workspace module"
        title={title}
        description={description}
      />
      <section className="workspace-panel">
        <EmptyState
          icon={icon}
          title="This module is a placeholder"
          description="Navigation and layout are ready. The module itself will be implemented in a later project phase."
        />
      </section>
    </>
  )
}

export default ModulePlaceholderPage
