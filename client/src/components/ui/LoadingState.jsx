import GymCurlLoader from "./GymCurlLoader.jsx";

function LoadingState({ label = "Loading...", fullPage = false }) {
  return (
    <div className={`state state--loading ${fullPage ? "state--full" : ""}`} role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="gf-loading-card">
        <GymCurlLoader size="lg" showCaption />
        <span className="gf-loading-card__label">{label}</span>
        <div className="gf-skeleton-grid">
          <span className="gf-shimmer gf-shimmer--title" />
          <span className="gf-shimmer gf-shimmer--line" />
          <span className="gf-shimmer gf-shimmer--line gf-shimmer--short" />
        </div>
      </div>
    </div>
  );
}

export default LoadingState;
