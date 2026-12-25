function EmptyState({ title, description, action }) {
  return <div className="state"><div className="state__icon">□</div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export default EmptyState;
