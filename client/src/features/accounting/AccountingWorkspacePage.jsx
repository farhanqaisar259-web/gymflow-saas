import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import FormField, { Input, Select, Textarea } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import {
  createAccount, deleteVoucherDraft, getTrialBalance, getVoucherDraft, listLedgers, listVoucherDrafts,
  postVoucherDraft, saveVoucherDraft,
} from "./accounting.api.js";

const today = () => new Date().toISOString().slice(0, 10);
const emptyLine = () => ({ ledgerId: "", debit: "", credit: "", description: "" });
const emptyVoucher = () => ({
  voucherType: "JV", transactionDate: today(), description: "", referenceNumber: "", notes: "",
  entries: [emptyLine(), emptyLine()],
});

export default function AccountingWorkspacePage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const canViewDrafts = hasPermission("vouchers.view");
  const canManageDrafts = hasPermission("accounting.vouchers.manage");
  const [accounts, setAccounts] = useState([]);
  const [trial, setTrial] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [openingDraftId, setOpeningDraftId] = useState("");
  const [account, setAccount] = useState({ code: "", name: "", ledgerType: "other", accountCategory: "asset", parentLedgerId: "", isPostable: true });
  const [voucher, setVoucher] = useState(emptyVoucher);
  const [draftId, setDraftId] = useState(null);
  const [saving, setSaving] = useState(false);
  const totals = useMemo(() => voucher.entries.reduce((result, line) => ({
    debit: result.debit + (Number(line.debit) || 0), credit: result.credit + (Number(line.credit) || 0),
  }), { debit: 0, credit: 0 }), [voucher.entries]);
  const balanced = Math.round(totals.debit * 100) === Math.round(totals.credit * 100) && totals.debit > 0;

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const requests = [
        listLedgers(activeOrganizationId),
        getTrialBalance(activeOrganizationId, { startDate: `${today().slice(0, 4)}-01-01`, endDate: today() }),
        canViewDrafts ? listVoucherDrafts(activeOrganizationId) : Promise.resolve({ data: [] }),
      ];
      const [accountResult, trialResult, draftResult] = await Promise.all(requests);
      setAccounts(accountResult.data);
      setTrial(trialResult.data);
      setDrafts(draftResult.data);
    } catch (caught) {
      setLoadError(caught.message || "Accounting data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, canViewDrafts]);

  useEffect(() => {
    if (!activeOrganizationId) return undefined;
    const timer = setTimeout(refresh, 0);
    return () => clearTimeout(timer);
  }, [activeOrganizationId, refresh]);

  const updateLine = (index, key, value) => setVoucher((current) => ({
    ...current, entries: current.entries.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line),
  }));
  const startNewDraft = () => { setDraftId(null); setVoucher(emptyVoucher()); };

  const openDraft = async (id) => {
    setOpeningDraftId(id);
    try {
      const result = await getVoucherDraft(activeOrganizationId, id);
      const draft = result.data;
      setDraftId(draft.id);
      setVoucher({
        voucherType: draft.voucher_type,
        transactionDate: String(draft.voucher_date).slice(0, 10),
        description: draft.description || "",
        referenceNumber: draft.reference_number || "",
        notes: draft.notes || "",
        entries: draft.entries.map((line) => ({
          ledgerId: line.ledger_id, debit: Number(line.debit_amount) ? String(line.debit_amount) : "",
          credit: Number(line.credit_amount) ? String(line.credit_amount) : "", description: line.description || "",
        })),
      });
      document.querySelector("[data-voucher-editor]")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (caught) {
      notify(caught.message, "error");
    } finally {
      setOpeningDraftId("");
    }
  };

  const save = async (post = false) => {
    if (post && !balanced) { notify("Debit and credit totals must match and be greater than zero before posting.", "error"); return; }
    setSaving(true);
    try {
      const result = await saveVoucherDraft(activeOrganizationId, voucher, draftId);
      setDraftId(result.data.id);
      notify("Draft saved.", "success");
      if (post) {
        await postVoucherDraft(activeOrganizationId, result.data.id, crypto.randomUUID());
        notify("Voucher posted.", "success");
        startNewDraft();
      }
      await refresh();
    } catch (caught) {
      notify(caught.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const submitAccount = async (event) => {
    event.preventDefault();
    try {
      await createAccount(activeOrganizationId, { ...account, parentLedgerId: account.parentLedgerId || null });
      notify("Account created.", "success");
      setAccount((current) => ({ ...current, code: "", name: "" }));
      await refresh();
    } catch (caught) {
      notify(caught.message, "error");
    }
  };

  if (loading) return <LoadingState fullPage label="Loading accounting workspace..." />;

  return <div className="stack">
    <header className="page-heading"><div><p className="eyebrow">Accounting engine</p><h1>Chart of accounts & vouchers</h1><p>Draft, reopen, validate and post tenant-scoped double-entry vouchers.</p></div></header>
    {loading ? <section className="panel"><LoadingState label="Loading accounting workspace..." /></section> : loadError ?
      <section className="panel"><ErrorState message={loadError} onRetry={refresh} /></section> : <>
      <section className="panel"><div className="panel__header"><h2>Chart of accounts</h2></div>
        {hasPermission("accounting.accounts.manage") && <form className="form-grid panel-form" onSubmit={submitAccount}>
          <FormField label="Code" required><Input value={account.code} onChange={(event) => setAccount({ ...account, code: event.target.value.toUpperCase() })} /></FormField>
          <FormField label="Name" required><Input value={account.name} onChange={(event) => setAccount({ ...account, name: event.target.value })} /></FormField>
          <FormField label="Category"><Select value={account.accountCategory} onChange={(event) => setAccount({ ...account, accountCategory: event.target.value })}>{["asset", "liability", "equity", "income", "expense"].map((value) => <option key={value}>{value}</option>)}</Select></FormField>
          <FormField label="Type"><Select value={account.ledgerType} onChange={(event) => setAccount({ ...account, ledgerType: event.target.value })}>{["other", "cash", "bank", "expense", "liability", "equity"].map((value) => <option key={value}>{value}</option>)}</Select></FormField>
          <FormField label="Parent"><Select value={account.parentLedgerId} onChange={(event) => setAccount({ ...account, parentLedgerId: event.target.value })}><option value="">None</option>{accounts.filter((item) => item.account_category === account.accountCategory && !item.control_account_id).map((item) => <option value={item.id} key={item.id}>{item.code} — {item.name}</option>)}</Select></FormField>
          <Button type="submit">Create account</Button>
        </form>}
        <div className="table-scroll"><table><thead><tr><th>Code</th><th>Account</th><th>Category</th><th>Kind</th><th>Status</th></tr></thead><tbody>{accounts.map((item) => <tr key={item.id}><td data-label="Code">{item.code}</td><td data-label="Account">{item.name}</td><td data-label="Category">{item.account_category}</td><td data-label="Kind">{item.control_account_id ? "Party subledger" : item.is_control_account ? "Control account" : item.is_postable ? "Posting account" : "Group"}</td><td data-label="Status">{item.status}</td></tr>)}</tbody></table></div>
      </section>

      {canViewDrafts && <section className="panel"><div className="panel__header"><h2>Voucher draft register</h2>{canManageDrafts && <Button variant="secondary" onClick={startNewDraft}>New draft</Button>}</div>
        {drafts.length === 0 ? <EmptyState title="No voucher drafts" description="Saved voucher drafts will appear here." /> : <div className="table-scroll"><table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Reference</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{drafts.map((draft) => <tr key={draft.id}><td data-label="Date">{String(draft.voucher_date).slice(0, 10)}</td><td data-label="Type">{draft.voucher_type}</td><td data-label="Description">{draft.description}</td><td data-label="Reference">{draft.reference_number || "—"}</td><td data-label="Status">{draft.posted_transaction_id ? "Posted" : "Draft"}</td><td data-label="Actions" style={{ display: "flex", gap: "0.35rem" }}>{canManageDrafts && !draft.posted_transaction_id && <><Button size="small" variant="ghost" disabled={openingDraftId === draft.id} onClick={() => openDraft(draft.id)}>{openingDraftId === draft.id ? "Opening..." : "Open"}</Button><Button size="small" variant="ghost" onClick={async () => { try { await deleteVoucherDraft(activeOrganizationId, draft.id); if (draftId === draft.id) startNewDraft(); notify("Voucher draft deleted."); await load(); } catch (err) { notify(err.message, "error"); } }}>Delete</Button></>}</td></tr>)}</tbody></table></div>}
      </section>}

      {canManageDrafts && <section className="panel" data-voucher-editor><div className="panel__header"><h2>{draftId ? "Edit voucher draft" : "New voucher draft"}</h2>{draftId && <Button variant="secondary" onClick={startNewDraft}>Close draft</Button>}</div>
        <div className="form-grid panel-form">
          <FormField label="Type"><Select value={voucher.voucherType} onChange={(event) => setVoucher({ ...voucher, voucherType: event.target.value })}>{["RV", "PV", "JV", "CV"].map((value) => <option key={value}>{value}</option>)}</Select></FormField>
          <FormField label="Date" required><Input type="date" value={voucher.transactionDate} onChange={(event) => setVoucher({ ...voucher, transactionDate: event.target.value })} /></FormField>
          <FormField label="Description" required><Input value={voucher.description} onChange={(event) => setVoucher({ ...voucher, description: event.target.value })} /></FormField>
          <FormField label="Reference"><Input value={voucher.referenceNumber} onChange={(event) => setVoucher({ ...voucher, referenceNumber: event.target.value })} /></FormField>
          <FormField label="Notes"><Textarea rows={2} value={voucher.notes} onChange={(event) => setVoucher({ ...voucher, notes: event.target.value })} /></FormField>
        </div>
        <div className="table-scroll"><table><thead><tr><th>Account</th><th>Debit</th><th>Credit</th><th>Description</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{voucher.entries.map((line, index) => <tr key={index}><td data-label="Account"><Select aria-label={`Account for line ${index + 1}`} value={line.ledgerId} onChange={(event) => updateLine(index, "ledgerId", event.target.value)}><option value="">Select</option>{accounts.filter((item) => item.status === "active" && item.is_postable && !item.is_control_account).map((item) => <option value={item.id} key={item.id}>{item.code} — {item.name}</option>)}</Select></td><td data-label="Debit"><Input aria-label={`Debit for line ${index + 1}`} inputMode="decimal" value={line.debit} onChange={(event) => updateLine(index, "debit", event.target.value)} /></td><td data-label="Credit"><Input aria-label={`Credit for line ${index + 1}`} inputMode="decimal" value={line.credit} onChange={(event) => updateLine(index, "credit", event.target.value)} /></td><td data-label="Description"><Input aria-label={`Description for line ${index + 1}`} value={line.description} onChange={(event) => updateLine(index, "description", event.target.value)} /></td><td data-label="Actions"><Button size="small" variant="danger-ghost" disabled={voucher.entries.length <= 2} onClick={() => setVoucher((current) => ({ ...current, entries: current.entries.filter((_, lineIndex) => lineIndex !== index) }))}>Remove</Button></td></tr>)}</tbody><tfoot><tr><th>Total</th><th>{totals.debit.toFixed(2)}</th><th>{totals.credit.toFixed(2)}</th><th colSpan="2">{balanced ? "Balanced" : "Unbalanced"}</th></tr></tfoot></table></div>
        <div className="modal__footer"><Button variant="secondary" onClick={() => setVoucher((current) => ({ ...current, entries: [...current.entries, emptyLine()] }))}>Add line</Button><Button variant="secondary" disabled={saving} onClick={() => save(false)}>{saving ? "Saving..." : "Save draft"}</Button>{hasPermission("accounting.vouchers.post") && <Button disabled={saving || !balanced} onClick={() => save(true)}>Post voucher</Button>}</div>
      </section>}

      <section className="panel"><div className="panel__header"><h2>Trial balance — year to date</h2></div>{trial && <><p className="panel-summary">Debits: {trial.totalDebits.toFixed(2)} · Credits: {trial.totalCredits.toFixed(2)} · {trial.balanced ? "Balanced" : "Out of balance"}</p><div className="table-scroll"><table><thead><tr><th>Code</th><th>Account</th><th>Debit activity</th><th>Credit activity</th><th>Normal balance</th></tr></thead><tbody>{trial.accounts.map((item) => <tr key={item.account_id}><td data-label="Code">{item.code}</td><td data-label="Account">{item.name}</td><td data-label="Debit activity">{item.debits.toFixed(2)}</td><td data-label="Credit activity">{item.credits.toFixed(2)}</td><td data-label="Normal balance">{item.balance.toFixed(2)} {item.normalSide}</td></tr>)}</tbody></table></div></>}</section>
    </>}
  </div>;
}
