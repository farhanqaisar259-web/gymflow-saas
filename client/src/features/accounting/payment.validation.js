export function validatePayment(form, outstanding) {
  const fields = {};
  const text = String(form.amount ?? "");
  const amount = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(text) ? Number(text) : 0;
  if (amount <= 0) fields.amount = ["Payment must be greater than zero."];
  else if (amount > outstanding) fields.amount = ["Payment cannot exceed the outstanding amount."];
  if (!form.paymentLedgerId) fields.paymentLedgerId = ["Select a cash or bank ledger."];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.paymentDate)) fields.paymentDate = ["Select a payment date."];
  return fields;
}
