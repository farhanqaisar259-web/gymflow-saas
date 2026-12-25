import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import Celebration from "../../components/ui/Celebration.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import { checkMemberIn, downloadAttendanceReport, getAttendanceAnalytics,
  getAttendanceReport, getEligibility, listCheckIns, searchAttendanceMembers } from "./attendance.api.js";
import { quickCheckIn } from "../saas/saas.api.js";
import { analyticsFilters, defaultReportRange, eligibilityMessage, formatBusinessDate, formatCheckInTime,
  reportPresetRange, utcToday, validBusinessDate, validateReportRange } from "./attendance-format.js";

function AttendanceWorkspace({ organizationId, canCheckIn }) {
  const { notify } = useToast();
  const [memberSearch, setMemberSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchError, setSearchError] = useState("");
  const [matches, setMatches] = useState(null);
  const [selected, setSelected] = useState(null);
  const [selectionLoading, setSelectionLoading] = useState(false);
  const [selectionError, setSelectionError] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [quickCode, setQuickCode] = useState("");
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [dateInput, setDateInput] = useState(utcToday);
  const [dateError, setDateError] = useState("");
  const [filterInput, setFilterInput] = useState("");
  const [query, setQuery] = useState(() => ({ date: utcToday(), search: "",
    sort: "checked_in_at", order: "desc", page: "1", pageSize: "20" }));
  const [records, setRecords] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0 });
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [reportStartDate, setReportStartDate] = useState(defaultReportRange().startDate);
  const [reportEndDate, setReportEndDate] = useState(defaultReportRange().endDate);
  const [reportSearch, setReportSearch] = useState("");
  const [reportQuery, setReportQuery] = useState(() => ({
    start_date: defaultReportRange().startDate,
    end_date: defaultReportRange().endDate,
    search: "",
    sort: "checked_in_at",
    order: "desc",
    page: "1",
    pageSize: "20",
  }));
  const [analytics, setAnalytics] = useState({ summary: null, daily: [] });
  const [reportItems, setReportItems] = useState([]);
  const [reportMeta, setReportMeta] = useState({ page: 1, pageSize: 20, total: 0 });
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState("");
  const [reportErrorText, setReportErrorText] = useState("");
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState("");
  const selectionVersion = useRef(0);
  const listVersion = useRef(0);
  const reportVersion = useRef(0);

  const loadList = useCallback(async () => {
    const version = ++listVersion.current;
    setLoading(true);
    setListError("");
    try {
      const response = await listCheckIns(organizationId, query);
      if (version === listVersion.current) {
        setRecords(response.data);
        setMeta(response.meta);
      }
    } catch (error) {
      if (version === listVersion.current) setListError(error.message);
    } finally {
      if (version === listVersion.current) setLoading(false);
    }
  }, [organizationId, query]);

  const loadReport = useCallback(async () => {
    const version = ++reportVersion.current;
    setReportLoading(true);
    setReportError("");
    try {
      const analyticsQuery = analyticsFilters(reportQuery);
      const [response, analyticsResponse] = await Promise.all([
        getAttendanceReport(organizationId, reportQuery),
        getAttendanceAnalytics(organizationId, analyticsQuery),
      ]);
      if (version === reportVersion.current) {
        setAnalytics(analyticsResponse.data);
        setReportItems(response.data.items);
        setReportMeta(response.meta);
      }
    } catch (error) {
      if (version === reportVersion.current) setReportError(error.message);
    } finally {
      if (version === reportVersion.current) setReportLoading(false);
    }
  }, [organizationId, reportQuery]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    loadList();
  }, [loadList]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    loadReport();
  }, [loadReport]);

  useEffect(() => {
    if (!searchQuery) return;
    let active = true;
    searchAttendanceMembers(organizationId, { search: searchQuery, page: "1", pageSize: "20" })
      .then((response) => { if (active) setMatches(response); })
      .catch((error) => { if (active) setSearchError(error.message); });
    return () => { active = false; };
  }, [organizationId, searchQuery]);

  const submitMemberSearch = (event) => {
    event.preventDefault();
    const search = memberSearch.trim();
    if (!search || search.length > 100) {
      setSearchError("Enter a name or member number (up to 100 characters).");
      return;
    }
    setSearchError("");
    setMatches(null);
    setSearchQuery(search);
    if (search === searchQuery) {
      searchAttendanceMembers(organizationId, { search, page: "1", pageSize: "20" })
        .then(setMatches).catch((error) => setSearchError(error.message));
    }
  };

  const selectMember = async (memberId) => {
    const version = ++selectionVersion.current;
    setSelected(null);
    setSelectionError("");
    setSelectionLoading(true);
    try {
      const response = await getEligibility(organizationId, memberId);
      if (version === selectionVersion.current) setSelected(response.data);
    } catch (error) {
      if (version === selectionVersion.current) setSelectionError(error.message);
    } finally {
      if (version === selectionVersion.current) setSelectionLoading(false);
    }
  };

  const checkIn = async () => {
    if (!selected?.eligible || checkingIn) return;
    setCheckingIn(true);
    setSelectionError("");
    try {
      await checkMemberIn(organizationId, selected.member.id);
      setCelebrating(true);
      notify(`${selected.member.fullName} checked in.`);
      await selectMember(selected.member.id);
      const currentDate = utcToday();
      if (query.date !== currentDate) {
        setDateInput(currentDate);
        setQuery((current) => ({ ...current, date: currentDate, page: "1", search: "" }));
        setFilterInput("");
      } else {
        await loadList();
      }
    } catch (error) {
      await selectMember(selected.member.id);
      setSelectionError(error.message);
    } finally {
      setCheckingIn(false);
    }
  };

  const applyFilters = (event) => {
    event.preventDefault();
    if (!validBusinessDate(dateInput)) {
      setDateError("Enter a valid business date from 1900 onward.");
      return;
    }
    if (filterInput.trim().length > 100) {
      setDateError("Search must be 100 characters or fewer.");
      return;
    }
    setDateError("");
    setQuery((current) => ({ ...current, date: dateInput, search: filterInput.trim(), page: "1" }));
  };

  const onGenerateReport = (event) => {
    event.preventDefault();
    const error = validateReportRange(reportStartDate, reportEndDate);
    if (error) {
      setReportErrorText(error);
      return;
    }
    setReportErrorText("");
    setReportQuery((current) => ({
      ...current,
      start_date: reportStartDate,
      end_date: reportEndDate,
      search: reportSearch.trim(),
      page: "1",
    }));
  };

  const applyPreset = (preset) => {
    const range = reportPresetRange(preset);
    setReportStartDate(range.startDate);
    setReportEndDate(range.endDate);
    setReportErrorText("");
  };

  const exportReport = async () => {
    setExportLoading(true);
    setExportError("");
    try {
      const query = { start_date: reportQuery.start_date, end_date: reportQuery.end_date,
        search: reportQuery.search };
      const blob = await downloadAttendanceReport(organizationId, query);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `gymflow-attendance-${query.start_date}-to-${query.end_date}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setExportError(error.message);
    } finally {
      setExportLoading(false);
    }
  };

  const onQuickCheckIn = async (event) => {
    event.preventDefault();
    const code = quickCode.trim();
    if (!code) {
      setQuickError("Enter or scan a member code (e.g. MEM-0001 or 1).");
      return;
    }
    setQuickLoading(true);
    setQuickError("");
    try {
      const res = await quickCheckIn(organizationId, code);
      setQuickCode("");
      setCelebrating(true);
      notify(`Checked in ${res.data.member.fullName} (#${res.data.member.memberNumber})`);
      await loadList();
    } catch (error) {
      setQuickError(error.message);
    } finally {
      setQuickLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  const reportPages = Math.max(1, Math.ceil(reportMeta.total / reportMeta.pageSize));

  return <>
    {celebrating && <Celebration onComplete={() => setCelebrating(false)} />}
    <PageHeader eyebrow="Gym operations" title="Attendance"
      description="Find a member, confirm their membership, and record one check-in per UTC day." />
    {canCheckIn && <section className="panel attendance-checkin" aria-labelledby="checkin-heading">
      <div className="panel-heading"><div><span className="eyebrow">Reception</span><h2 id="checkin-heading">Check Member In</h2></div></div>
      <div className="attendance-checkin__body">
        <form className="attendance-search" onSubmit={onQuickCheckIn} style={{ marginBottom: "1rem", paddingBottom: "1rem", borderBottom: "1px solid var(--border)" }}>
          <FormField label="Quick Scan / Enter Member Card #" error={quickError}>
            <Input value={quickCode} maxLength={40} onChange={(event) => setQuickCode(event.target.value)}
              placeholder="Scan QR or type MEM-0001 / 1" />
          </FormField>
          <Button type="submit" disabled={quickLoading}>{quickLoading ? "Checking in..." : "Quick Check-In"}</Button>
        </form>
        <form className="attendance-search" onSubmit={submitMemberSearch}>
          <FormField label="Search by member name or number" error={searchError}>
            <Input value={memberSearch} maxLength={100} onChange={(event) => setMemberSearch(event.target.value)}
              placeholder="Name or member number" />
          </FormField>
          <Button type="submit" variant="secondary">Search</Button>
        </form>
        {searchQuery && !matches && !searchError && <p className="muted" role="status">Searching members...</p>}
        {matches && <div className="attendance-matches">
          <p className="muted">{matches.meta.total ? `${matches.meta.total} matching member${matches.meta.total === 1 ? "" : "s"}${matches.meta.total > 20 ? " (showing first 20)" : ""}` : "No matching members. Try another name or number."}</p>
          {matches.data.map((member) => <button key={member.id} className="attendance-match"
            type="button" onClick={() => selectMember(member.id)} aria-pressed={selected?.member.id === member.id}>
            <span><strong>{member.fullName}</strong><small>#{member.memberNumber}</small></span>
            <span>{member.status}</span>
          </button>)}
        </div>}
        {selectionLoading && <p role="status">Checking membership...</p>}
        {selectionError && <p className="alert alert--error" role="alert">{selectionError}</p>}
        {selected && <div className={`attendance-eligibility ${selected.eligible ? "attendance-eligibility--ready" : ""}`}
          role="status" aria-live="polite">
          <div><span className="eyebrow">Selected member</span><h3>{selected.member.fullName} <small>#{selected.member.memberNumber}</small></h3></div>
          <p><strong>{eligibilityMessage(selected)}</strong></p>
          {selected.subscription && <p>{selected.subscription.planName} · {formatBusinessDate(selected.subscription.startOn)} to {formatBusinessDate(selected.subscription.endOn)}</p>}
          {selected.checkedInToday && selected.lastCheckIn && <p>Checked in at {formatCheckInTime(selected.lastCheckIn.checkedInAt)}.</p>}
          {selected.eligible && <Button type="button" disabled={checkingIn} onClick={checkIn}>{checkingIn ? "Checking in..." : "Check Member In"}</Button>}
        </div>}
      </div>
    </section>}

    <section className="panel" aria-labelledby="attendance-report-heading">
      <div className="panel-heading"><div><span className="eyebrow">Reporting</span><h2 id="attendance-report-heading">Attendance report</h2></div></div>
      <form className="toolbar toolbar--wrap attendance-filters" onSubmit={onGenerateReport}>
        <FormField label="Start date" error={reportErrorText}><Input type="date" value={reportStartDate} onChange={(event) => setReportStartDate(event.target.value)} /></FormField>
        <FormField label="End date" error={reportErrorText}><Input type="date" value={reportEndDate} onChange={(event) => setReportEndDate(event.target.value)} /></FormField>
        <FormField label="Search member"><Input value={reportSearch} maxLength={100} placeholder="Member name or number" onChange={(event) => setReportSearch(event.target.value)} /></FormField>
        <Button type="submit" variant="secondary">Generate report</Button>
      </form>
      <div className="attendance-report__presets" aria-label="Date range presets">
        <span>Quick range</span>
        <Button type="button" variant="ghost" onClick={() => applyPreset("today")}>Today</Button>
        <Button type="button" variant="ghost" onClick={() => applyPreset("7-days")}>Last 7 days</Button>
        <Button type="button" variant="ghost" onClick={() => applyPreset("30-days")}>Last 30 days</Button>
        <Button type="button" variant="ghost" onClick={() => applyPreset("month")}>This month</Button>
      </div>

      {reportLoading ? <LoadingState label="Loading attendance report..." />
        : reportError ? <ErrorState message={reportError} onRetry={loadReport} />
          : <>
            <div className="attendance-report__content">
            <h3 className="attendance-report__subheading">Attendance summary</h3>
            <div className="attendance-report__metrics">
              <div><span>Total check-ins</span><strong>{analytics.summary?.totalCheckIns ?? 0}</strong></div>
              <div><span>Unique members</span><strong>{analytics.summary?.uniqueMembers ?? 0}</strong></div>
              <div><span>Average daily check-ins</span><strong>{analytics.summary?.averageDailyCheckIns ?? 0}</strong><small>Per calendar date, including zero-attendance days</small></div>
              <div><span>Peak attendance day</span><strong>{analytics.summary?.peakAttendanceDay ? analytics.summary.peakAttendanceDay.checkIns : 0}</strong><small>{analytics.summary?.peakAttendanceDay ? formatBusinessDate(analytics.summary.peakAttendanceDay.businessDate) : "No attendance"}</small></div>
              <div><span>Active members who attended</span><strong>{analytics.summary?.activeMembersAttended ?? 0}</strong></div>
              <div><span>Check-ins per attending member</span><strong>{analytics.summary?.averageCheckInsPerAttendingMember ?? 0}</strong></div>
            </div>

            <h3 className="attendance-report__subheading">Membership snapshot <small>As of today (UTC)</small></h3>
            <div className="attendance-report__metrics">
              <div><span>Active members</span><strong>{analytics.summary?.activeMembers ?? 0}</strong></div>
              <div><span>Active subscriptions</span><strong>{analytics.summary?.activeSubscriptions ?? 0}</strong></div>
              <div><span>Scheduled renewals</span><strong>{analytics.summary?.scheduledRenewals ?? 0}</strong></div>
              <div><span>Expiring in 7 days</span><strong>{analytics.summary?.expiringSoon ?? 0}</strong></div>
            </div>

            <div className="attendance-report__trend">
              <div className="attendance-report__section-heading">
                <h3>Daily attendance</h3>
                <span>Peak day ties go to the earliest UTC date.</span>
              </div>
              {analytics.daily.every((day) => day.checkIns === 0)
                ? <EmptyState title="No attendance in range" description="No check-ins were recorded for the selected dates." />
                : <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date (UTC)</th><th>Check-ins</th></tr></thead>
                    <tbody>{analytics.daily.map((day) => <tr key={day.businessDate}><td data-label="Date (UTC)">{formatBusinessDate(day.businessDate)}</td><td data-label="Check-ins">{day.checkIns}</td></tr>)}</tbody>
                  </table>
                </div>}
            </div>

            <div className="attendance-report__records">
              <div className="attendance-report__section-heading">
                <h3>Attendance records</h3>
                <Button type="button" variant="secondary" disabled={exportLoading} onClick={exportReport}>
                  {exportLoading ? "Preparing CSV..." : "Download CSV"}
                </Button>
              </div>
              {exportError && <p className="alert alert--error" role="alert">{exportError}</p>}
              {reportItems.length === 0 ? <EmptyState title="No attendance records found" description="Try a new date range or member search." />
                : <div className="table-scroll"><table>
                  <thead><tr><th>Date</th><th>Check-in time</th><th>Member number</th><th>Member name</th><th>Subscription</th></tr></thead>
                  <tbody>{reportItems.map((record) => <tr key={record.id}><td data-label="Date">{formatBusinessDate(record.businessDate)}</td><td data-label="Check-in time">{formatCheckInTime(record.checkedInAt)}</td><td data-label="Member number">#{record.memberNumber}</td><td data-label="Member name">{record.memberName}</td><td data-label="Subscription">{record.planName || "—"}</td></tr>)}</tbody>
                </table></div>}
            </div>

            {reportMeta.total > 0 && <footer className="pagination" style={{ marginTop: "1rem" }}>
              <span>{reportMeta.total} record{reportMeta.total === 1 ? "" : "s"}</span>
              <div>
                <Button variant="secondary" disabled={reportMeta.page <= 1} onClick={() => setReportQuery((current) => ({ ...current, page: String(reportMeta.page - 1) }))}>Previous</Button>
                <span>Page {reportMeta.page} of {reportPages}</span>
                <Button variant="secondary" disabled={reportMeta.page >= reportPages} onClick={() => setReportQuery((current) => ({ ...current, page: String(reportMeta.page + 1) }))}>Next</Button>
              </div>
            </footer>}
            </div>
          </>}
    </section>

    <section className="panel" aria-labelledby="attendance-list-heading">
      <div className="panel-heading"><div><span className="eyebrow">UTC business date</span><h2 id="attendance-list-heading">{query.date === utcToday() ? "Today's check-ins" : `Check-ins for ${formatBusinessDate(query.date)}`}</h2></div></div>
      <form className="toolbar toolbar--wrap attendance-filters" onSubmit={applyFilters}>
        <FormField label="Business date" error={dateError}><Input type="date" value={dateInput}
          onChange={(event) => setDateInput(event.target.value)} /></FormField>
        <FormField label="Filter by name or number"><Input value={filterInput} maxLength={100}
          placeholder="Optional search" onChange={(event) => setFilterInput(event.target.value)} /></FormField>
        <Button type="submit" variant="secondary">Apply filters</Button>
        <label className="attendance-sort">Sort
          <select className="control" value={`${query.sort}:${query.order}`}
            onChange={(event) => { const [sort, order] = event.target.value.split(":");
              setQuery((current) => ({ ...current, sort, order, page: "1" })); }}>
            <option value="checked_in_at:desc">Newest first</option>
            <option value="checked_in_at:asc">Oldest first</option>
            <option value="name:asc">Name A-Z</option>
            <option value="member_number:asc">Member number</option>
          </select>
        </label>
      </form>
      {loading ? <LoadingState label="Loading attendance..." /> : listError ? <ErrorState message={listError} onRetry={loadList} />
        : records.length === 0 ? <EmptyState title="No check-ins found" description="Try another date or search, or check in a member above." />
          : <div className="table-scroll"><table><thead><tr><th>Member</th><th>Member number</th><th>Plan at check-in</th><th>Check-in time (UTC)</th></tr></thead>
            <tbody>{records.map((record) => <tr key={record.id}>
              <td data-label="Member"><strong>{record.memberName}</strong></td>
              <td data-label="Member number">#{record.memberNumber}</td>
              <td data-label="Plan at check-in">{record.planName}</td>
              <td data-label="Check-in time">{formatCheckInTime(record.checkedInAt)}</td>
            </tr>)}</tbody></table></div>}
      {!loading && !listError && meta.total > 0 && <footer className="pagination">
        <span>{meta.total} check-in{meta.total === 1 ? "" : "s"}</span>
        <div><Button variant="secondary" disabled={meta.page <= 1} onClick={() => setQuery((current) => ({ ...current, page: String(meta.page - 1) }))}>Previous</Button>
          <span>Page {meta.page} of {totalPages}</span>
          <Button variant="secondary" disabled={meta.page >= totalPages} onClick={() => setQuery((current) => ({ ...current, page: String(meta.page + 1) }))}>Next</Button></div>
      </footer>}
    </section>
  </>;
}

export default function AttendancePage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  return <AttendanceWorkspace key={activeOrganizationId} organizationId={activeOrganizationId}
    canCheckIn={hasPermission("attendance.check_in")} />;
}
