import { Link } from "react-router-dom";
import Icon from "../../components/ui/Icon.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import LeaderboardSection from "./components/LeaderboardSection.jsx";
import { gameCatalog } from "./gameCatalog.js";
import "./games.css";
import "./board-games/boardGames.css";

function GamesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Games"
        title="GymFlow Games"
        description="Take a break. Challenge yourself."
      />

      <section className="games-intro panel">
        <div className="games-intro__icon"><Icon name="gamepad" size={30} /></div>
        <div>
          <span className="eyebrow">Challenge zone</span>
          <h2>Your next challenge starts here</h2>
          <p>Share a board with a friend, challenge the computer, or compete in arcade games on your organization leaderboard.</p>
        </div>
        <span className="games-intro__count">{gameCatalog.length} games</span>
      </section>

      <section aria-label="Available games" className="games-grid">
        {gameCatalog.map((game) => (
          <article className={`game-card game-card--${game.key}`} key={game.key}>
            <div className="game-card__visual">
              <span className="game-card__icon"><Icon name={game.icon} size={38} /></span>
              <span className={`game-card__status game-card__status--${game.status}`}>
                {game.local ? "Local play" : game.status === "available" ? "Available" : "Coming soon"}
              </span>
            </div>
            <div className="game-card__body">
              <h2>{game.title}</h2>
              <p>{game.description}</p>
            </div>
            <Link aria-label={`Play ${game.title}`} className="button button--primary game-card__action" to={game.route}>
              Play <Icon name="arrowRight" size={17} />
            </Link>
          </article>
        ))}
      </section>
      <LeaderboardSection />
    </>
  );
}

export default GamesPage;

