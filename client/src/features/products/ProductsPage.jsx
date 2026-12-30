import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Button from "../../components/ui/Button.jsx";
import ConfirmDialog from "../../components/ui/ConfirmDialog.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { Input } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import ProductForm from "./ProductForm.jsx";
import { deleteProduct, listProducts, saveProduct } from "./products.api.js";

function ProductsPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 10, total: 0 });
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState({ page: "1", pageSize: "10", search: "", sort: "id", order: "asc" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(undefined);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    setError("");
    try {
      const response = await listProducts(activeOrganizationId, query);
      setProducts(response.data);
      setMeta(response.meta);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, query]);

  useEffect(() => {
    // Product data is synchronized with the remote API by this effect.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const submitSearch = (event) => {
    event.preventDefault();
    setQuery((current) => ({ ...current, page: "1", search: searchInput }));
  };

  const save = async (values) => {
    await saveProduct(activeOrganizationId, values, editing?.id);
    notify(editing?.id ? "Product updated." : "Product created.");
    setEditing(undefined);
    await load();
  };

  const remove = (product) => setDeleting({ product, busy: false, error: "" });

  const confirmDelete = async () => {
    const action = deleting;
    setDeleting((current) => ({ ...current, busy: true, error: "" }));
    try {
      await deleteProduct(activeOrganizationId, action.product.id);
      notify("Product deleted.");
      setDeleting(null);
      await load();
    } catch (requestError) {
      setDeleting((current) => ({ ...current, busy: false, error: requestError.message }));
    }
  };

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  if (loading && products.length === 0 && !query.search) {
    return <LoadingState fullPage label="Loading products..." />;
  }

  return (
    <>
      <PageHeader eyebrow="Catalog" title="Products" description="Manage the existing product records through the secured API." actions={hasPermission("products.create") && <Button onClick={() => setEditing(null)}>Add product</Button>} />
      <section className="panel">
        <div className="toolbar">
          <form className="search" onSubmit={submitSearch}><Input aria-label="Search products" placeholder="Search products…" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button variant="secondary" type="submit">Search</Button></form>
          <select className="control sort-select" aria-label="Sort products" value={`${query.sort}:${query.order}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setQuery((current) => ({ ...current, page: "1", sort, order })); }}>
            <option value="id:asc">Oldest first</option><option value="created_at:desc">Newest first</option><option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option><option value="price:asc">Price low–high</option><option value="price:desc">Price high–low</option>
          </select>
        </div>
        {loading ? <LoadingState label="Loading products…" /> : error ? <ErrorState message={error} onRetry={load} /> : products.length === 0 ? <EmptyState title="No products found" description={query.search ? "Try a different search." : "No product records are available."} action={!query.search && hasPermission("products.create") && <Button onClick={() => setEditing(null)}>Add product</Button>} /> : <div className="table-scroll"><table><thead><tr><th>Product</th><th>Description</th><th>Price</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{products.map((product) => <tr key={product.id}><td data-label="Product"><strong>{product.name}</strong></td><td data-label="Description" className="muted">{product.description || "No description"}</td><td data-label="Price" className="money">${Number(product.price).toFixed(2)}</td><td data-label="Created">{product.created_at ? new Date(product.created_at).toLocaleDateString() : "—"}</td><td data-label="Actions"><div className="row-actions">{hasPermission("products.update") && <Button variant="ghost" onClick={() => setEditing(product)}>Edit</Button>}{hasPermission("products.delete") && <Button variant="danger-ghost" onClick={() => remove(product)}>Delete</Button>}</div></td></tr>)}</tbody></table></div>}
        {!loading && !error && meta.total > 0 && <footer className="pagination"><span>{meta.total} product{meta.total === 1 ? "" : "s"}</span><div><Button variant="secondary" disabled={meta.page <= 1} onClick={() => setQuery((current) => ({ ...current, page: String(meta.page - 1) }))}>Previous</Button><span>Page {meta.page} of {totalPages}</span><Button variant="secondary" disabled={meta.page >= totalPages} onClick={() => setQuery((current) => ({ ...current, page: String(meta.page + 1) }))}>Next</Button></div></footer>}
      </section>
      {editing !== undefined && <ProductForm product={editing} onSave={save} onClose={() => setEditing(undefined)} />}
      {deleting && <ConfirmDialog title={`Delete ${deleting.product.name}?`}
        description="This product record will be permanently removed."
        confirmLabel="Delete product" tone="danger" busy={deleting.busy} error={deleting.error}
        onConfirm={confirmDelete} onClose={() => setDeleting(null)} />}
    </>
  );
}

export default ProductsPage;
