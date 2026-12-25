import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { listPlans } from "../membership-plans/plans.api.js";
import { formatPrice } from "../membership-plans/plan-format.js";
import { endOn, formatDate, renewalStartOn, today } from "./subscription-dates.js";
import { validateAssignmentStart } from "./subscriptionForm.validation.js";
import { assignSubscription, renewSubscription } from "./subscriptions.api.js";

function SubscriptionActionModal({ mode, member, source, organizationId, onComplete, onClose }) {
  const [plans, setPlans] = useState([]);
  const [planId, setPlanId] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [startOn, setStartOn] = useState(today());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const requestVersion = useRef(0);

  const loadPlans = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const response = await listPlans(organizationId, {
        page: "1", pageSize: "100", status: "active", search,
        sort: "name", order: "asc",
      });
      if (version !== requestVersion.current) return;
      setPlans(response.data);
      setPlanId((current) => response.data.some((plan) => plan.id === current)
        ? current : response.data.find((plan) => plan.id === source?.planId)?.id
          || response.data[0]?.id || "");
    } catch (requestError) {
      if (version === requestVersion.current) setError(requestError.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [organizationId, search, source?.planId]);

  useEffect(() => {
    // Keep selectable plans synchronized with the server-side search.
    // oxlint-disable-next-line react/set-state-in-effect
    loadPlans();
  }, [loadPlans]);

  const plan = plans.find((item) => item.id === planId);
  const effectiveStartOn = mode === "renew" && source
    ? renewalStartOn(source.endOn) : startOn;
  const effectiveEndOn = plan && effectiveStartOn
    ? endOn(effectiveStartOn, plan.durationDays) : null;
  const title = mode === "renew" ? `Renew ${member.fullName}` : `Assign a plan to ${member.fullName}`;

  const submit = async (event) => {
    event.preventDefault();
    if (saving || loading) return;
    setError("");
    if (!plan) {
      setError("Select an active membership plan.");
      return;
    }
    if (mode === "assign") {
      const issue = validateAssignmentStart(startOn, member.joinedOn, plan.durationDays);
      if (issue) {
        setFieldError(issue);
        return;
      }
    }
    setFieldError("");
    if (!review) {
      setReview(true);
      return;
    }
    setSaving(true);
    try {
      const response = mode === "renew"
        ? await renewSubscription(organizationId, member.id, source.id, plan.id)
        : await assignSubscription(organizationId, member.id, plan.id, startOn);
      onComplete(response.data);
    } catch (requestError) {
      setError(requestError.message);
      setFieldError(requestError.fields?.startOn?.[0] || "");
      setReview(false);
    } finally {
      setSaving(false);
    }
  };

  return <Modal title={title}
    description={mode === "renew"
      ? "Renewal creates a new record and keeps the previous subscription in history."
      : "Choose an active plan and review its dates before assigning it."}
    onClose={saving ? () => {} : onClose} size="wide">
    <form className="modal__body" onSubmit={submit} noValidate>
      {error && <Alert>{error}</Alert>}
      {loading ? <LoadingState label="Loading active plans..." /> : <>
        {!review && <>
          <div className="subscription-plan-search">
            <Input aria-label="Search active plans" placeholder="Find an active plan..."
              value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
            <Button type="button" variant="secondary" onClick={() => setSearch(searchInput)}>Find</Button>
          </div>
          {plans.length ? <FormField label="Membership plan">
            <select className="control" value={planId} onChange={(event) => { setPlanId(event.target.value); setReview(false); }}>
              {plans.map((item) => <option key={item.id} value={item.id}>
                {item.name} · {formatPrice(item.priceAmount, item.currencyCode)} · {item.durationDays} days
              </option>)}
            </select>
          </FormField> : <p className="subscription-empty">No active plans match this search. <Link to="/membership-plans">Manage plans</Link></p>}
          {mode === "assign" && <FormField label="Start date" error={fieldError}>
            <Input type="date" value={startOn} min={member.joinedOn}
              onChange={(event) => { setStartOn(event.target.value); setFieldError(""); }} />
          </FormField>}
        </>}
        {plan && effectiveEndOn && <div className="subscription-preview">
          <h3>{review ? "Review membership" : "Expected membership"}</h3>
          <dl className="detail-grid">
            <div className="detail-item"><dt>Member</dt><dd>{member.fullName}</dd></div>
            <div className="detail-item"><dt>Plan</dt><dd>{plan.name}</dd></div>
            <div className="detail-item"><dt>Price</dt><dd>{formatPrice(plan.priceAmount, plan.currencyCode)}</dd></div>
            <div className="detail-item"><dt>Duration</dt><dd>{plan.durationDays} days</dd></div>
            <div className="detail-item"><dt>Starts</dt><dd>{formatDate(effectiveStartOn)}</dd></div>
            <div className="detail-item"><dt>Ends (inclusive)</dt><dd>{formatDate(effectiveEndOn)}</dd></div>
          </dl>
          {mode === "renew" && <p>The previous subscription remains in this member's history.</p>}
        </div>}
        <div className="form-actions">
          <Button variant="secondary" type="button" disabled={saving}
            onClick={review ? () => setReview(false) : onClose}>{review ? "Back" : "Cancel"}</Button>
          <Button type="submit" disabled={saving || !plan}>
            {saving ? "Saving..." : review
              ? mode === "renew" ? "Confirm renewal" : "Confirm assignment"
              : mode === "renew" ? "Review renewal" : "Review assignment"}
          </Button>
        </div>
      </>}
    </form>
  </Modal>;
}

export default SubscriptionActionModal;
