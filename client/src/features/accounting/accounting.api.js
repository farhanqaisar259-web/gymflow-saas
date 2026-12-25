import { apiDownload, apiRequest } from "../../api/client.js";

export const listLedgerCustomers = (organizationId, query) =>
  apiRequest(`/accounting/customers?${new URLSearchParams(query)}`, { organizationId });
export const listPaymentLedgers = (organizationId) => apiRequest("/accounting/payment-ledgers", { organizationId });

export const listLedgers = (organizationId, type = "") =>
  apiRequest(`/accounting/ledgers?${new URLSearchParams({ type })}`, { organizationId });
export const getCustomerLedger = (organizationId, memberId, query = {}) =>
  apiRequest(`/accounting/members/${memberId}/ledger?${new URLSearchParams(query)}`, { organizationId });
export const receivePayment = (organizationId, memberId, data, key) =>
  apiRequest(`/accounting/members/${memberId}/payments`, { method: "POST", organizationId,
    body: data, headers: { "Idempotency-Key": key } });
export const downloadLedger = (organizationId, memberId, query = {}) =>
  apiDownload(`/accounting/members/${memberId}/ledger.csv?${new URLSearchParams(query)}`, { organizationId });
export const listVouchers = (organizationId, query = {}) =>
  apiRequest(`/accounting/vouchers?${new URLSearchParams(query)}`, { organizationId });
export const reverseTransaction = (organizationId, transactionId, data, key) =>
  apiRequest(`/accounting/transactions/${transactionId}/reverse`, { method: "POST", organizationId,
    body: data, headers: { "Idempotency-Key": key } });
export const getAccountingSummary = (organizationId, query) =>
  apiRequest(`/accounting/reports/summary?${new URLSearchParams(query)}`, { organizationId });
export const getDailyAccounting = (organizationId, query) =>
  apiRequest(`/accounting/reports/daily?${new URLSearchParams(query)}`, { organizationId });
export const getOutstanding = (organizationId) =>
  apiRequest("/accounting/reports/outstanding", { organizationId });
export const createAccount = (organizationId, data) =>
  apiRequest("/accounting/ledgers", { method: "POST", organizationId, body: data });
export const listVoucherDrafts = (organizationId) => apiRequest("/accounting/voucher-drafts", { organizationId });
export const getVoucherDraft = (organizationId, id) => apiRequest(`/accounting/voucher-drafts/${id}`, { organizationId });
export const saveVoucherDraft = (organizationId, data, id = null) =>
  apiRequest(`/accounting/voucher-drafts${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", organizationId, body: data });
export const postVoucherDraft = (organizationId, id, key) =>
  apiRequest(`/accounting/voucher-drafts/${id}/post`, { method: "POST", organizationId,
    headers: { "Idempotency-Key": key } });
export const deleteVoucherDraft = (organizationId, id) =>
  apiRequest(`/accounting/voucher-drafts/${id}`, { method: "DELETE", organizationId });
export const getTrialBalance = (organizationId, query) =>
  apiRequest(`/accounting/reports/trial-balance?${new URLSearchParams(query)}`, { organizationId });
