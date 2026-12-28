import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import ConfirmDialog from "../../components/ui/ConfirmDialog.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import Icon from "../../components/ui/Icon.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import Modal from "../../components/ui/Modal.jsx";
import {
  confirmAiAction,
  createAiConversation,
  deleteAiConversation,
  getAiProviders,
  getAiConversation,
  listAiConversations,
  renameAiConversation,
  rejectAiAction,
  streamAiMessage,
} from "./ai.api.js";
import {
  AI_CAPABILITIES,
  AI_MESSAGE_LIMIT,
  acknowledgeAiStream,
  appendAiCitation,
  appendAiStreamDelta,
  beginAiStream,
  failAiStream,
  getAiConversationView,
  mergeAiExchange,
  normalizeAiDraft,
  updateAiResearchStatus,
  upsertAiConversation,
} from "./aiChat.logic.js";
import { citationsForMessage } from "./ai.citations.js";
import {
  AI_IMAGE_TYPES,
  AI_MAX_IMAGES,
  messageImageDescriptors,
  serializeAiImages,
  validateAiImageFiles,
} from "./ai.images.js";
import {
  messageVideoDescriptors,
  serializeAiVideos,
} from "./ai.videos.js";
import MediaStudioModal from "./MediaStudioModal.jsx";
import MemoryManagerModal from "./MemoryManagerModal.jsx";
import VoiceCallModal from "./VoiceCallModal.jsx";
import "./ai.css";

function ConversationListItem({ conversation, selected, busy, onSelect, onRename, onDelete }) {
  return (
    <li className={selected ? "ai-conversation ai-conversation--selected" : "ai-conversation"}>
      <button
        aria-current={selected ? "page" : undefined}
        className="ai-conversation__select"
        disabled={busy}
        onClick={() => onSelect(conversation.id)}
        type="button"
      >
        <strong>{conversation.title}</strong>
        <span>{conversation.preview || `${conversation.messageCount} messages`}</span>
      </button>
      <div className="ai-conversation__actions">
        <button aria-label={`Rename ${conversation.title}`} className="icon-button" disabled={busy} onClick={() => onRename(conversation)} type="button">
          <Icon name="edit" size={16} />
        </button>
        <button aria-label={`Delete ${conversation.title}`} className="icon-button" disabled={busy} onClick={() => onDelete(conversation)} type="button">
          <Icon name="trash" size={16} />
        </button>
      </div>
    </li>
  );
}

const ACTION_TITLES = Object.freeze({
  create_member: "Create member",
  update_member: "Update member details",
  check_in: "Record attendance check-in",
  assign_subscription: "Assign subscription",
  renew_subscription: "Renew subscription",
});

function displayValue(value) {
  if (value === null || value === undefined || value === "") return "Not provided";
  if (typeof value === "object") return value.fullName || value.name || value.memberNumber || "Selected record";
  return String(value);
}

