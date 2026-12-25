const money = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;
export function admissionTotals(planFee, discount, additional, paid) {
  const gross = Number(planFee || 0);
  const discountAmount = Number(discount || 0);
  const additionalAmount = Number(additional || 0);
  const paidAmount = Number(paid || 0);
  const net = gross - discountAmount + additionalAmount;
  return { gross, discount: discountAmount, additional: additionalAmount, net,
    paid: paidAmount, outstanding: net - paidAmount };
}
export function validateAdmission(form, plan) {
  const fields = {};
  if (!form.memberId) fields.memberId = ["Select a customer."];
  if (!form.planId || !plan) fields.planId = ["Select a membership plan."];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startOn)) fields.startOn = ["Select a start date."];
  for (const field of ["discountAmount", "additionalAmount", "paidAmount"]) {
    if (!money.test(form[field])) fields[field] = ["Enter a non-negative amount with up to two decimals."];
  }
  const totals = admissionTotals(plan?.priceAmount, form.discountAmount,
    form.additionalAmount, form.paidAmount);
  if (totals.net <= 0) fields.discountAmount = ["Net charge must be greater than zero."];
  if (totals.paid > totals.net) fields.paidAmount = ["Payment cannot exceed the net charge."];
  if (totals.paid > 0 && !form.paymentLedgerId) fields.paymentLedgerId = ["Select a cash or bank ledger."];
  return fields;
}
