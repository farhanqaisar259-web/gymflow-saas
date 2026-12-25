export function formatPrice(amount, currencyCode) {
  if (amount == null || !currencyCode) return "Not available";
  return new Intl.NumberFormat(undefined, {
    style: "currency", currency: currencyCode, maximumFractionDigits: 2,
  }).format(Number(amount));
}
