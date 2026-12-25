import { useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Select, Textarea } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";

const emptyProduct = { name: "", description: "", price: "", itemType: "product" };

function ProductForm({ product, onSave, onClose }) {
  const [form, setForm] = useState(() => product
    ? { name: product.name, description: product.description || "", price: product.price, itemType: product.itemType || "product" }
    : emptyProduct);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setFields({});
    try {
      await onSave({ ...form, price: Number(form.price) });
    } catch (requestError) {
      setError(requestError.message);
      setFields(requestError.fields || {});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={product ? "Edit product" : "Add product"} description={product ? "Update product information." : "Create a product record."} onClose={saving ? () => {} : onClose}>
      <form className="modal__body" onSubmit={submit} noValidate>
        {error && <Alert>{error}</Alert>}
        <FormField label="Item type" error={fields.itemType?.[0]}>
          <Select value={form.itemType} onChange={(event) => setForm({ ...form, itemType: event.target.value })}>
            <option value="product">Physical Product (Protein, Gear — Stock Tracked)</option>
            <option value="service">Gym Service (PT Session, Locker, Day Pass)</option>
          </Select>
        </FormField>
        <FormField label="Product name" error={fields.name?.[0]}>
          <Input value={form.name} maxLength="255" onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </FormField>
        <FormField label="Description" error={fields.description?.[0]}>
          <Textarea rows="4" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
        </FormField>
        <FormField label="Price" error={fields.price?.[0]}>
          <Input type="number" min="0" max="99999999.99" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} />
        </FormField>
        <div className="form-actions"><Button variant="secondary" type="button" disabled={saving} onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save product"}</Button></div>
      </form>
    </Modal>
  );
}

export default ProductForm;
