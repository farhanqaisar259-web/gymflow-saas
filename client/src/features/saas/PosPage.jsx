import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Select } from "../../components/ui/FormField.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import { getPosCatalog, posSell } from "./saas.api.js";

function PosPage() {
  const { activeOrganizationId } = useAuth();
  const { notify } = useToast();
  const [catalog, setCatalog] = useState({ items: [], locations: [], ledgers: [] });
  const [cart, setCart] = useState([]);
  const [locationId, setLocationId] = useState("");
  const [paymentLedgerId, setPaymentLedgerId] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    setError("");
    try {
      const res = await getPosCatalog(activeOrganizationId);
      const data = res.data || { items: [], locations: [], ledgers: [] };
      setCatalog(data);
      if (data.locations?.[0]) setLocationId(String(data.locations[0].id));
      if (data.ledgers?.[0]) setPaymentLedgerId(String(data.ledgers[0].id));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => { void load(); }, [load]);

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === item.id);
      if (existing) {
        return prev.map((c) => c.productId === item.id ? { ...c, quantity: c.quantity + 1 } : c);
      }
      return [...prev, { productId: item.id, name: item.name, itemType: item.itemType, price: Number(item.price), quantity: 1 }];
    });
  };

  const updateQty = (productId, qty) => {
    const q = Number(qty);
    if (q <= 0) setCart((prev) => prev.filter((c) => c.productId !== productId));
    else setCart((prev) => prev.map((c) => c.productId === productId ? { ...c, quantity: q } : c));
  };

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const checkout = async () => {
    if (!cart.length) return;
    setSubmitting(true);
    try {
      const res = await posSell(activeOrganizationId, {
        locationId: locationId || null,
        paymentLedgerId,
        lines: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
        idempotencyKey: crypto.randomUUID(),
      });
      setReceipt(res.data);
      setCart([]);
      notify(`Sale posted! Voucher ${res.data.voucherNumber}`);
      await load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Quick Retail &amp; Service POS</h1>
          <p>Sell protein, supplements, gear, or gym services (PT sessions, day passes, lockers) with instant receipt vouchers.</p>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "1rem", alignItems: "start" }}>
        <section className="card">
          <h2>Products &amp; Services</h2>
          {loading ? <p>Loading catalog…</p> : catalog.items.length === 0 ? (
            <p>No active products or services yet. Add items from the <strong>Products</strong> page first.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "0.75rem" }}>
              {catalog.items.map((item) => (
                <div key={item.id} className="card" style={{ border: "1px solid var(--border)", padding: "0.75rem" }}>
                  <span className="badge badge--neutral">{item.itemType === "service" ? "Service" : `Stock: ${item.stockQuantity}`}</span>
                  <h3 style={{ margin: "0.4rem 0 0.2rem", fontSize: "1rem" }}>{item.name}</h3>
                  <p style={{ margin: "0 0 0.5rem", fontWeight: 700 }}>{Number(item.price).toFixed(2)}</p>
                  <Button size="sm" className="button--block" onClick={() => addToCart(item)}>+ Add</Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card stack">
          <h2>Current Bill</h2>
          <FormField label="Location (for physical stock)">
            <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              {catalog.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Payment Account">
            <Select value={paymentLedgerId} onChange={(e) => setPaymentLedgerId(e.target.value)}>
              {catalog.ledgers.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.ledger_type})</option>)}
            </Select>
          </FormField>

          {cart.length === 0 ? <p>Cart is empty.</p> : (
            <div className="stack">
              {cart.map((c) => (
                <div key={c.productId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <span>{c.name}</span>
                  <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                    <Input type="number" style={{ width: "64px" }} value={c.quantity} onChange={(e) => updateQty(c.productId, e.target.value)} />
                    <strong>{(c.price * c.quantity).toFixed(2)}</strong>
                  </div>
                </div>
              ))}
              <hr />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1.1rem" }}>
                <strong>Total</strong>
                <strong>{total.toFixed(2)}</strong>
              </div>
              <Button disabled={submitting} onClick={checkout}>
                {submitting ? "Posting…" : "Complete Sale & Post Voucher"}
              </Button>
            </div>
          )}

          {receipt && (
            <div className="card" style={{ border: "1px dashed var(--border)", marginTop: "0.5rem" }}>
              <h3>Receipt {receipt.saleNumber}</h3>
              <p>Voucher: <strong>{receipt.voucherNumber}</strong> • Date: {receipt.saleDate}</p>
              <ul style={{ paddingLeft: "1.2rem" }}>
                {receipt.items.map((i, idx) => (
                  <li key={idx}>{i.name} x{i.quantity} = {i.lineTotal.toFixed(2)}</li>
                ))}
              </ul>
              <p><strong>Paid Total: {receipt.total.toFixed(2)}</strong></p>
              <Button size="sm" variant="secondary" onClick={() => window.print()}>Print Receipt</Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default PosPage;
