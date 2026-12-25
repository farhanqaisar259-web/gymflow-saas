import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import { formatPrice } from "../membership-plans/plan-format.js";
import { formatDate } from "./subscription-dates.js";
import { listMemberSubscriptions } from "./subscriptions.api.js";

function SubscriptionCard({ title, subscription, canCancel, onCancel }) {
  return <div className="subscription-card">
    <div className="subscription-card__top"><strong>{title}</strong>
      <Badge tone={subscription.lifecycle === "active" ? "success" : "warning"}>
        {subscription.lifecycle}
      </Badge>
    </div>
    <p className="subscription-card__plan">{subscription.planName}</p>
    <p>{formatPrice(subscription.priceAmount, subscription.currencyCode)} · {subscription.durationDays} days</p>
    <p>{formatDate(subscription.startOn)} to {formatDate(subscription.endOn)}</p>
    {canCancel && <Button variant="danger-ghost" onClick={() => onCancel(subscription)}>Cancel membership</Button>}
  </div>;
}

function MemberSubscriptions({ member, organizationId, permissions, onAssign, onRenew, onCancel }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [meta, setMeta] = useState({ page: 1, pageSize: 5, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await listMemberSubscriptions(organizationId, member.id, page);
      setData(response.data);
      setMeta(response.meta);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [organizationId, member.id, page]);

  useEffect(() => {
    // Synchronize the member's commercial history with the server.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const canChange = member.status === "active";
  const canCancel = member.status !== "archived" && permissions.cancel;
  const canAssign = canChange && permissions.create && data && !data.current && !data.upcoming;
  const canRenew = canChange && permissions.renew && data?.renewableSource;
  const pages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  return <section className="subscription-panel">
    <div className="subscription-panel__heading">
      <div><h3>Membership subscriptions</h3><p>Current terms and preserved history for this member.</p></div>
      {canAssign && <Button variant="secondary" onClick={() => onAssign(member)}>Assign plan</Button>}
    </div>
    {loading ? <LoadingState label="Loading subscriptions..." />
      : error ? <ErrorState message={error} onRetry={load} />
        : <>
          {data.current ? <SubscriptionCard title="Current membership" subscription={data.current}
            canCancel={canCancel} onCancel={onCancel} />
            : <p className="subscription-empty">No active membership today.</p>}
          {data.upcoming && <SubscriptionCard title="Scheduled membership" subscription={data.upcoming}
            canCancel={canCancel} onCancel={onCancel} />}
          {canRenew && <div className="subscription-panel__renew">
            <span>{data.renewableSource.lifecycle === "expired"
              ? `Latest membership expired ${formatDate(data.renewableSource.endOn)}.`
              : `Current membership ends ${formatDate(data.renewableSource.endOn)}.`}</span>
            <Button onClick={() => onRenew(member, data.renewableSource)}>Renew membership</Button>
          </div>}
          {!data.current && !data.upcoming && !data.renewableSource && canAssign
            && <p className="subscription-help">Choose an active plan to begin this member's first subscription.</p>}
          {!data.current && !data.upcoming && canAssign
            && <Link className="text-link" to="/membership-plans">Review membership plans</Link>}
          <div className="subscription-history">
            <h3>Subscription history</h3>
            {data.history.length === 0 ? <p className="subscription-empty">No previous subscriptions.</p>
              : <div className="table-scroll"><table><thead><tr>
                <th>Plan</th><th>Period</th><th>Status</th><th>Price</th>
              </tr></thead><tbody>{data.history.map((item) => <tr key={item.id}>
                <td data-label="Plan">{item.planName}</td>
                <td data-label="Period">{formatDate(item.startOn)} – {formatDate(item.endOn)}</td>
                <td data-label="Status"><Badge tone={item.lifecycle === "cancelled" ? "warning" : "neutral"}>{item.lifecycle}</Badge></td>
                <td data-label="Price">{formatPrice(item.priceAmount, item.currencyCode)}</td>
              </tr>)}</tbody></table></div>}
            {meta.total > meta.pageSize && <div className="pagination subscription-history__pagination">
              <span>{meta.total} previous subscription{meta.total === 1 ? "" : "s"}</span>
              <div><Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span>Page {page} of {pages}</span>
                <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>
            </div>}
          </div>
        </>}
  </section>;
}

export default MemberSubscriptions;
