function GameStats({ items, label = "Game statistics" }) {
  return (
    <dl aria-label={label} className="game-stats">
      {items.map((item) => (
        <div className="game-stats__item" key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default GameStats;

