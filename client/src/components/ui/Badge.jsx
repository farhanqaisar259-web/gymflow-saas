function Badge({ tone, variant, children }) {
  const resolvedTone = tone || variant || "neutral";
  return <span className={`badge badge--${resolvedTone}`}>{children}</span>;
}

export default Badge;