function proposalDetails(approval) {
  const summary = approval.summary || {};
  const details = [];
  if (summary.memberName) details.push(["Member", summary.memberName]);
  if (summary.member) details.push(["Member", `${summary.member.fullName}${summary.member.memberNumber ? ` (#${summary.member.memberNumber})` : ""}`]);
  if (summary.plan) details.push(["Plan", `${summary.plan.name}${summary.plan.priceAmount !== undefined ? ` — ${summary.plan.currencyCode || ""} ${summary.plan.priceAmount}` : ""}`]);
  if (summary.businessDate) details.push(["Business date", summary.businessDate]);
  if (summary.startOn) details.push(["Starts", summary.startOn]);
  if (summary.endOn) details.push(["Ends", summary.endOn]);
  for (const [field, value] of Object.entries(summary.changes || summary.fields || {})) {
    details.push([field.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase()), displayValue(value)]);
  }
  return details;
}

function ActionApprovalCard({ approval, onDecision }) {
  const status = approval.status;
  const busy = approval.uiState === "confirming" || approval.uiState === "rejecting";
  const canDecide = status === "pending" && Boolean(approval.token) && !busy;
  const statusText = {
    pending: "Awaiting your confirmation",
    executing: "Executing the approved action",
    completed: "Completed",
    rejected: "Rejected — no change was made",
    expired: "Expired — ask the agent for a new proposal",
    failed: "Failed — this proposal cannot be replayed",
  }[status] || "Unavailable";
  return (
    <section aria-label={`${ACTION_TITLES[approval.actionKey] || "GymFlow action"} proposal`} className={`ai-action-card ai-action-card--${status}`}>
      <div className="ai-action-card__header">
        <div><small>Action proposal</small><strong>{ACTION_TITLES[approval.actionKey] || "GymFlow action"}</strong></div>
        <span>{statusText}</span>
      </div>
      <dl>
        {proposalDetails(approval).map(([label, value]) => (
          <div key={`${label}-${value}`}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {approval.summary?.paymentNote && <p>{approval.summary.paymentNote}</p>}
      {approval.result && <p role="status">GymFlow confirmed the action successfully.</p>}
      {approval.uiError && <Alert>{approval.uiError}</Alert>}
      {status === "pending" && !approval.token && <Alert>This proposal must be reloaded before it can be confirmed.</Alert>}
      {status === "pending" && (
        <div className="ai-action-card__actions">
          <Button disabled={!canDecide} onClick={() => onDecision(approval, "confirm")}>
            {approval.uiState === "confirming" ? "Confirming..." : "Confirm action"}
          </Button>
          <Button disabled={!canDecide} onClick={() => onDecision(approval, "reject")} variant="secondary">
            {approval.uiState === "rejecting" ? "Rejecting..." : "Reject"}
          </Button>
        </div>
      )}
    </section>
  );
}

function ChatMessage({ message, onActionDecision }) {
  const assistant = message.role === "assistant";
  const streaming = message.deliveryState === "streaming";
  const citations = assistant ? citationsForMessage(message) : [];
  const images = assistant ? [] : messageImageDescriptors(message);
  const videos = assistant ? [] : messageVideoDescriptors(message);
  const researchLabel = message.researchStatus === "searching"
    ? "Searching the web..."
    : message.researchStatus === "using_sources" ? "Using web sources..." : "";
  return (
    <article className={`ai-message ai-message--${message.role}${streaming ? " ai-message--streaming" : ""}`}>
      <div className="ai-message__avatar" aria-hidden="true">{assistant ? "GF" : "You"}</div>
      <div className="ai-message__body">
        <span>{assistant ? "GymFlow AI" : "You"}</span>
        {images.length > 0 && (
          <div aria-label={`${images.length} attached image${images.length === 1 ? "" : "s"}`} className="ai-message-images">
            {images.map((image, index) => image.previewUrl ? (
              <img alt={`Attached image: ${image.name}`} key={image.id || image.name || index} src={image.previewUrl} />
            ) : (
              <span className="ai-message-image-placeholder" key={`${image.name}-${index}`}>
                <Icon name="image" size={18} />
                <span>{image.name || `Image ${index + 1}`}</span>
              </span>
            ))}
          </div>
        )}
        {videos.length > 0 && (
          <div aria-label={`${videos.length} attached video${videos.length === 1 ? "" : "s"}`} className="ai-message-images">
            {videos.map((video, index) => (
              <div className="ai-message-image-placeholder" key={`${video.name || "video"}-${index}`}>
                <Icon name="video" size={18} />
                <span>{video.name || `Video ${index + 1}`}</span>
              </div>
            ))}
          </div>
        )}
        {streaming && researchLabel && (
          <small aria-live="polite" className="ai-research-status">
            <i aria-hidden="true" />{researchLabel}
          </small>
        )}
        {!streaming && assistant && message.metadata?.webSearchUsed && (
          <small className="ai-research-badge">Web research used</small>
        )}
        {!streaming && assistant && message.metadata?.usedMemory && (
          <small className="ai-research-badge">Used memory</small>
        )}
        {!streaming && assistant && message.metadata?.usedGymFlowData && (
          <small className="ai-research-badge">Used GymFlow data</small>
        )}
        {!streaming && assistant && message.metadata?.agentMode && (
          <small className="ai-research-badge">Agent mode</small>
        )}
        {!streaming && assistant && message.metadata?.gymFlowDataStatus === "permission_denied" && (
          <small role="status">Your account cannot access the requested GymFlow data.</small>
        )}
        {!streaming && assistant && message.metadata?.gymFlowDataStatus === "failed" && (
          <small role="status">GymFlow data could not be retrieved. The response should not contain live metrics.</small>
        )}
        {streaming && !message.content && !images.length && !videos.length
          ? <p aria-label="GymFlow AI is responding" className="ai-stream-pending"><i /><i /><i /></p>
          : message.content && <p>{message.content}{streaming && <span aria-hidden="true" className="ai-stream-cursor" />}</p>}
        {citations.length > 0 && (
          <div className="ai-sources">
            <strong>Sources</strong>
            <ol>
              {citations.map((citation) => (
                <li key={citation.url}>
                  <a href={citation.url} rel="noopener noreferrer" target="_blank">
                    {citation.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        )}
        {!streaming && assistant && (message.metadata?.actionApprovals || []).map((approval) => (
          <ActionApprovalCard approval={approval} key={approval.id} onDecision={onActionDecision} />
        ))}
        {message.deliveryState === "failed" && <small>The response could not be completed. Your message was saved.</small>}
        {message.metadata?.searchUnavailable && <small>Web Search was unavailable; current information has not been verified.</small>}
        {message.deliveryState === "cancelled" && <small>Generation stopped. Your message was saved.</small>}
      </div>
    </article>
  );
}

function PersonalAiPage() {
  const { activeOrganizationId } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState("");
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [conversationError, setConversationError] = useState("");
  const [failedSend, setFailedSend] = useState(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [agentMode, setAgentMode] = useState(false);
  const [providerOptions, setProviderOptions] = useState([]);
  const [providerQuota, setProviderQuota] = useState(null);
  const [providerOrganizationId, setProviderOrganizationId] = useState("");
  const [selectedModel, setSelectedModel] = useState({ provider: "local", model: "gymflow-brain-v1" });
  const conversationRequestRef = useRef(0);
  const listRequestRef = useRef(0);
  const messagesEndRef = useRef(null);
  const composerRef = useRef(null);
  const fileInputRef = useRef(null);
  const previewUrlsRef = useRef(new Set());
  const streamAbortRef = useRef(null);
  const sendGuardRef = useRef(false);

  const releaseImages = useCallback((images) => {
    for (const image of images || []) {
      if (!image.previewUrl) continue;
      URL.revokeObjectURL(image.previewUrl);
      previewUrlsRef.current.delete(image.previewUrl);
    }
  }, []);

  const retainRecentPreviews = useCallback((values) => {
    let available = 12;
    return [...values].reverse().map((message) => {
      const localMedia = [
        ...(Array.isArray(message.localImages) ? message.localImages : []),
        ...(Array.isArray(message.localVideos) ? message.localVideos : []),
      ];
      if (!localMedia.length) return message;
      if (localMedia.length <= available) {
        available -= localMedia.length;
        return message;
      }
      releaseImages(localMedia);
      const descriptorOnly = { ...message };
      delete descriptorOnly.localImages;
      delete descriptorOnly.localVideos;
      return descriptorOnly;
    }).reverse();
  }, [releaseImages]);

  const activeConversation = useMemo(
    () => conversations.find(({ id }) => id === activeConversationId) || null,
    [activeConversationId, conversations]
  );
  const listView = getAiConversationView({ loading: loadingList, error, conversations });

  const loadConversation = useCallback(async (conversationId) => {
    if (!conversationId || !activeOrganizationId) return;
    const requestVersion = ++conversationRequestRef.current;
    setActiveConversationId(conversationId);
    setLoadingConversation(true);
    setConversationError("");
    setFailedSend(null);
    try {
      const result = await getAiConversation(activeOrganizationId, conversationId);
      if (requestVersion !== conversationRequestRef.current) return;
      setMessages(result.messages);
      setConversations((current) => upsertAiConversation(current, result.conversation));
      getAiProviders(activeOrganizationId).then((info) => {
        if (info?.providers) setProviderOptions(info.providers);
        if (info?.quota) setProviderQuota(info.quota);
      }).catch(() => {});
    } catch (requestError) {
      if (requestVersion === conversationRequestRef.current) {
        setConversationError(requestError.message);
        setMessages([]);
      }
    } finally {
      if (requestVersion === conversationRequestRef.current) setLoadingConversation(false);
    }
  }, [activeOrganizationId]);

  const loadConversations = useCallback(async () => {
    if (!activeOrganizationId) {
      setConversations([]);
      setLoadingList(false);
      return;
    }
    const requestVersion = ++listRequestRef.current;
    setLoadingList(true);
    setError("");
    try {
      const response = await listAiConversations(activeOrganizationId);
      if (requestVersion !== listRequestRef.current) return;
      setConversations(response.data);
      const firstId = response.data[0]?.id || "";
      setActiveConversationId(firstId);
      setMessages([]);
      if (firstId) void loadConversation(firstId);
    } catch (requestError) {
      if (requestVersion === listRequestRef.current) setError(requestError.message);
    } finally {
      if (requestVersion === listRequestRef.current) setLoadingList(false);
    }
  }, [activeOrganizationId, loadConversation]);

  useEffect(() => {
    conversationRequestRef.current += 1;
    // Loading organization-owned AI history is this effect's synchronization job.
    // oxlint-disable-next-line react/set-state-in-effect
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, sending]);

  useEffect(() => {
    const previewUrls = previewUrlsRef.current;
    streamAbortRef.current?.abort();
    for (const url of previewUrls) URL.revokeObjectURL(url);
    previewUrls.clear();
    // Draft media must never carry across tenant boundaries.
    // oxlint-disable-next-line react/set-state-in-effect
    setAttachments([]);
    // oxlint-disable-next-line react/set-state-in-effect
    setAttachmentError("");
    return () => {
      streamAbortRef.current?.abort();
      for (const url of previewUrls) URL.revokeObjectURL(url);
      previewUrls.clear();
    };
  }, [activeOrganizationId]);

  useEffect(() => {
    if (!activeOrganizationId) {
      return undefined;
    }
    let active = true;
    getAiProviders(activeOrganizationId).then((result) => {
      if (!active) return;
      setProviderOptions(result.providers || []);
      setProviderQuota(result.quota || null);
      setProviderOrganizationId(activeOrganizationId);
      const storageKey = `gymflow:ai:model:${activeOrganizationId}`;
      let saved;
      try { saved = JSON.parse(localStorage.getItem(storageKey) || "null"); } catch { saved = null; }
      const configured = (result.providers || []).filter((item) => item.configured);
      const savedProvider = configured.find((item) => item.id === saved?.provider &&
        item.models.includes(saved?.model));
      const defaultProvider = configured.find((item) => item.id === result.defaultProvider) || configured[0];
      const next = savedProvider
        ? { provider: savedProvider.id, model: saved.model }
        : { provider: defaultProvider?.id || "local", model: defaultProvider?.models?.[0] || "gymflow-brain-v1" };
      setSelectedModel(next);
      // Provider/model choice is a non-sensitive, organization-local UI preference.
      if (next.model) localStorage.setItem(storageKey, JSON.stringify(next));
    }).catch(() => {
      if (active) setProviderOptions([]);
    });
    return () => { active = false; };
  }, [activeOrganizationId]);

  const chooseModel = (value) => {
    const [providerName, ...modelParts] = value.split(":");
    const model = modelParts.join(":");
    const next = { provider: providerName, model };
    setSelectedModel(next);
    if (activeOrganizationId && model) {
      localStorage.setItem(`gymflow:ai:model:${activeOrganizationId}`, JSON.stringify(next));
    }
  };

  useEffect(() => {
    const key = activeOrganizationId ? `gymflow:ai:agent:${activeOrganizationId}` : "";
    // Agent preference is organization-specific and contains no business or secret data.
    // oxlint-disable-next-line react/set-state-in-effect
    setAgentMode(Boolean(key && localStorage.getItem(key) === "true"));
  }, [activeOrganizationId]);

  const toggleAgentMode = () => {
    setAgentMode((current) => {
      const next = !current;
      if (activeOrganizationId) {
        localStorage.setItem(`gymflow:ai:agent:${activeOrganizationId}`, String(next));
      }
      return next;
    });
  };

  const createConversation = useCallback(async () => {
    if (!activeOrganizationId || creating) return null;
    setCreating(true);
    setError("");
    try {
      const conversation = await createAiConversation(activeOrganizationId);
      setConversations((current) => upsertAiConversation(current, conversation));
      setActiveConversationId(conversation.id);
      setMessages([]);
      setConversationError("");
      setFailedSend(null);
      requestAnimationFrame(() => composerRef.current?.focus());
      return conversation;
    } catch (requestError) {
      setError(requestError.message);
      return null;
    } finally {
      setCreating(false);
    }
  }, [activeOrganizationId, creating]);

  const submitPayload = useCallback(async ({ content, requestId, conversationId, images = [], videos = [], agentMode = false, provider = selectedModel.provider, model = selectedModel.model }) => {
    if (sendGuardRef.current) return;
    sendGuardRef.current = true;
    let targetId = conversationId;
    try {
      if (!targetId) {
        const conversation = await createConversation();
        targetId = conversation?.id;
      }
      if (!targetId) {
        setDraft((current) => current || content);
        setAttachments((current) => current.length ? current : [...images, ...videos]);
        return;
      }

      const serializedImages = await serializeAiImages(images);
      const serializedVideos = await serializeAiVideos(videos);

      const optimistic = {
        id: `pending-${requestId}`,
        conversationId: targetId,
        role: "user",
        content,
        clientRequestId: requestId,
        localImages: images,
        localVideos: videos,
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => beginAiStream(current, {
        userMessage: optimistic, requestId, conversationId: targetId,
      }));
      setSending(true);
      setConversationError("");
      setFailedSend(null);
      const abortController = new AbortController();
      streamAbortRef.current = abortController;
      const result = await streamAiMessage(activeOrganizationId, targetId,
        { requestId, content, agentMode, provider, model, images: serializedImages, videos: serializedVideos }, {
          signal: abortController.signal,
          onEvent(event, data) {
            if (event === "message.started" && data?.userMessage) {
              setMessages((current) => acknowledgeAiStream(
                current, data.userMessage, requestId
              ));
            }
            if (event === "message.delta") {
              setMessages((current) => appendAiStreamDelta(current, requestId, data.delta));
            }
            if (event === "research.status") {
              setMessages((current) => updateAiResearchStatus(
                current, requestId, data.status
              ));
            }
            if (event === "message.citation") {
              setMessages((current) => appendAiCitation(current, requestId, data));
            }
          },
        });
      setMessages((current) => retainRecentPreviews(mergeAiExchange(current, {
        ...result,
        userMessage: { ...result.userMessage, localImages: images, localVideos: videos },
      })));
      setConversations((current) => upsertAiConversation(current, result.conversation));
      getAiProviders(activeOrganizationId).then((info) => {
        if (info?.providers) setProviderOptions(info.providers);
        if (info?.quota) setProviderQuota(info.quota);
      }).catch(() => {});
    } catch (requestError) {
      const cancelled = requestError?.name === "AbortError";
      const validationDetails = Object.entries(requestError?.fields || {})
        .flatMap(([field, messages]) => (Array.isArray(messages) ? messages : [])
          .filter((message) => typeof message === "string")
          .map((message) => `${field}: ${message}`))
        .slice(0, 4);
      setConversationError(cancelled
        ? "Generation stopped. Your message was saved; retry when you are ready."
        : validationDetails.length
          ? `${requestError.message} ${validationDetails.join(" ")}`
          : requestError.message);
      setFailedSend({ content, requestId, conversationId: targetId, images, videos, agentMode, provider, model });
      try {
        const current = await getAiConversation(activeOrganizationId, targetId);
        const persistedUser = current.messages.find((message) =>
          message.clientRequestId === requestId);
        const persistedAssistant = persistedUser && current.messages.find((message) =>
          message.replyToMessageId === persistedUser.id);
        if (persistedAssistant) {
          setMessages(retainRecentPreviews(current.messages.map((message) =>
            message.clientRequestId === requestId ? { ...message, localImages: images, localVideos: videos } : message
          )));
          setConversationError("");
          setFailedSend(null);
        } else {
          setMessages(retainRecentPreviews(current.messages.map((message) =>
            message.clientRequestId === requestId
              ? { ...message, localImages: images, localVideos: videos,
                deliveryState: cancelled ? "cancelled" : "failed" }
              : message
          )));
        }
        setConversations((items) => upsertAiConversation(items, current.conversation));
      } catch {
        setMessages((current) => failAiStream(
          current, requestId, cancelled ? "cancelled" : "failed"
        ));
      }
    } finally {
      streamAbortRef.current = null;
      sendGuardRef.current = false;
      setSending(false);
    }
  }, [activeOrganizationId, createConversation, retainRecentPreviews, selectedModel]);

  const stopGenerating = () => streamAbortRef.current?.abort();

  const sendDraft = () => {
    const content = normalizeAiDraft(draft);
    if ((!content && !attachments.length) || sending) return;
    const images = attachments.filter((item) => item.kind === "image");
    const videos = attachments.filter((item) => item.kind === "video");
    setDraft("");
    setAttachments([]);
    setAttachmentError("");
    void submitPayload({
      content,
      requestId: crypto.randomUUID(),
      conversationId: activeConversationId,
      agentMode,
      images,
      videos,
      provider: selectedModel.provider,
      model: selectedModel.model,
    });
  };

  const selectMedia = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    const validationError = validateAiImageFiles(
      attachments.map(({ file }) => file), files
    );
    if (validationError) {
      setAttachmentError(validationError);
      return;
    }
    const selected = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      return {
        id: crypto.randomUUID(),
        file,
        name: file.name,
        size: file.size,
        kind: "image",
        previewUrl,
      };
    });
    setAttachments((current) => [...current, ...selected]);
    setAttachmentError("");
  };

  const removeImage = (id) => {
    setAttachments((current) => {
      const removed = current.find((image) => image.id === id);
      releaseImages(removed ? [removed] : []);
      return current.filter((image) => image.id !== id);
    });
    setAttachmentError("");
  };

  const openRename = (conversation) => {
    setRenameTarget(conversation);
    setRenameTitle(conversation.title);
    setRenameError("");
  };

  const submitRename = async () => {
    const title = renameTitle.trim();
    if (!title || !renameTarget) return;
    setRenameBusy(true);
    setRenameError("");
    try {
      const updated = await renameAiConversation(activeOrganizationId, renameTarget.id, title);
      setConversations((current) => upsertAiConversation(current, updated));
      setRenameTarget(null);
    } catch (requestError) {
      setRenameError(requestError.message);
    } finally {
      setRenameBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deleteAiConversation(activeOrganizationId, deleteTarget.id);
      const remaining = conversations.filter(({ id }) => id !== deleteTarget.id);
      setConversations(remaining);
      setDeleteTarget(null);
      if (activeConversationId === deleteTarget.id) {
        setActiveConversationId(remaining[0]?.id || "");
        setMessages([]);
        if (remaining[0]) void loadConversation(remaining[0].id);
      }
    } catch (requestError) {
      setDeleteError(requestError.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const openVoiceCall = async () => {
    let conversationId = activeConversationId;
    if (!conversationId) conversationId = (await createConversation())?.id;
    if (conversationId) setVoiceOpen(true);
  };

  const voiceTurnPersisted = (exchange) => {
    setMessages((current) => mergeAiExchange(current, exchange));
    void getAiConversation(activeOrganizationId, activeConversationId).then((result) => {
      setConversations((current) => upsertAiConversation(current, result.conversation));
      getAiProviders(activeOrganizationId).then((info) => {
        if (info?.providers) setProviderOptions(info.providers);
        if (info?.quota) setProviderQuota(info.quota);
      }).catch(() => {});
    }).catch(() => {});
  };

  const updateActionApproval = useCallback((approvalId, update) => {
    setMessages((current) => current.map((message) => {
      const approvals = message.metadata?.actionApprovals;
      if (!Array.isArray(approvals) || !approvals.some(({ id }) => id === approvalId)) return message;
      return {
        ...message,
        metadata: {
          ...message.metadata,
          actionApprovals: approvals.map((approval) => approval.id === approvalId
            ? { ...approval, ...update }
            : approval),
        },
      };
    }));
  }, []);

  const decideAction = useCallback(async (approval, decision) => {
    if (!activeOrganizationId || !approval?.token || approval.status !== "pending") return;
    updateActionApproval(approval.id, {
      uiState: decision === "confirm" ? "confirming" : "rejecting",
      uiError: "",
    });
    try {
      const result = decision === "confirm"
        ? await confirmAiAction(activeOrganizationId, approval.id, approval.token)
        : await rejectAiAction(activeOrganizationId, approval.id, approval.token);
      updateActionApproval(approval.id, {
        status: result.status,
        result: result.result || null,
        token: undefined,
        uiState: "",
        uiError: "",
      });
    } catch (requestError) {
      let refreshed = false;
      if (activeConversationId) {
        try {
          const current = await getAiConversation(activeOrganizationId, activeConversationId);
          setMessages(current.messages.map((message) => {
            const approvals = message.metadata?.actionApprovals;
            if (!Array.isArray(approvals)) return message;
            return {
              ...message,
              metadata: {
                ...message.metadata,
                actionApprovals: approvals.map((item) => item.id === approval.id
                  ? { ...item, uiError: requestError.message }
                  : item),
              },
            };
          }));
          refreshed = true;
        } catch {
          // Preserve the original action error if status hydration is unavailable.
        }
      }
      if (!refreshed) {
        updateActionApproval(approval.id, {
          status: requestError.code === "AI_ACTION_APPROVAL_EXPIRED" ? "expired" : approval.status,
          uiState: "",
          uiError: requestError.message,
        });
      }
    }
  }, [activeConversationId, activeOrganizationId, updateActionApproval]);

  return (
    <div className="ai-page">
      <aside aria-label="AI conversation history" className="ai-history panel">
        <div className="ai-history__header">
          <div><span className="eyebrow">Personal AI</span><h1>Conversations</h1></div>
          <Button disabled={creating || sending || voiceOpen} onClick={createConversation}>
            <Icon name="plus" size={17} /> {creating ? "Creating..." : "New Chat"}
          </Button>
        </div>
        <div className="ai-history__content">
          {listView === "loading" && <LoadingState label="Loading conversations..." />}
          {listView === "error" && <ErrorState message={error} onRetry={loadConversations} />}
          {listView === "empty" && (
            <div className="ai-history__empty">
              <Icon name="sparkles" size={25} />
              <strong>No conversations yet</strong>
              <span>Start a private conversation in this organization.</span>
            </div>
          )}
          {listView === "ready" && (
            <ul className="ai-conversation-list">
              {conversations.map((conversation) => (
                <ConversationListItem
                  busy={sending || voiceOpen}
                  conversation={conversation}
                  key={conversation.id}
                  onDelete={(target) => { setDeleteTarget(target); setDeleteError(""); }}
                  onRename={openRename}
                  onSelect={loadConversation}
                  selected={conversation.id === activeConversationId}
                />
              ))}
            </ul>
          )}
        </div>
      </aside>

      <section aria-label="GymFlow AI chat" className="ai-chat panel">
        <header className="ai-chat__header">
          <div className="ai-chat__identity">
            <span className="ai-chat__mark"><Icon name="sparkles" size={22} /></span>
            <div><span className="eyebrow">GymFlow AI</span><h2>{activeConversation?.title || "Personal assistant"}</h2></div>
          </div>
          <div className="ai-chat__tools">
            <Button disabled={creating || sending || voiceOpen || studioOpen || memoryOpen || !activeOrganizationId} onClick={() => setMemoryOpen(true)} variant="secondary">
              <Icon name="user" size={17} /> Memory
            </Button>
            <Button aria-pressed={agentMode} onClick={toggleAgentMode} variant={agentMode ? "primary" : "secondary"}>
              <Icon name="sparkles" size={17} /> {agentMode ? "Agent on" : "Agent mode"}
            </Button>
            <Button disabled={creating || sending || voiceOpen || studioOpen || memoryOpen || !activeOrganizationId} onClick={() => setStudioOpen(true)} variant="secondary">
              <Icon name="image" size={17} /> Media Studio
            </Button>
            <Button disabled={creating || sending || voiceOpen || studioOpen || memoryOpen || !activeOrganizationId} onClick={() => { void openVoiceCall(); }} variant="secondary">
              <Icon name="phone" size={17} /> Voice call
            </Button>
            <label className="ai-model-picker" htmlFor="ai-model-picker">AI model
              <select aria-label="Choose AI provider and model" disabled={sending || !providerOptions.length || providerOrganizationId !== activeOrganizationId}
                id="ai-model-picker" onChange={(event) => chooseModel(event.target.value)}
                value={selectedModel.model ? `${selectedModel.provider}:${selectedModel.model}` : ""}>
                {!selectedModel.model && <option value="">Loading models…</option>}
                {providerOptions.map((item) => (
                  <optgroup key={item.id} label={`${item.label}${item.configured ? "" : " (not configured)"}`}>
                    {item.models.map((model) => <option disabled={!item.configured}
                      key={`${item.id}:${model}`} value={`${item.id}:${model}`}>{model}</option>)}
                  </optgroup>
                ))}
              </select>
              <small>
                {providerQuota
                  ? `Quota left — Gemini: ${providerQuota.gemini?.remainingPct ?? 100}% · Groq: ${providerQuota.groq?.remainingPct ?? 100}% · Local: 100%`
                  : "Auto mode falls back Gemini → Groq → Local Brain."}
              </small>
            </label>
            <div aria-label="AI capabilities" className="ai-capabilities">
              {AI_CAPABILITIES.map((capability) => (
                <span className={capability.enabled ? "ai-capability ai-capability--active" : "ai-capability"} key={capability.key}>
                  {capability.label}{!capability.enabled && <small>Later</small>}
                </span>
              ))}
            </div>
          </div>
        </header>

        <section aria-label="Conversation messages" aria-live="polite" className="ai-chat__messages">
          {loadingConversation && <LoadingState label="Loading messages..." />}
          {!loadingConversation && conversationError && messages.length === 0 && (
            <ErrorState message={conversationError} onRetry={() => loadConversation(activeConversationId)} />
          )}
          {!loadingConversation && !messages.length && !conversationError && (
            <div className="ai-welcome">
              <span className="ai-welcome__icon"><Icon name="sparkles" size={30} /></span>
              <span className="eyebrow">Chat mode</span>
              <h2>How can I help today?</h2>
              <p>Ask about training, nutrition, recovery, programming, German, writing, planning, or everyday topics.</p>
              <small>Attach up to {AI_MAX_IMAGES} images for visual questions. Current questions can also use cited web research.</small>
              <small>Agent mode is optional and limited to read-only GymFlow summaries and safe proposals.</small>
            </div>
          )}
          {!loadingConversation && messages.map((message) => (
            <ChatMessage key={message.id} message={message} onActionDecision={decideAction} />
          ))}
          <div ref={messagesEndRef} />
        </section>

        <footer className="ai-composer">
          {conversationError && messages.length > 0 && (
            <Alert>
              {conversationError}
              {failedSend && <button className="ai-composer__retry" disabled={sending} onClick={() => submitPayload(failedSend)} type="button">Retry response</button>}
            </Alert>
          )}
          {attachmentError && <Alert>{attachmentError}</Alert>}
          {attachments.length > 0 && (
            <div aria-label="Selected media" className="ai-attachment-previews">
              {attachments.map((image) => (
                <figure className="ai-attachment" key={image.id}>
                  {image.kind === "video" ? (
                    <video className="ai-attachment__video" controls={false} muted preload="metadata" src={image.previewUrl} />
                  ) : (
                    <img alt={`Preview of ${image.name}`} src={image.previewUrl} />
                  )}
                  <figcaption title={image.name}>{image.name}</figcaption>
                  <button aria-label={`Remove ${image.name}`} className="ai-attachment__remove" disabled={sending} onClick={() => removeImage(image.id)} type="button">
                    <Icon name="close" size={15} />
                  </button>
                </figure>
              ))}
            </div>
          )}
          <div className="ai-composer__box">
            <input
              accept={AI_IMAGE_TYPES.join(",")}
              className="sr-only"
              disabled={sending || !activeOrganizationId}
              multiple
              onChange={selectMedia}
              ref={fileInputRef}
              type="file"
            />
            <button
              aria-label="Attach images"
              className="ai-composer__attach"
              disabled={sending || !activeOrganizationId || attachments.length >= AI_MAX_IMAGES}
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              <Icon name="image" size={20} />
            </button>
            <label className="sr-only" htmlFor="ai-message">Message GymFlow AI</label>
            <textarea
              disabled={sending || !activeOrganizationId}
              id="ai-message"
              maxLength={AI_MESSAGE_LIMIT}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendDraft();
                }
              }}
              placeholder="Message GymFlow AI..."
              ref={composerRef}
              rows="2"
              value={draft}
            />
            {sending ? (
              <Button aria-label="Stop generating" onClick={stopGenerating} variant="secondary">
                Stop generating
              </Button>
            ) : (
              <Button aria-label="Send message" disabled={(!normalizeAiDraft(draft) && !attachments.length) || !selectedModel.model} onClick={sendDraft}>
                <Icon name="send" size={18} /> Send
              </Button>
            )}
          </div>
          <div className="ai-composer__meta">
            <span>Enter to send · Shift+Enter for a new line</span>
            <span>{draft.length.toLocaleString()} / {AI_MESSAGE_LIMIT.toLocaleString()}</span>
          </div>
        </footer>
      </section>

      {renameTarget && (
        <Modal description="Use a short title that will be easy to recognize." onClose={() => setRenameTarget(null)} title="Rename conversation">
          <div className="modal__body">
            {renameError && <Alert>{renameError}</Alert>}
            <label className="form-field">Conversation title
              <input className="control" maxLength="160" onChange={(event) => setRenameTitle(event.target.value)} value={renameTitle} />
            </label>
            <div className="form-actions form-actions--flush">
              <Button disabled={renameBusy} onClick={() => setRenameTarget(null)} variant="secondary">Cancel</Button>
              <Button disabled={renameBusy || !renameTitle.trim()} onClick={submitRename}>{renameBusy ? "Saving..." : "Save title"}</Button>
            </div>
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <ConfirmDialog
          busy={deleteBusy}
          confirmLabel="Delete conversation"
          description="This removes the conversation from your Personal AI history."
          error={deleteError}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
          title={`Delete “${deleteTarget.title}”?`}
          tone="danger"
        />
      )}

      {voiceOpen && activeConversationId && (
        <VoiceCallModal
          conversationId={activeConversationId}
          provider={selectedModel.provider}
          onClose={() => setVoiceOpen(false)}
          onTurn={voiceTurnPersisted}
          organizationId={activeOrganizationId}
        />
      )}


      {studioOpen && (
        <MediaStudioModal
          conversationId={activeConversationId}
          onClose={() => setStudioOpen(false)}
          onGenerated={(generatedResult) => {
            if (generatedResult?.userMessage && generatedResult?.assistantMessage) {
              setMessages((current) => mergeAiExchange(current, generatedResult));
              if (generatedResult.conversation) {
                setConversations((current) => upsertAiConversation(current, generatedResult.conversation));
                setActiveConversationId(generatedResult.conversation.id);
              }
            }
          }}
          organizationId={activeOrganizationId}
        />
      )}

      {memoryOpen && (
        <MemoryManagerModal
          onClose={() => setMemoryOpen(false)}
          organizationId={activeOrganizationId}
        />
      )}
    </div>
  );
}

export default PersonalAiPage;
