import Icon from "../../components/ui/Icon.jsx";

function MetricCard({ icon, label, value, detail, tone = "primary" }) {
  return (
    <article className="metric-card">
      <div className={`metric-card__icon metric-card__icon--${tone}`}><Icon name={icon} /></div>
      <div>
        <p className="metric-card__label">{label}</p>
        <strong className="metric-card__value">{value}</strong>
        <p className="metric-card__detail">{detail}</p>
      </div>
    </article>
  );
}

export default MetricCard;
