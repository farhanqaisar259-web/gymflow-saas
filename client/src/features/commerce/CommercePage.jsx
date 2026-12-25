import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import PageHeader from "../../components/ui/PageHeader.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { inventory, records } from "./commerce.api.js";
export default function CommercePage() {
  const { activeOrganizationId } = useAuth(); const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]); const [sales, setSales] = useState([]);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => { if (!activeOrganizationId) return; setError("");
    try { const [itemResult, orderResult, saleResult] = await Promise.all([inventory(activeOrganizationId), records(activeOrganizationId, "orders"), records(activeOrganizationId, "sales")]);
      setItems(itemResult.data); setOrders(orderResult.data); setSales(saleResult.data);
    } catch (requestError) { setError(requestError.message); } finally { setLoading(false); }
  }, [activeOrganizationId]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  return <><PageHeader eyebrow="Commerce" title="Inventory, purchasing & retail" description="Live stock balances, purchasing lifecycle, transfers, returns and posted retail sales." />{loading ? <LoadingState label="Loading commerce workspace..." /> : error ? <ErrorState message={error} onRetry={load} /> : <><section className="panel"><h2>Inventory</h2>{!items.length ? <EmptyState title="No inventory items" description="Create products and receive or adjust stock to begin." /> : <div className="table-scroll"><table><thead><tr><th>SKU</th><th>Item</th><th>Unit</th><th>Stock</th><th>Reorder level</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{item.sku || "-"}</td><td><strong>{item.name}</strong></td><td>{item.unit}</td><td>{Number(item.stock_quantity).toFixed(3)}</td><td>{Number(item.reorder_level).toFixed(3)}</td></tr>)}</tbody></table></div>}</section><section className="panel"><h2>Purchase orders</h2><p className="muted">{orders.length} recorded order{orders.length === 1 ? "" : "s"}.</p></section><section className="panel"><h2>Retail sales</h2><p className="muted">{sales.length} recorded sale{sales.length === 1 ? "" : "s"}.</p></section></>}</>;
}
