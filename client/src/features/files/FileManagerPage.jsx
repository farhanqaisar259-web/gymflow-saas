import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import { useToast } from "../../components/ui/ToastContext.js";
import Button from "../../components/ui/Button.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ConfirmDialog from "../../components/ui/ConfirmDialog.jsx";
import { createFolder, downloadFile, listFiles, searchFiles, trashFile,
  trashFolder, updateFile, updateFolder, uploadFile } from "./files.api.js";

const base64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1]);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

export default function FileManagerPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState({ folders: [], files: [] });
  const [path, setPath] = useState([]);
  const [search, setSearch] = useState("");
  const [folderName, setFolderName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [trashing, setTrashing] = useState(null);
  const folderId = path.at(-1)?.id || "";
  const manage = hasPermission("files.manage");
  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    try {
      const response = search.trim()
        ? await searchFiles(activeOrganizationId, search.trim())
        : await listFiles(activeOrganizationId, folderId);
      setData(response.data); setError("");
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }, [activeOrganizationId, folderId, search]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  const act = async (work, message) => {
    try { await work(); notify(message, "success"); await load(); }
    catch (requestError) { notify(requestError.message, "error"); }
  };
  const upload = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    await act(() => base64(file).then((contentBase64) => uploadFile(activeOrganizationId,
      { folderId: folderId || null, originalName: file.name, contentBase64 })), "File uploaded.");
    event.target.value = "";
  };
  const download = async (file) => {
    try {
      const blob = await downloadFile(activeOrganizationId, file.id);
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = file.original_name; anchor.click(); URL.revokeObjectURL(url);
    } catch (requestError) { notify(requestError.message, "error"); }
  };
  const confirmTrash = async () => {
    setTrashing((current) => ({ ...current, busy: true, error: "" }));
    try {
      if (trashing.kind === "folder") await trashFolder(activeOrganizationId, trashing.item.id);
      else await trashFile(activeOrganizationId, trashing.item.id);
      notify(`${trashing.kind === "folder" ? "Folder" : "File"} moved to trash.`, "success");
      setTrashing(null);
      await load();
    } catch (requestError) {
      setTrashing((current) => ({ ...current, busy: false, error: requestError.message }));
    }
  };
  if (loading && !data.files.length && !data.folders.length && !search) {
    return <LoadingState fullPage label="Loading files..." />;
  }
  return <><PageHeader eyebrow="Documents" title="File manager" description="Search, organize, rename and safely download tenant-scoped documents." actions={manage && <label className="button">Upload file<input className="sr-only" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.csv" onChange={upload} /></label>} />
    <section className="panel stack">
      <div className="toolbar"><label>Search<input className="control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search all documents" /></label>{!search && <nav aria-label="Folder path"><Button variant="ghost" onClick={() => setPath([])}>Root</Button>{path.map((folder, index) => <Button key={folder.id} variant="ghost" onClick={() => setPath(path.slice(0, index + 1))}>/ {folder.name}</Button>)}</nav>}</div>
      {manage && !search && <form className="toolbar" onSubmit={(event) => { event.preventDefault(); act(() => createFolder(activeOrganizationId, { name: folderName, parentId: folderId || null }), "Folder created."); setFolderName(""); }}><label>New folder<input className="control" required maxLength="180" value={folderName} onChange={(event) => setFolderName(event.target.value)} /></label><Button>Create folder</Button></form>}
      {loading ? <LoadingState label="Loading files..." /> : error ? <ErrorState message={error} onRetry={load} /> : !data.files.length && !data.folders.length ? <EmptyState title="No documents found" description={search ? "Try a different search." : "Create a folder or upload a permitted document."} /> : <div className="table-scroll"><table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Created</th><th>Actions</th></tr></thead><tbody>
        {data.folders.map((folder) => <tr key={folder.id}><td data-label="Name"><strong>{folder.name}</strong></td><td data-label="Type">Folder</td><td data-label="Size">—</td><td data-label="Created">{new Date(folder.created_at).toLocaleDateString()}</td><td data-label="Actions"><Button variant="ghost" onClick={() => { setSearch(""); setPath([...path, { id: folder.id, name: folder.name }]); }}>Open</Button>{manage && <><Button variant="ghost" onClick={() => { const name = window.prompt("Folder name", folder.name); if (name) act(() => updateFolder(activeOrganizationId, folder.id, { name }), "Folder renamed."); }}>Rename</Button><Button variant="danger-ghost" onClick={() => setTrashing({ kind: "folder", item: folder, busy: false, error: "" })}>Trash</Button></>}</td></tr>)}
        {data.files.map((file) => <tr key={file.id}><td data-label="Name"><strong>{file.original_name}</strong></td><td data-label="Type">{file.mime_type}</td><td data-label="Size">{Math.ceil(file.size_bytes / 1024)} KB</td><td data-label="Created">{new Date(file.created_at).toLocaleDateString()}</td><td data-label="Actions"><Button variant="ghost" onClick={() => download(file)}>Download</Button>{manage && <><Button variant="ghost" onClick={() => { const originalName = window.prompt("File name", file.original_name); if (originalName) act(() => updateFile(activeOrganizationId, file.id, { originalName }), "File renamed."); }}>Rename</Button><Button variant="danger-ghost" onClick={() => setTrashing({ kind: "file", item: file, busy: false, error: "" })}>Trash</Button></>}</td></tr>)}
      </tbody></table></div>}
    </section>
    {trashing && <ConfirmDialog title={`Move ${trashing.kind} to trash?`}
      description={trashing.kind === "folder" ? `The folder “${trashing.item.name}” must be empty before it can be trashed.` : `“${trashing.item.original_name}” will no longer appear in active files.`}
      confirmLabel="Move to trash" tone="danger" busy={trashing.busy} error={trashing.error}
      onClose={() => setTrashing(null)} onConfirm={confirmTrash} />}
  </>;
}
