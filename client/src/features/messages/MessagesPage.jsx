import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { createThread, getThread, listMessagePeople, listThreads, markThreadRead, sendMessage } from "./messages.api.js";

const initials = name => name.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
const time = value => value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

export default function MessagesPage() {
  const { activeOrganizationId, user } = useAuth();
  // Remount all conversation state on organization changes, including in-flight polling.
  return <MessageWorkspace key={activeOrganizationId} organizationId={activeOrganizationId} user={user} />;
}

function MessageWorkspace({ organizationId, user }) {
  const [threads, setThreads] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [people, setPeople] = useState([]);
  const [search, setSearch] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [compose, setCompose] = useState(false);
  const [subject, setSubject] = useState("");
  const [recipients, setRecipients] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [syncState, setSyncState] = useState("Connecting…");
  const [refreshKey, setRefreshKey] = useState(0);
  const messageList = useRef(null);
  const nearBottom = useRef(true);

  useEffect(() => {
    let stopped = false, timer;
    async function sync() {
      if (!organizationId || stopped) return;
      try {
        if (document.visibilityState !== "hidden") {
          const [inbox, detail] = await Promise.all([
            listThreads(organizationId),
            selectedId ? getThread(organizationId, selectedId) : Promise.resolve(null),
          ]);
          if (stopped) return;
          setThreads(inbox.data);
          if (detail) {
            setSelected(detail.data);
            // Mark only after loading the selected conversation in the visible page.
            await markThreadRead(organizationId, selectedId);
            if (stopped) return;
            setThreads(items => items.map(item => item.id === selectedId ? { ...item, unreadCount: 0 } : item));
          }
          setSyncState("Auto-updating · every 3 seconds");
        }
      } catch (e) {
        if (!stopped) {
          setSyncState("Connection interrupted · retrying");
          setError(e.message);
          if (e.status === 403 || e.status === 404) setSelected(null);
        }
      } finally {
        if (!stopped) timer = setTimeout(sync, 3000);
      }
    }
    sync();
    return () => { stopped = true; clearTimeout(timer); };
  }, [organizationId, selectedId, refreshKey]);

  useEffect(() => {
    let stopped = false;
    if (!compose) return;
    const timer = setTimeout(async () => {
      try {
        const result = await listMessagePeople(organizationId, contactSearch);
        if (!stopped) setPeople(result.data);
      } catch (e) { if (!stopped) setError(e.message); }
    }, 250);
    return () => { stopped = true; clearTimeout(timer); };
  }, [compose, contactSearch, organizationId]);

  const lastMessageId = selected?.messages.at(-1)?.id;
  useEffect(() => {
    if (nearBottom.current && messageList.current) messageList.current.scrollTop = messageList.current.scrollHeight;
  }, [lastMessageId]);

  function open(id) {
    setCompose(false); setSelected(null); setSelectedId(id); setDraft(""); setError("");
    nearBottom.current = true;
    setRefreshKey(value => value + 1);
  }
  function start() {
    setCompose(true); setSelectedId(null); setSelected(null); setDraft(""); setSubject("");
    setRecipients([]); setContactSearch(""); setPeople([]); setError("");
  }
  async function submit(event) {
    event.preventDefault();
    if (sending || !draft.trim()) return;
    setSending(true); setError("");
    try {
      if (compose) {
        const result = await createThread(organizationId, { subject, participantUserIds: recipients, message: draft });
        open(result.data.id);
      } else if (selectedId) {
        await sendMessage(organizationId, selectedId, draft);
        setDraft(""); nearBottom.current = true;
        setRefreshKey(value => value + 1);
      }
    } catch (e) { setError(e.message); }
    finally { setSending(false); }
  }
  const visibleThreads = threads.filter(item => (item.subject + " " + item.participantNames).toLowerCase().includes(search.toLowerCase()));
  return <div className="stack">
    <div className="message-page-heading"><div><h1>Messages</h1><p className="muted">Your GymFlow team, in one place.</p></div><span role="status">{syncState}</span></div>
    {error && <ErrorState message={error} onRetry={() => { setError(""); setRefreshKey(value => value + 1); }} />}
    <div className={`message-workspace ${selectedId || compose ? "message-workspace--open" : ""}`}>
      <aside className="panel message-threads">
        <header className="message-toolbar"><h2>Chats</h2><Button onClick={start} disabled={sending}>New chat</Button></header>
        <input className="control" aria-label="Search conversations" placeholder="Search conversations" value={search} onChange={event => setSearch(event.target.value)} />
        <div className="message-thread-list">{visibleThreads.map(item => <button key={item.id} type="button" disabled={sending} className={`message-thread ${selectedId === item.id ? "message-thread--active" : ""}`} onClick={() => open(item.id)}>
          <span className="message-avatar" aria-hidden="true">{initials(item.subject)}</span>
          <span className="message-thread-copy"><strong>{item.subject}</strong><span>{item.participantNames}</span><small>{item.lastMessage || "No messages yet"}</small></span>
          <span className="message-thread-meta"><small>{time(item.lastMessageAt)}</small>{Number(item.unreadCount) > 0 && <b aria-label={`${item.unreadCount} unread messages`}>{item.unreadCount}</b>}</span>
        </button>)}</div>
        {!visibleThreads.length && <EmptyState title="No conversations" description="Choose New chat to find staff in your organization." />}
      </aside>
      <section className="panel message-conversation">
        {(selectedId || compose) && <button className="message-back" type="button" disabled={sending} onClick={() => { setSelectedId(null); setSelected(null); setCompose(false); }}>← All chats</button>}
        {compose ? <form className="stack message-new-chat" onSubmit={submit}>
          <h2>New conversation</h2><p className="muted">Select up to 19 colleagues. Only invited participants can read this chat.</p>
          <label>Conversation name<input className="control" required maxLength="160" value={subject} onChange={event => setSubject(event.target.value)} /></label>
          <label>Find contacts<input className="control" placeholder="Search name, email or role" value={contactSearch} onChange={event => setContactSearch(event.target.value)} /></label>
          <fieldset><legend>Contacts · {recipients.length} selected</legend><div className="message-recipient-list">{people.map(person => <label key={person.id}>
            <input type="checkbox" disabled={!recipients.includes(person.id) && recipients.length >= 19} checked={recipients.includes(person.id)} onChange={event => setRecipients(event.target.checked ? [...recipients, person.id] : recipients.filter(id => id !== person.id))} />
            <span className="message-avatar" aria-hidden="true">{initials(person.displayName)}</span><span><strong>{person.displayName}</strong><small>{person.roles || "Staff"} · {person.email}</small></span>
          </label>)}</div>{!people.length && <p className="muted">No matching active staff contacts.</p>}</fieldset>
          <label>First message<textarea className="control" required maxLength="4000" rows="3" value={draft} onChange={event => setDraft(event.target.value)} /></label>
          <Button disabled={sending || !recipients.length || !draft.trim()}>Start conversation</Button>
        </form> : selected ? <>
          <header className="message-toolbar"><span className="message-avatar" aria-hidden="true">{initials(selected.thread.subject)}</span><div><h2>{selected.thread.subject}</h2><p className="muted">{selected.participants.map(person => person.displayName).join(", ")}</p></div></header>
          <div className="message-list" ref={messageList} role="log" aria-label="Conversation messages" aria-live="polite" onScroll={event => { const node = event.currentTarget; nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80; }}>
            {selected.messages.map(message => <article className={`message-bubble ${message.senderUserId === user.id ? "message-bubble--mine" : ""}`} key={message.id}>
              <strong>{message.senderUserId === user.id ? "You" : message.senderName}</strong><p>{message.body}</p><small title={new Date(message.createdAt).toLocaleString()}>{new Date(message.createdAt).toLocaleDateString()} · {time(message.createdAt)}</small>
            </article>)}
          </div>
          <form className="message-compose" onSubmit={submit}><label className="sr-only" htmlFor="staff-message">Message</label><textarea id="staff-message" required maxLength="4000" rows="2" value={draft} onChange={event => setDraft(event.target.value)} placeholder="Type a message…" /><Button disabled={sending || !draft.trim()}>{sending ? "Sending…" : "Send"}</Button></form>
        </> : <EmptyState title={selectedId ? "Loading conversation…" : "Team conversations"} description="Message your boss, manager or colleagues. Select a chat or start a new conversation." />}
      </section>
    </div>
  </div>;
}
