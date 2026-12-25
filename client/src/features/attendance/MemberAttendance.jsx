import { useCallback, useEffect, useState } from "react";
import Button from "../../components/ui/Button.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import { getEligibility, listMemberAttendance } from "./attendance.api.js";
import { formatBusinessDate, formatCheckInTime } from "./attendance-format.js";

function MemberAttendance({ organizationId, memberId }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [history, eligibility] = await Promise.all([
        listMemberAttendance(organizationId, memberId, page),
        getEligibility(organizationId, memberId),
      ]);
      setData({ ...history, eligibility: eligibility.data });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [organizationId, memberId, page]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const pages = Math.max(1, Math.ceil((data?.meta.total || 0) / (data?.meta.pageSize || 5)));
  return <section className="subscription-panel" aria-labelledby="member-attendance-heading">
    <div className="subscription-panel__heading"><div><h3 id="member-attendance-heading">Attendance history</h3>
      <p>Check-ins are recorded once per UTC business day and preserved after membership changes.</p></div></div>
    {loading ? <LoadingState label="Loading attendance history..." /> : error ? <ErrorState message={error} onRetry={load} /> : <>
      <p className="subscription-help">Today: {data.eligibility.checkedInToday
        ? `Checked in at ${formatCheckInTime(data.eligibility.lastCheckIn.checkedInAt)}`
        : "Not checked in"}</p>
      {data.data.items.length === 0 ? <p className="subscription-empty">No attendance recorded yet.</p>
        : <div className="table-scroll"><table><thead><tr><th>Date (UTC)</th><th>Time (UTC)</th><th>Plan at check-in</th></tr></thead>
          <tbody>{data.data.items.map((record) => <tr key={record.id}>
            <td data-label="Date">{formatBusinessDate(record.businessDate)}</td>
            <td data-label="Time">{formatCheckInTime(record.checkedInAt)}</td>
            <td data-label="Plan">{record.planName}</td>
          </tr>)}</tbody></table></div>}
      {data.meta.total > data.meta.pageSize && <div className="pagination subscription-history__pagination">
        <span>{data.meta.total} check-in{data.meta.total === 1 ? "" : "s"}</span>
        <div><Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>Page {page} of {pages}</span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>
      </div>}
    </>}
  </section>;
}

export default MemberAttendance;
