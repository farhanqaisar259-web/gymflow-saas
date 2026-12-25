function DashboardSkeleton() {
  return (
    <div aria-label="Loading dashboard" className="dashboard-skeleton" role="status">
      <span className="sr-only">Loading dashboard...</span>
      <div className="skeleton skeleton--heading" />
      <div className="metric-grid">
        {[1, 2, 3, 4].map((item) => <div className="skeleton skeleton--metric" key={item} />)}
      </div>
      <div className="dashboard-grid">
        <div className="skeleton skeleton--panel" />
        <div className="skeleton skeleton--panel" />
      </div>
    </div>
  );
}

export default DashboardSkeleton;
