function MetricCard({ label, value, description, icon }) {
  return (
    <article className="metric-card h-100">
      <div className="metric-card__icon" aria-hidden="true">
        <i className={`bi ${icon}`} />
      </div>
      <p className="metric-card__label">{label}</p>
      <strong className="metric-card__value">{value}</strong>
      <p className="metric-card__description">{description}</p>
    </article>
  )
}

export default MetricCard
