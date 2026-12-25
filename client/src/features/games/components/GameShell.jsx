import { Link } from "react-router-dom";
import Icon from "../../../components/ui/Icon.jsx";

function GameShell({ game, children }) {
  return (
    <div className={`game-shell game-shell--${game.key}`}>
      <Link className="game-shell__back" to="/games">
        <span aria-hidden="true">←</span> All games
      </Link>
      <header className="game-shell__header">
        <span className="game-shell__icon"><Icon name={game.icon} size={36} /></span>
        <div>
          <span className="eyebrow">GymFlow Games</span>
          <h1>{game.title}</h1>
          <p>{game.description}</p>
        </div>
        {game.status === "coming-soon" && <span className="game-shell__status">Coming soon</span>}
      </header>
      <div className="game-shell__content">{children}</div>
    </div>
  );
}

export default GameShell;

