const SAAS_PLANS = Object.freeze({
  starter: Object.freeze({ id: "starter", name: "Starter", priceMonthly: 29, currency: "USD", maxMembers: 150,
    features: ["Desk Attendance", "Admissions & Vouchers", "Cleaner Checklist"] }),
  pro: Object.freeze({ id: "pro", name: "Pro", priceMonthly: 59, currency: "USD", maxMembers: 1000,
    features: ["Everything in Starter", "Retail POS & Vendors", "Trainer Plans & Member Portal", "Local AI Brain"] }),
  enterprise: Object.freeze({ id: "enterprise", name: "Enterprise", priceMonthly: 119, currency: "USD", maxMembers: null,
    features: ["Unlimited Members", "Unlimited Branches", "Priority Support", "Full Accounting & HR Payroll"] }),
});

module.exports = { SAAS_PLANS };
